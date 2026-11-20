import { addDays } from 'date-fns';
import { truncateToLimit } from '@/lib/validation';
import type { Post } from '@/types/domain';

export interface DraftMedia {
  id: string;
  url: string;
  type: 'image' | 'video';
  name: string;
  altText: string;
  /** The alt text still mirrors the caption. Typing in the alt field turns this off. */
  altAuto?: boolean;
  width?: number;
  height?: number;
  /** Already in the media library: its URL belongs to the library, not to this composer. */
  fromLibrary?: boolean;
}

export interface ComposerState {
  /** Shared caption used by every channel without an override. */
  caption: string;
  channelIds: string[];
  /** Per-channel caption overrides, keyed by channel id. */
  overrides: Record<string, string>;
  media: DraftMedia[];
  scheduledAt: Date;
}

export type ComposerAction =
  | { type: 'caption'; value: string }
  | { type: 'override'; channelId: string; value: string }
  | { type: 'resetOverride'; channelId: string }
  | { type: 'toggleChannel'; id: string }
  | { type: 'setChannels'; ids: string[] }
  | { type: 'addMedia'; items: DraftMedia[] }
  | { type: 'removeMedia'; id: string }
  | { type: 'alt'; id: string; value: string }
  | { type: 'dimensions'; id: string; width: number; height: number }
  | { type: 'schedule'; value: Date }
  | { type: 'discardDraft' };

export interface DraftSnapshot {
  caption: string;
  channelIds: string[];
  overrides: Record<string, string>;
}

/** Alt text proposed from the caption: one line, trimmed to a sensible length. */
export function altFromCaption(caption: string): string {
  const flat = caption.replace(/\s+/g, ' ').trim();
  return flat ? truncateToLimit(flat, 120) : '';
}

/** The start of the next hour, for when a chosen time has already passed. */
export function nextHourSlot(now: Date = new Date()): Date {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

/** Tomorrow at 09:00 local time. */
export function defaultSlot(now: Date = new Date()): Date {
  const d = addDays(now, 1);
  d.setHours(9, 0, 0, 0);
  return d;
}

/** A past time (an old or failed post being reopened) would fail validation at once, so start at the next hour instead. */
function startTime(defaultDate?: string): Date {
  if (!defaultDate) return defaultSlot();
  const chosen = new Date(defaultDate);
  return Number.isNaN(chosen.getTime()) || chosen.getTime() <= Date.now() ? nextHourSlot() : chosen;
}

export function initialState(defaultDate?: string, restored?: DraftSnapshot | null): ComposerState {
  return {
    caption: restored?.caption ?? '',
    channelIds: restored?.channelIds ?? [],
    overrides: restored?.overrides ?? {},
    media: [],
    scheduledAt: startTime(defaultDate),
  };
}

/**
 * What the composer starts from, in order of priority: the post being edited,
 * a channel chosen elsewhere (keeping any restored text), or the restored draft.
 */
export function seedSnapshot(
  post: Post | undefined,
  channelId: string | undefined,
  restored: DraftSnapshot | null,
): DraftSnapshot | null {
  if (post) {
    return {
      caption: post.caption,
      channelIds: post.channelIds,
      overrides: Object.fromEntries(
        post.variants.flatMap((v) => (v.caption !== undefined ? [[v.channelId, v.caption] as const] : [])),
      ),
    };
  }
  if (channelId) {
    return { caption: restored?.caption ?? '', channelIds: [channelId], overrides: restored?.overrides ?? {} };
  }
  return restored;
}

export function effectiveCaption(state: ComposerState, channelId: string): string {
  return state.overrides[channelId] ?? state.caption;
}

export function composerReducer(state: ComposerState, action: ComposerAction): ComposerState {
  switch (action.type) {
    case 'caption':
      return {
        ...state,
        caption: action.value,
        // Alt text that has not been edited follows the caption.
        media: state.media.map((m) =>
          m.type === 'image' && m.altAuto ? { ...m, altText: altFromCaption(action.value) } : m,
        ),
      };
    case 'override':
      return { ...state, overrides: { ...state.overrides, [action.channelId]: action.value } };
    case 'resetOverride': {
      const { [action.channelId]: _removed, ...rest } = state.overrides;
      return { ...state, overrides: rest };
    }
    case 'toggleChannel': {
      if (state.channelIds.includes(action.id)) {
        const { [action.id]: _removed, ...rest } = state.overrides;
        return {
          ...state,
          channelIds: state.channelIds.filter((id) => id !== action.id),
          overrides: rest,
        };
      }
      return { ...state, channelIds: [...state.channelIds, action.id] };
    }
    case 'setChannels':
      return { ...state, channelIds: action.ids };
    case 'addMedia':
      return {
        ...state,
        media: [
          ...state.media,
          // An image with no alt text starts with the caption as its alt text. The user can edit it.
          ...action.items.map((m) =>
            m.type === 'image' && !m.altText.trim() && m.altAuto === undefined
              ? { ...m, altText: altFromCaption(state.caption), altAuto: true }
              : m,
          ),
        ],
      };
    case 'removeMedia':
      return { ...state, media: state.media.filter((m) => m.id !== action.id) };
    case 'alt':
      return {
        ...state,
        media: state.media.map((m) => (m.id === action.id ? { ...m, altText: action.value, altAuto: false } : m)),
      };
    case 'dimensions':
      return {
        ...state,
        media: state.media.map((m) =>
          m.id === action.id ? { ...m, width: action.width, height: action.height } : m,
        ),
      };
    case 'schedule':
      return { ...state, scheduledAt: action.value };
    case 'discardDraft':
      return { ...state, caption: '', overrides: {} };
  }
}

const DRAFT_KEY = 'slotly-composer-draft';

/** Storage can be blocked or empty, so every access is wrapped. */
export function loadDraft(): DraftSnapshot | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DraftSnapshot>;
    if (typeof parsed.caption !== 'string' || !Array.isArray(parsed.channelIds)) return null;
    const snapshot: DraftSnapshot = {
      caption: parsed.caption,
      channelIds: parsed.channelIds.filter((id): id is string => typeof id === 'string'),
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
    };
    return snapshot.caption.trim() || Object.keys(snapshot.overrides).length ? snapshot : null;
  } catch {
    return null;
  }
}

export function saveDraft(snapshot: DraftSnapshot) {
  try {
    if (!snapshot.caption.trim() && Object.keys(snapshot.overrides).length === 0) {
      localStorage.removeItem(DRAFT_KEY);
    } else {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(snapshot));
    }
  } catch {
    /* ignore: autosave is a convenience */
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
