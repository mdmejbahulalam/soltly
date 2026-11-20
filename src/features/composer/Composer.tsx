import * as Dialog from '@radix-ui/react-dialog';
import { format } from 'date-fns';
import { ListPlus, X, Zap } from 'lucide-react';
import { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import {
  useChannels,
  useCreateMedia,
  useCreatePost,
  useMedia,
  usePosts,
  useQueueSlots,
  useUpdatePost,
} from '@/api/client';
import { Button } from '@/components/ui/Button';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { SplitButton } from '@/components/ui/SplitButton';
import { cn } from '@/lib/cn';
import { PLATFORMS } from '@/lib/platforms';
import { nextQueueSlot } from '@/lib/queue';
import {
  truncateToLimit,
  validateAspectRatio,
  validateCaption,
  validateMedia,
  validateSchedule,
} from '@/lib/validation';
import { useUI } from '@/store/ui';
import { toast } from '@/store/toasts';
import type { PostStatus } from '@/types/domain';
import { CaptionEditor } from './CaptionEditor';
import { ChannelPicker } from './ChannelPicker';
import { MediaPicker } from '../media/MediaPicker';
import { MAX_MEDIA, MediaUploader } from './MediaUploader';
import { PlatformPreview } from './PlatformPreview';
import { SchedulePicker } from './SchedulePicker';
import {
  clearDraft,
  composerReducer,
  effectiveCaption,
  initialState,
  loadDraft,
  saveDraft,
  seedSnapshot,
  type DraftMedia,
  type DraftSnapshot,
} from './state';
import { ValidationPanel, type PanelIssue } from './ValidationPanel';

type SubmitKind = 'schedule' | 'queue' | 'now' | 'draft' | 'approval';

const SUCCESS_TITLE: Record<SubmitKind, string> = {
  schedule: 'Post scheduled',
  queue: 'Added to queue',
  now: 'Publishing now',
  draft: 'Draft saved',
  approval: 'Sent for approval',
};

function nextHour(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

export function Composer({ onClose }: { onClose: () => void }) {
  const defaults = useUI((s) => s.composerDefaults);
  const { data: channels = [] } = useChannels();
  const { data: posts = [] } = usePosts();
  const { data: slots = [] } = useQueueSlots();
  const { data: library, isSuccess: libraryReady } = useMedia();
  const { mutateAsync: registerMedia } = useCreateMedia();
  const create = useCreatePost();
  const update = useUpdatePost();
  const [registering, setRegistering] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  // When editing an existing post the composer starts from that post, and the
  // unsaved-draft autosave is left alone so it can't overwrite either one.
  const editing = defaults.post;
  const [restored] = useState<DraftSnapshot | null>(() => (editing ? null : loadDraft()));
  const [showRestored, setShowRestored] = useState(restored !== null && !defaults.channelId);
  const [state, dispatch] = useReducer(composerReducer, undefined, () =>
    initialState(defaults.date ?? editing?.scheduledAt, seedSnapshot(editing, defaults.channelId, restored)),
  );
  const pending = create.isPending || update.isPending || registering;
  const [tab, setTab] = useState('shared');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pane, setPane] = useState<'write' | 'preview'>('write');
  const altInputs = useRef(new Map<string, HTMLInputElement>());
  const captionId = useId();

  // Preselect the first connected channel, and drop restored channels that no longer exist.
  const defaulted = useRef(false);
  useEffect(() => {
    if (defaulted.current || channels.length === 0) return;
    defaulted.current = true;
    if (state.channelIds.length === 0) {
      const first = channels.find((c) => c.health === 'connected');
      if (first) dispatch({ type: 'setChannels', ids: [first.id] });
    } else {
      dispatch({
        type: 'setChannels',
        ids: state.channelIds.filter((id) => channels.some((c) => c.id === id)),
      });
    }
  }, [channels, state.channelIds]);

  // Autosave the text so closing the dialog never loses work.
  useEffect(() => {
    if (editing) return;
    const timer = setTimeout(
      () => saveDraft({ caption: state.caption, channelIds: state.channelIds, overrides: state.overrides }),
      400,
    );
    return () => clearTimeout(timer);
  }, [editing, state.caption, state.channelIds, state.overrides]);

  // Start from the library items the composer was opened with, or the ones the
  // post being edited already uses. Runs once, as soon as the library has loaded.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !libraryReady) return;
    seeded.current = true;
    const ids = editing ? editing.mediaIds : (defaults.mediaIds ?? []);
    const items = ids
      .map((id) => library.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => a !== undefined)
      .map(
        (a): DraftMedia => ({
          id: a.id,
          url: a.url,
          type: a.type,
          name: a.name,
          altText: a.altText ?? '',
          width: a.width > 0 ? a.width : undefined,
          height: a.height > 0 ? a.height : undefined,
          fromLibrary: true,
        }),
      );
    if (items.length > 0) dispatch({ type: 'addMedia', items });
  }, [libraryReady, library, editing, defaults.mediaIds]);

  // Free object URLs for files uploaded here, unless they were saved to the
  // library on submit (the library keeps showing them) or came from it.
  const mediaRef = useRef(state.media);
  mediaRef.current = state.media;
  const keepUrls = useRef(new Set<string>());
  useEffect(
    () => () =>
      mediaRef.current.forEach((m) => {
        if (!m.fromLibrary && !keepUrls.current.has(m.id)) URL.revokeObjectURL(m.url);
      }),
    [],
  );

  const selected = useMemo(
    () => channels.filter((c) => state.channelIds.includes(c.id)),
    [channels, state.channelIds],
  );
  const platforms = useMemo(() => [...new Set(selected.map((c) => c.platform))], [selected]);
  const activeChannel = tab === 'shared' ? undefined : selected.find((c) => c.id === tab);
  const editorValue = activeChannel ? effectiveCaption(state, activeChannel.id) : state.caption;
  const previewChannel = selected.find((c) => c.id === previewId) ?? selected[0];
  const counters = useMemo(() => {
    const source = activeChannel ? [activeChannel] : selected;
    const seen = new Set<string>();
    return source
      .filter((c) => !seen.has(c.platform) && seen.add(c.platform))
      .map((c) => ({ platform: c.platform, text: effectiveCaption(state, c.id) }));
  }, [activeChannel, selected, state]);

  const items = useMemo(() => {
    const list: PanelIssue[] = [];

    if (selected.length === 0) {
      for (const issue of validateCaption(state.caption, [])) list.push({ key: issue.code, issue });
    }
    let emptyAdded = false;
    for (const channel of selected) {
      const text = effectiveCaption(state, channel.id);
      for (const issue of validateCaption(text, [channel.platform])) {
        if (issue.code === 'empty') {
          if (!emptyAdded) list.push({ key: 'empty', issue });
          emptyAdded = true;
          continue;
        }
        const max = PLATFORMS[channel.platform].maxChars;
        list.push({
          key: `long-${channel.id}`,
          issue: { ...issue, channelId: channel.id },
          fix: {
            label: 'Trim to limit',
            apply: () =>
              dispatch({ type: 'override', channelId: channel.id, value: truncateToLimit(text, max) }),
          },
        });
      }
    }

    for (const issue of validateMedia(state.media)) {
      const id = issue.mediaId as string;
      const caption = state.caption.trim();
      list.push({
        key: `alt-${id}`,
        issue,
        fix: caption
          ? { label: 'Use caption', apply: () => dispatch({ type: 'alt', id, value: truncateToLimit(caption, 120) }) }
          : { label: 'Add alt text', apply: () => altInputs.current.get(id)?.focus() },
      });
    }
    for (const issue of validateAspectRatio(state.media, platforms)) {
      list.push({ key: `ratio-${issue.mediaId}`, issue });
    }
    for (const issue of validateSchedule(state.scheduledAt)) {
      list.push({
        key: issue.code,
        issue,
        fix: { label: 'Next hour', apply: () => dispatch({ type: 'schedule', value: nextHour() }) },
      });
    }
    return list;
  }, [state, selected, platforms]);

  const blocking = items.some((i) => i.issue.severity === 'error');
  const hasContent =
    state.caption.trim().length > 0 || state.media.length > 0 || Object.keys(state.overrides).length > 0;

  function submit(kind: SubmitKind) {
    if (pending) return;
    if (kind === 'draft' ? !hasContent : blocking) return;

    let status: PostStatus = 'scheduled';
    let when: Date | undefined = state.scheduledAt;
    let slotId: string | undefined;
    if (kind === 'approval') status = 'needs_approval';
    if (kind === 'now') {
      status = 'publishing';
      when = new Date();
    }
    if (kind === 'draft') {
      status = 'draft';
      when = undefined;
    }
    if (kind === 'queue') {
      const next = nextQueueSlot(slots, state.channelIds, posts);
      if (!next) {
        toast({
          title: 'No open queue slot',
          description: 'The selected channels have no free queue slots. Pick a time instead.',
        });
        return;
      }
      when = next.date;
      slotId = next.slot.id;
    }

    // Keep the queue slot when the time is still the one the post came with.
    const originalSlotId = defaults.queueSlotId ?? editing?.queueSlotId;
    const originalWhen = defaults.date ?? editing?.scheduledAt;
    if (
      !slotId &&
      (kind === 'schedule' || kind === 'approval') &&
      originalSlotId &&
      originalWhen &&
      when &&
      new Date(originalWhen).getTime() === when.getTime()
    ) {
      slotId = originalSlotId;
    }

    const content = {
      caption: state.caption,
      channelIds: state.channelIds,
      mediaIds: state.media.map((m) => m.id),
      variants: Object.entries(state.overrides)
        .filter(([channelId]) => state.channelIds.includes(channelId))
        .map(([channelId, caption]) => ({ channelId, caption })),
    };

    const callbacks = {
      onSuccess: () => {
        if (!editing) clearDraft();
        toast({
          title: SUCCESS_TITLE[kind],
          description: when && kind !== 'now' ? format(when, "EEE, MMM d 'at' h:mm a") : undefined,
        });
        onClose();
      },
      onError: () =>
        toast({ title: "Couldn't save the post", description: 'Nothing was changed. Please try again.' }),
    };

    void (async () => {
      // Files uploaded in the composer join the library first, so the post's
      // media ids always point at something that exists (and usage counts add up).
      const fresh = state.media.filter((m) => !m.fromLibrary);
      if (fresh.length > 0) {
        setRegistering(true);
        try {
          await Promise.all(
            fresh.map((m) =>
              registerMedia({
                id: m.id,
                name: m.name,
                url: m.url,
                type: m.type,
                width: m.width ?? 0,
                height: m.height ?? 0,
                altText: m.altText.trim() || undefined,
              }),
            ),
          );
          fresh.forEach((m) => keepUrls.current.add(m.id));
        } catch {
          toast({ title: "Couldn't save the media", description: 'Nothing was changed. Please try again.' });
          return;
        } finally {
          setRegistering(false);
        }
      }

      if (editing) {
        update.mutate(
          {
            id: editing.id,
            patch: { ...content, status, scheduledAt: when?.toISOString() ?? null, queueSlotId: slotId ?? null },
          },
          callbacks,
        );
      } else {
        create.mutate(
          { ...content, status, scheduledAt: when?.toISOString(), queueSlotId: slotId },
          callbacks,
        );
      }
    })();
  }

  // Ctrl/Cmd+Enter schedules from anywhere in the dialog.
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        submitRef.current('schedule');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hasOverride = activeChannel ? activeChannel.id in state.overrides : false;

  return (
    <>
      <header className="flex items-center gap-3 border-b border-line px-4 py-3 md:px-5">
        <div className="min-w-0 flex-1">
          <Dialog.Title className="text-lg font-semibold tracking-tight">
            {editing ? 'Edit post' : 'Create post'}
          </Dialog.Title>
          <Dialog.Description className="truncate text-sm text-muted">
            {editing
              ? 'Changes apply when you save.'
              : 'Write once, tailor per channel, then schedule.'}
          </Dialog.Description>
        </div>
        <div role="tablist" aria-label="Composer section" className="flex rounded-ctl border border-line p-0.5 text-sm md:hidden">
          {(['write', 'preview'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={pane === p}
              onClick={() => setPane(p)}
              className={cn('h-7 rounded-md px-3 font-medium text-muted capitalize', pane === p && 'bg-accent-soft text-accent')}
            >
              {p}
            </button>
          ))}
        </div>
        <Dialog.Close asChild>
          <Button variant="ghost" size="icon" aria-label="Close composer">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </Dialog.Close>
      </header>

      <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <section
          aria-label="Write"
          className={cn('min-h-0 space-y-5 overflow-y-auto p-4 md:p-5', pane === 'preview' && 'hidden md:block')}
        >
          {showRestored && (
            <div className="flex items-center gap-2 rounded-ctl bg-surface-2 px-3 py-2 text-sm">
              <span className="flex-1 text-muted">Restored your unsaved draft.</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  dispatch({ type: 'discardDraft' });
                  clearDraft();
                  setShowRestored(false);
                }}
              >
                Discard
              </Button>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Post to</h3>
            <ChannelPicker
              channels={channels}
              selected={state.channelIds}
              onToggle={(id) => dispatch({ type: 'toggleChannel', id })}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={captionId} className="text-sm font-medium">
                Caption
              </label>
              {hasOverride && activeChannel && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => dispatch({ type: 'resetOverride', channelId: activeChannel.id })}
                >
                  Reset to shared caption
                </Button>
              )}
            </div>

            {selected.length > 1 && (
              <div role="tablist" aria-label="Caption for" className="flex flex-wrap gap-1.5">
                {[{ id: 'shared', label: 'All channels' }, ...selected.map((c) => ({ id: c.id, label: c.handle }))].map(
                  (t) => {
                    const channel = selected.find((c) => c.id === t.id);
                    const active = (activeChannel?.id ?? 'shared') === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setTab(t.id);
                          if (channel) setPreviewId(channel.id);
                        }}
                        className={cn(
                          'inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-medium text-muted hover:bg-surface-2',
                          active && 'border-accent bg-accent-soft text-accent hover:bg-accent-soft',
                        )}
                      >
                        {channel && <PlatformGlyph platform={channel.platform} size="sm" />}
                        {t.label}
                        {channel && channel.id in state.overrides && (
                          <span className="size-1.5 rounded-full bg-accent" title="Custom caption" />
                        )}
                      </button>
                    );
                  },
                )}
              </div>
            )}

            <div role="tabpanel">
              <CaptionEditor
                id={captionId}
                value={editorValue}
                onChange={(value) =>
                  activeChannel
                    ? dispatch({ type: 'override', channelId: activeChannel.id, value })
                    : dispatch({ type: 'caption', value })
                }
                counters={counters}
              />
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Media</h3>
            <MediaUploader
              media={state.media}
              onAdd={(media) => dispatch({ type: 'addMedia', items: media })}
              onRemove={(id) => dispatch({ type: 'removeMedia', id })}
              onAlt={(id, value) => dispatch({ type: 'alt', id, value })}
              onDimensions={(id, width, height) => dispatch({ type: 'dimensions', id, width, height })}
              registerAltInput={(id, el) => {
                if (el) altInputs.current.set(id, el);
                else altInputs.current.delete(id);
              }}
              onChooseFromLibrary={() => setPickerOpen(true)}
            />
            <MediaPicker
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              excludeIds={state.media.map((m) => m.id)}
              remaining={Math.max(0, MAX_MEDIA - state.media.length)}
              onPick={(assets) =>
                dispatch({
                  type: 'addMedia',
                  items: assets.map(
                    (a): DraftMedia => ({
                      id: a.id,
                      url: a.url,
                      type: a.type,
                      name: a.name,
                      altText: a.altText ?? '',
                      width: a.width > 0 ? a.width : undefined,
                      height: a.height > 0 ? a.height : undefined,
                      fromLibrary: true,
                    }),
                  ),
                })
              }
            />
          </div>

          <ValidationPanel items={items} />
        </section>

        <section
          aria-label="Preview"
          className={cn('min-h-0 overflow-y-auto border-line bg-canvas p-4 md:border-l md:p-5', pane === 'write' && 'hidden md:block')}
        >
          <h3 className="text-sm font-medium">Preview</h3>
          {previewChannel ? (
            <div className="mt-3 space-y-3">
              {selected.length > 1 && (
                <div role="tablist" aria-label="Preview channel" className="flex flex-wrap gap-1.5">
                  {selected.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={c.id === previewChannel.id}
                      onClick={() => setPreviewId(c.id)}
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-medium text-muted hover:bg-surface-2',
                        c.id === previewChannel.id && 'border-accent bg-accent-soft text-accent hover:bg-accent-soft',
                      )}
                    >
                      <PlatformGlyph platform={c.platform} size="sm" />
                      {PLATFORMS[c.platform].label}
                    </button>
                  ))}
                </div>
              )}
              <PlatformPreview
                channel={previewChannel}
                caption={effectiveCaption(state, previewChannel.id)}
                media={state.media}
              />
              <p className="text-xs text-muted">Previews are close approximations of how each network shows a post.</p>
            </div>
          ) : (
            <p className="mt-3 rounded-card border border-dashed border-line p-6 text-center text-sm text-muted">
              Pick a channel to see a preview.
            </p>
          )}
        </section>
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 md:px-5">
        <Button variant="secondary" onClick={() => submit('draft')} disabled={!hasContent || pending}>
          Save draft
        </Button>
        <Button variant="secondary" onClick={() => submit('approval')} disabled={blocking || pending}>
          Request approval
        </Button>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <SchedulePicker value={state.scheduledAt} onChange={(value) => dispatch({ type: 'schedule', value })} />
          <SplitButton
            label={pending ? 'Saving…' : 'Schedule'}
            onClick={() => submit('schedule')}
            disabled={blocking || pending}
            menuLabel="More scheduling options"
            items={[
              { label: 'Add to queue', Icon: ListPlus, onSelect: () => submit('queue') },
              { label: 'Post now', Icon: Zap, onSelect: () => submit('now') },
            ]}
          />
        </div>
      </footer>
    </>
  );
}
