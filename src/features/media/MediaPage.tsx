import { Folder, FolderPlus, Images, Search, Trash2, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ApiError,
  useCreateFolder,
  useCreateMedia,
  useDeleteMedia,
  useMedia,
  useMediaFolders,
  useUpdateMedia,
} from '@/api/client';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import {
  DEFAULT_FOLDER,
  filterMedia,
  folderCounts,
  NO_FILTERS,
  sortMedia,
  tagCounts,
  type MediaFilters,
  type MediaSort,
  type MediaTypeFilter,
} from '@/lib/media';
import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import { useUI } from '@/store/ui';
import { MediaDetail } from './MediaDetail';
import { GeneratePanel } from './GeneratePanel';
import { MediaTile } from './MediaTile';
import { readMediaFile } from './readFile';
import { UploadDropzone } from './UploadDropzone';

const TYPES: { id: MediaTypeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Video' },
];

const SORTS: { id: MediaSort; label: string }[] = [
  { id: 'newest', label: 'Newest' },
  { id: 'most_used', label: 'Most used' },
  { id: 'name', label: 'Name' },
];

export default function MediaPage() {
  const [params, setParams] = useSearchParams();
  const { data: assets = [], isLoading, isError, refetch } = useMedia();
  const { data: folderNames = [] } = useMediaFolders();
  const { mutateAsync: create } = useCreateMedia();
  const { mutate: update } = useUpdateMedia();
  const { mutate: remove } = useDeleteMedia();
  const { mutate: createFolder } = useCreateFolder();
  const openComposer = useUI((s) => s.openComposer);
  const role = useSession((s) => s.role);
  const canEdit = can(role, 'create');

  const [filters, setFilters] = useState<MediaFilters>(NO_FILTERS);
  const [sort, setSort] = useState<MediaSort>('newest');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [addingFolder, setAddingFolder] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [uploading, setUploading] = useState(0);
  const searchId = useId();
  const folderId = useId();

  const folders = useMemo(() => folderCounts(assets, folderNames), [assets, folderNames]);
  const visible = useMemo(() => sortMedia(filterMedia(assets, filters), sort), [assets, filters, sort]);
  // Tags offered are those in the current folder/type/search, plus any already chosen.
  const tags = useMemo(() => {
    const available = tagCounts(filterMedia(assets, { ...filters, tags: [] }));
    for (const t of filters.tags) if (!available.some((a) => a.tag === t)) available.push({ tag: t, count: 0 });
    return available;
  }, [assets, filters]);

  const detailId = params.get('asset');
  const detail = detailId ? assets.find((a) => a.id === detailId) : undefined;
  const openDetail = (id: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('asset', id);
        else next.delete('asset');
        return next;
      },
      { replace: true },
    );

  const filtered = filters.query.trim() !== '' || filters.folder !== null || filters.tags.length > 0 || filters.type !== 'all';
  const chosen = assets.filter((a) => selected.has(a.id));
  const targetFolder = filters.folder ?? DEFAULT_FOLDER;

  async function upload(files: File[]) {
    if (!canEdit) return;
    const usable = files.filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    if (usable.length === 0) {
      toast({ title: 'Nothing to upload', description: 'Only images and videos can go in the library.' });
      return;
    }
    setUploading((n) => n + usable.length);
    let done = 0;
    for (const file of usable) {
      try {
        const media = await readMediaFile(file);
        if (media) {
          await create({ ...media, folder: targetFolder });
          done += 1;
        }
      } catch (e) {
        toast({
          title: `Couldn't upload ${file.name}`,
          description: e instanceof ApiError ? e.message : 'Please try again.',
        });
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (done > 0) {
      toast({
        title: done === 1 ? 'Uploaded 1 file' : `Uploaded ${done} files`,
        description: `Saved to ${targetFolder}.`,
      });
    }
  }

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function moveChosen(folder: string) {
    for (const a of chosen) update({ id: a.id, patch: { folder } });
    toast({ title: `Moved ${chosen.length} to ${folder}` });
    setSelected(new Set());
  }

  function deleteChosen() {
    const removable = chosen.filter((a) => a.usageCount === 0);
    const kept = chosen.length - removable.length;
    if (removable.length === 0) {
      toast({ title: 'Nothing deleted', description: 'Everything selected is used in a post.' });
      return;
    }
    for (const a of removable) remove(a.id);
    toast({
      title: `Deleted ${removable.length}`,
      description: kept > 0 ? `${kept} used in posts ${kept === 1 ? 'was' : 'were'} kept.` : undefined,
      action: { label: 'Undo', onClick: () => removable.forEach((a) => void create(a).catch(() => undefined)) },
    });
    setSelected(new Set());
  }

  function submitFolder() {
    const name = folderName.trim();
    if (!name) return;
    createFolder(name, {
      onSuccess: () => {
        setFilters((f) => ({ ...f, folder: name }));
        setFolderName('');
        setAddingFolder(false);
      },
      onError: (e) => toast({ title: "Couldn't create the folder", description: e instanceof ApiError ? e.message : 'Please try again.' }),
    });
  }

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="mr-auto">
            <h1 className="text-xl font-semibold tracking-tight">Media library</h1>
            <p className="text-sm text-muted">Images and video for your posts, in folders and tags.</p>
          </div>
          <div className="relative w-full sm:w-72">
            <label htmlFor={searchId} className="sr-only">
              Search media
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              id={searchId}
              type="search"
              value={filters.query}
              onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
              placeholder="Search name, alt text, tags"
              className="h-10 w-full rounded-ctl border border-line bg-surface pr-3 pl-9 text-sm placeholder:text-muted"
            />
          </div>
        </div>

        <div className="mt-4">
          <UploadDropzone onFiles={upload} disabled={!canEdit} folderLabel={targetFolder} />
          {!canEdit && <p className="mt-1 text-xs text-muted">View-only access: you can browse but not upload or edit.</p>}
          {uploading > 0 && (
            <p className="mt-2 text-sm text-muted" role="status">
              Uploading {uploading} {uploading === 1 ? 'file' : 'files'}…
            </p>
          )}
        </div>

        <GeneratePanel disabled={!canEdit} />

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <nav aria-label="Folders" className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            {[{ folder: null as string | null, count: assets.length }, ...folders].map(({ folder, count }) => {
              const active = filters.folder === folder;
              return (
                <button
                  key={folder ?? '__all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilters((f) => ({ ...f, folder }))}
                  className={cn(
                    'flex h-10 shrink-0 items-center gap-2 rounded-ctl border px-3 text-sm font-medium transition-colors lg:w-full',
                    active ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface hover:bg-surface-2',
                  )}
                >
                  {folder === null ? <Images className="size-4" aria-hidden="true" /> : <Folder className="size-4" aria-hidden="true" />}
                  <span className="min-w-0 flex-1 truncate text-left">{folder ?? 'All media'}</span>
                  <span className="text-xs tabular-nums text-muted">{isLoading ? '–' : count}</span>
                </button>
              );
            })}
            {canEdit &&
              (addingFolder ? (
                <form
                  className="flex shrink-0 gap-1.5 lg:w-full"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitFolder();
                  }}
                >
                  <label htmlFor={folderId} className="sr-only">
                    New folder name
                  </label>
                  <input
                    id={folderId}
                    autoFocus
                    value={folderName}
                    onChange={(e) => setFolderName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setAddingFolder(false)}
                    placeholder="Folder name"
                    className="h-10 min-w-0 flex-1 rounded-ctl border border-line bg-surface px-3 text-sm placeholder:text-muted"
                  />
                  <Button type="submit" variant="primary" size="sm" className="h-10" disabled={!folderName.trim()}>
                    Add
                  </Button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingFolder(true)}
                  className="flex h-10 shrink-0 items-center gap-2 rounded-ctl px-3 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink lg:w-full"
                >
                  <FolderPlus className="size-4" aria-hidden="true" />
                  New folder
                </button>
              ))}
          </nav>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div role="group" aria-label="Type" className="flex rounded-ctl border border-line p-0.5 text-sm">
                {TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={filters.type === t.id}
                    onClick={() => setFilters((f) => ({ ...f, type: t.id }))}
                    className={cn(
                      'h-8 rounded-[6px] px-3 font-medium transition-colors',
                      filters.type === t.id ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <label className="ml-auto flex items-center gap-2 text-sm text-muted">
                Sort
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as MediaSort)}
                  className="h-9 rounded-ctl border border-line bg-surface px-2 text-sm text-ink"
                >
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {tags.length > 0 && (
              <div role="group" aria-label="Tags" className="mt-3 flex flex-wrap gap-1.5">
                {tags.map(({ tag, count }) => {
                  const on = filters.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setFilters((f) => ({ ...f, tags: on ? f.tags.filter((t) => t !== tag) : [...f.tags, tag] }))
                      }
                      className={cn(
                        'h-7 rounded-full border px-2.5 text-xs font-medium transition-colors',
                        on ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:text-ink',
                      )}
                    >
                      #{tag} <span className="tabular-nums opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {chosen.length > 0 && (
              <div
                role="region"
                aria-label="Selection"
                className="sticky top-0 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface p-2 shadow-float"
              >
                <span className="px-2 text-sm font-medium">{chosen.length} selected</span>
                <Button variant="primary" size="sm" onClick={() => openComposer({ mediaIds: chosen.map((a) => a.id) })}>
                  Use in post
                </Button>
                {canEdit && (
                  <>
                    <label className="sr-only" htmlFor={`${folderId}-move`}>
                      Move selected to folder
                    </label>
                    <select
                      id={`${folderId}-move`}
                      value=""
                      onChange={(e) => e.target.value && moveChosen(e.target.value)}
                      className="h-8 rounded-ctl border border-line bg-surface px-2 text-sm"
                    >
                      <option value="">Move to…</option>
                      {folders.map(({ folder }) => (
                        <option key={folder} value={folder}>
                          {folder}
                        </option>
                      ))}
                    </select>
                    <Button variant="ghost" size="sm" className="text-st-failed" onClick={deleteChosen}>
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Delete
                    </Button>
                  </>
                )}
                <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelected(new Set())}>
                  <X className="size-3.5" aria-hidden="true" />
                  Clear
                </Button>
              </div>
            )}

            <div className="mt-4">
              {isLoading ? (
                <div className="columns-2 gap-3 md:columns-3 xl:columns-4" aria-busy="true" aria-label="Loading media">
                  {[180, 120, 220, 150, 200, 130, 170, 140].map((h, i) => (
                    <Skeleton key={i} className="mb-3 break-inside-avoid" style={{ height: h }} />
                  ))}
                </div>
              ) : isError ? (
                <EmptyState
                  Icon={Images}
                  title="Couldn't load the library"
                  description="Something went wrong while fetching your media."
                  action={<Button onClick={() => refetch()}>Retry</Button>}
                />
              ) : assets.length === 0 ? (
                <EmptyState
                  Icon={Images}
                  title="Your library is empty"
                  description={canEdit ? 'Drop images or video above to start building it.' : 'Nothing has been uploaded yet.'}
                />
              ) : visible.length === 0 ? (
                <EmptyState
                  Icon={Search}
                  title="No media matches"
                  description="Try a different search, or clear the filters."
                  action={
                    filtered ? (
                      <Button onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <p className="mb-3 text-xs text-muted" aria-live="polite">
                    {filtered ? `${visible.length} of ${assets.length} items` : `${assets.length} items`}
                  </p>
                  <ul className="columns-2 gap-3 md:columns-3 xl:columns-4">
                    {visible.map((asset) => (
                      <MediaTile
                        key={asset.id}
                        asset={asset}
                        selected={selected.has(asset.id)}
                        selecting={selected.size > 0}
                        canSelect={canEdit}
                        onOpen={() => openDetail(asset.id)}
                        onToggle={() => toggle(asset.id)}
                      />
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <MediaDetail
        asset={detail}
        folders={folders.map((f) => f.folder)}
        canEdit={canEdit}
        onClose={() => openDetail(null)}
      />
    </div>
  );
}
