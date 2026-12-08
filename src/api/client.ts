// The single boundary between the UI and the backend. To use a real API, point
// BASE_URL at it and set VITE_USE_MOCKS=false; nothing else needs to change.
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import type { DateRange } from '@/lib/analytics';
import { applyInboxPatch, type InboxPatch } from '@/lib/inbox';
import { applyMediaPatch, type MediaPatch } from '@/lib/media';
import { applyPatch, type PostPatch } from '@/lib/posts';
import type { QueueAssignment } from '@/lib/queue';
import { statusAfterReschedule } from '@/lib/reschedule';
import { REAL_POSTS } from '@/lib/realChannels';
import { useSession } from '@/store/session';
import {
  analyticsSummarySchema,
  billingSchema,
  brandKitSchema,
  channelSchema,
  commentSchema,
  heatmapSchema,
  inboxItemSchema,
  inviteSchema,
  mediaAssetSchema,
  notificationPrefsSchema,
  postPerformanceSchema,
  postSchema,
  queueSlotSchema,
  userSchema,
  workspaceSchema,
  type BrandKit,
  type Channel,
  type Comment,
  type InboxItem,
  type MediaAsset,
  type NotificationPrefs,
  type Platform,
  type PlanId,
  type Role,
  type Post,
  type PostStatus,
  type QueueSlot,
} from '@/types/domain';

const BASE_URL = import.meta.env.VITE_API_URL ?? '';

/** A failed request. `message` is the server's own explanation when it gave one. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': useSession.getState().userId,
      'X-User-Role': useSession.getState().role,
      ...init?.headers,
    },
  });
  // The sign-in expired (or the server was restarted with a new password): reload to show the login page.
  if (response.status === 401 && !path.startsWith('/api/auth/')) {
    window.location.reload();
    throw new ApiError('Sign in to continue.', 401);
  }
  if (!response.ok) {
    let message = `Request to ${path} failed (${response.status})`;
    try {
      const body = (await response.json()) as { message?: unknown };
      if (typeof body.message === 'string') message = body.message;
    } catch {
      /* not JSON: keep the generic message */
    }
    throw new ApiError(message, response.status);
  }
  return schema.parse(await response.json());
}

const okSchema = z.object({ ok: z.boolean() });

// ---- Reads ----------------------------------------------------------------

export const usePosts = () =>
  useQuery({
    queryKey: ['posts'],
    queryFn: () => request('/api/posts', z.array(postSchema)),
    // The server's publisher changes statuses on its own, so look again while something is on its way out.
    refetchInterval: (query) =>
      REAL_POSTS && query.state.data?.some((p) => p.status === 'scheduled' || p.status === 'publishing') ? 10_000 : false,
  });

export const useChannels = () =>
  useQuery({ queryKey: ['channels'], queryFn: () => request('/api/channels', z.array(channelSchema)) });

export const useUsers = () =>
  useQuery({ queryKey: ['users'], queryFn: () => request('/api/users', z.array(userSchema)) });

export const useQueueSlots = () =>
  useQuery({
    queryKey: ['queue-slots'],
    queryFn: () => request('/api/queue-slots', z.array(queueSlotSchema)),
  });

/** Previous data stays on screen while a new range loads, so the page doesn't flash empty. */
export const useAnalyticsSummary = (range: DateRange) =>
  useQuery({
    queryKey: ['analytics', 'summary', range.from, range.to],
    queryFn: () => request(`/api/analytics/summary?from=${range.from}&to=${range.to}`, analyticsSummarySchema),
    placeholderData: keepPreviousData,
  });

export const useAnalyticsPosts = (range: DateRange) =>
  useQuery({
    queryKey: ['analytics', 'posts', range.from, range.to],
    queryFn: () => request(`/api/analytics/posts?from=${range.from}&to=${range.to}`, z.array(postPerformanceSchema)),
    placeholderData: keepPreviousData,
  });

export const useHeatmap = (channelIds: string[]) =>
  useQuery({
    queryKey: ['analytics', 'heatmap', [...channelIds].sort().join(',')],
    queryFn: () =>
      request(`/api/analytics/heatmap?channels=${encodeURIComponent([...channelIds].sort().join(','))}`, heatmapSchema),
    placeholderData: keepPreviousData,
  });

export const useMedia = () =>
  useQuery({ queryKey: ['media'], queryFn: () => request('/api/media', z.array(mediaAssetSchema)) });

export const useMediaFolders = () =>
  useQuery({ queryKey: ['media-folders'], queryFn: () => request('/api/media-folders', z.array(z.string())) });

/** Every comment and review decision. Filter by `postId` to get one thread. */
export const useComments = () =>
  useQuery({ queryKey: ['comments'], queryFn: () => request('/api/comments', z.array(commentSchema)) });

// ---- Cache helpers ----------------------------------------------------------

function replacePost(posts: Post[] | undefined, next: Post): Post[] | undefined {
  return posts?.map((p) => (p.id === next.id ? next : p));
}

function putBack(queryClient: QueryClient, originals: Post[]) {
  queryClient.setQueryData<Post[]>(['posts'], (old) =>
    old?.map((p) => originals.find((o) => o.id === p.id) ?? p),
  );
}

// ---- Posts ------------------------------------------------------------------

/**
 * Anything a post needs to be created. A full `Post` also fits, which is how
 * Undo brings back a deleted post with the same id.
 */
export type NewPost = Pick<Post, 'caption' | 'channelIds' | 'mediaIds' | 'variants' | 'status'> &
  Partial<
    Pick<
      Post,
      'id' | 'scheduledAt' | 'queueSlotId' | 'authorId' | 'approverId' | 'failureReason' | 'createdAt'
    >
  >;

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewPost) =>
      request('/api/posts', postSchema, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: (post: Post) => {
      queryClient.setQueryData<Post[]>(['posts'], (old) => (old ? [...old, post] : [post]));
      void queryClient.invalidateQueries({ queryKey: ['media'] }); // usage counts
    },
  });
}

/** Edits any part of a post. The calendar updates at once; a failure puts only that post back. */
export function useUpdatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: PostPatch }) =>
      request(`/api/posts/${id}`, postSchema, { method: 'PATCH', body: JSON.stringify(patch) }),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: ['posts'] });
      const previous = queryClient.getQueryData<Post[]>(['posts'])?.find((p) => p.id === id);
      if (previous) {
        queryClient.setQueryData<Post[]>(['posts'], (old) => replacePost(old, applyPatch(previous, patch)));
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) putBack(queryClient, [context.previous]);
    },
    onSuccess: (post) => {
      queryClient.setQueryData<Post[]>(['posts'], (old) => replacePost(old, post));
      void queryClient.invalidateQueries({ queryKey: ['media'] }); // usage counts
    },
  });
}

export function useDeletePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request(`/api/posts/${id}`, okSchema, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['media'] }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['posts'] });
      const previous = queryClient.getQueryData<Post[]>(['posts'])?.find((p) => p.id === id);
      queryClient.setQueryData<Post[]>(['posts'], (old) => old?.filter((p) => p.id !== id));
      return { previous };
    },
    onError: (_error, _id, context) => {
      const original = context?.previous;
      if (original) queryClient.setQueryData<Post[]>(['posts'], (old) => (old ? [...old, original] : [original]));
    },
  });
}

export interface RescheduleInput {
  id: string;
  /** ISO 8601, UTC. */
  scheduledAt: string;
  /** Only set when restoring a post exactly as it was (undo). */
  status?: PostStatus;
  /** The queue slot the post sits in at its new time. Leave out to clear the link. */
  queueSlotId?: string | null;
}

/**
 * Reschedules a post. The calendar updates immediately (optimistic); if the
 * server refuses, only that post is put back, so other in-flight moves survive.
 */
export function useReschedulePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, scheduledAt, status, queueSlotId }: RescheduleInput) =>
      request(`/api/posts/${id}/schedule`, postSchema, {
        method: 'PATCH',
        body: JSON.stringify({ scheduledAt, status, queueSlotId }),
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: ['posts'] });
      const previous = queryClient.getQueryData<Post[]>(['posts'])?.find((p) => p.id === input.id);
      if (previous) {
        queryClient.setQueryData<Post[]>(['posts'], (old) =>
          replacePost(old, {
            ...previous,
            scheduledAt: input.scheduledAt,
            status: input.status ?? statusAfterReschedule(previous.status),
            queueSlotId: input.queueSlotId ?? undefined,
          }),
        );
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) putBack(queryClient, [context.previous]);
    },
    onSuccess: (post) => {
      queryClient.setQueryData<Post[]>(['posts'], (old) => replacePost(old, post));
    },
  });
}

// ---- Media ------------------------------------------------------------------

/**
 * What an upload needs. A real API would take the file itself (multipart); the
 * mock stores the browser's object URL, which lives as long as the page does.
 */
export type NewMedia = Pick<MediaAsset, 'name' | 'url' | 'type' | 'width' | 'height'> &
  Partial<Pick<MediaAsset, 'id' | 'thumbnailUrl' | 'altText' | 'folder' | 'tags' | 'createdAt'>>;

/** A file picked in the browser only exists here. With a real server it has to be sent there first. */
async function uploadIfLocal(url: string): Promise<string> {
  if (!url.startsWith('blob:')) return url;
  const blob = await (await fetch(url)).blob();
  const response = await fetch(`${BASE_URL}/api/uploads`, {
    method: 'POST',
    headers: {
      'Content-Type': blob.type || 'application/octet-stream',
      'X-User-Id': useSession.getState().userId,
      'X-User-Role': useSession.getState().role,
    },
    body: blob,
  });
  const body = (await response.json().catch(() => ({}))) as { url?: string; message?: string };
  if (!response.ok || !body.url) throw new ApiError(body.message ?? 'The upload failed.', response.status);
  return body.url;
}

export function useCreateMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewMedia) =>
      request('/api/media', mediaAssetSchema, {
        method: 'POST',
        body: JSON.stringify(REAL_POSTS ? { ...input, url: await uploadIfLocal(input.url) } : input),
      }),
    onSuccess: (asset: MediaAsset) => {
      queryClient.setQueryData<MediaAsset[]>(['media'], (old) =>
        old ? [...old.filter((m) => m.id !== asset.id), asset] : [asset],
      );
      void queryClient.invalidateQueries({ queryKey: ['media-folders'] });
    },
  });
}

/** Renames, re-tags, re-files or describes an asset. Shows at once; a failure puts it back. */
export function useUpdateMedia() {
  const queryClient = useQueryClient();
  const replace = (old: MediaAsset[] | undefined, next: MediaAsset) => old?.map((m) => (m.id === next.id ? next : m));
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: MediaPatch }) =>
      request(`/api/media/${id}`, mediaAssetSchema, { method: 'PATCH', body: JSON.stringify(patch) }),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: ['media'] });
      const previous = queryClient.getQueryData<MediaAsset[]>(['media'])?.find((m) => m.id === id);
      if (previous) {
        queryClient.setQueryData<MediaAsset[]>(['media'], (old) => replace(old, applyMediaPatch(previous, patch)));
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      const original = context?.previous;
      if (original) queryClient.setQueryData<MediaAsset[]>(['media'], (old) => replace(old, original));
    },
    onSuccess: (asset, { patch }) => {
      queryClient.setQueryData<MediaAsset[]>(['media'], (old) => replace(old, asset));
      if (patch.folder !== undefined) void queryClient.invalidateQueries({ queryKey: ['media-folders'] });
    },
  });
}

export function useDeleteMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request(`/api/media/${id}`, okSchema, { method: 'DELETE' }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['media'] });
      const previous = queryClient.getQueryData<MediaAsset[]>(['media'])?.find((m) => m.id === id);
      queryClient.setQueryData<MediaAsset[]>(['media'], (old) => old?.filter((m) => m.id !== id));
      return { previous };
    },
    onError: (_error, _id, context) => {
      const original = context?.previous;
      if (original) queryClient.setQueryData<MediaAsset[]>(['media'], (old) => (old ? [...old, original] : [original]));
    },
  });
}

export function useCreateFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      request('/api/media-folders', z.string(), { method: 'POST', body: JSON.stringify({ name }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['media-folders'] }),
  });
}

// ---- Review -----------------------------------------------------------------

/** Moves a post from "needs approval" to "approved" as the signed-in user. Rolls back if refused. */
export function useApprovePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request(`/api/posts/${id}/approve`, postSchema, { method: 'POST' }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['posts'] });
      const previous = queryClient.getQueryData<Post[]>(['posts'])?.find((p) => p.id === id);
      if (previous) {
        const patch: PostPatch = { status: 'approved', approverId: useSession.getState().userId };
        queryClient.setQueryData<Post[]>(['posts'], (old) => replacePost(old, applyPatch(previous, patch)));
      }
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) putBack(queryClient, [context.previous]);
    },
    onSuccess: (post) => {
      queryClient.setQueryData<Post[]>(['posts'], (old) => replacePost(old, post));
      void queryClient.invalidateQueries({ queryKey: ['comments'] });
    },
  });
}

/** Sends a post back to draft with a note for the author. */
export function useRequestChanges() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      request(`/api/posts/${id}/request-changes`, postSchema, { method: 'POST', body: JSON.stringify({ note }) }),
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: ['posts'] });
      const previous = queryClient.getQueryData<Post[]>(['posts'])?.find((p) => p.id === id);
      if (previous) {
        queryClient.setQueryData<Post[]>(['posts'], (old) =>
          replacePost(old, applyPatch(previous, { status: 'draft' })),
        );
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) putBack(queryClient, [context.previous]);
    },
    onSuccess: (post) => {
      queryClient.setQueryData<Post[]>(['posts'], (old) => replacePost(old, post));
      void queryClient.invalidateQueries({ queryKey: ['comments'] });
    },
  });
}

export function useAddComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, body }: { postId: string; body: string }) =>
      request(`/api/posts/${postId}/comments`, commentSchema, { method: 'POST', body: JSON.stringify({ body }) }),
    onSuccess: (comment: Comment) => {
      queryClient.setQueryData<Comment[]>(['comments'], (old) => (old ? [...old, comment] : [comment]));
    },
  });
}

// ---- Queue ------------------------------------------------------------------

/** Reassigns several posts to new slots in one go (drag to reorder the queue). */
export function useReorderQueue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (assignments: QueueAssignment[]) =>
      request('/api/queue/reorder', z.array(postSchema), {
        method: 'POST',
        body: JSON.stringify({ assignments }),
      }),
    onMutate: async (assignments) => {
      await queryClient.cancelQueries({ queryKey: ['posts'] });
      const ids = new Set(assignments.map((a) => a.id));
      const previous = (queryClient.getQueryData<Post[]>(['posts']) ?? []).filter((p) => ids.has(p.id));
      queryClient.setQueryData<Post[]>(['posts'], (old) =>
        old?.map((p) => {
          const a = assignments.find((x) => x.id === p.id);
          return a ? { ...p, scheduledAt: a.scheduledAt, queueSlotId: a.queueSlotId } : p;
        }),
      );
      return { previous };
    },
    onError: (_error, _assignments, context) => {
      if (context?.previous) putBack(queryClient, context.previous);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<Post[]>(['posts'], (old) =>
        old?.map((p) => updated.find((u) => u.id === p.id) ?? p),
      );
    },
  });
}

export function useCreateQueueSlot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Pick<QueueSlot, 'channelId' | 'weekday' | 'time'>) =>
      request('/api/queue-slots', queueSlotSchema, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['queue-slots'] }),
  });
}

export function useDeleteQueueSlot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request(`/api/queue-slots/${id}`, okSchema, { method: 'DELETE' }),
    onSuccess: () => {
      // Posts in a deleted slot stay scheduled but lose their slot link.
      void queryClient.invalidateQueries({ queryKey: ['queue-slots'] });
      void queryClient.invalidateQueries({ queryKey: ['posts'] });
    },
  });
}

/** Pauses or resumes every slot of one channel. Flips instantly, rolls back on error. */
export function usePauseChannelQueue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, paused }: { channelId: string; paused: boolean }) =>
      request(`/api/channels/${channelId}/queue`, z.array(queueSlotSchema), {
        method: 'PATCH',
        body: JSON.stringify({ paused }),
      }),
    onMutate: async ({ channelId, paused }) => {
      await queryClient.cancelQueries({ queryKey: ['queue-slots'] });
      const previous = queryClient.getQueryData<QueueSlot[]>(['queue-slots']);
      queryClient.setQueryData<QueueSlot[]>(['queue-slots'], (old) =>
        old?.map((s) => (s.channelId === channelId ? { ...s, paused } : s)),
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(['queue-slots'], context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['queue-slots'] }),
  });
}

// ---- Channels ---------------------------------------------------------------

export function useConnectChannel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { platform: Platform; handle?: string }) =>
      request('/api/channels', channelSchema, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['channels'] });
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    },
  });
}

const connectLinkSchema = z.object({ redirectUrl: z.string().url() });

/** Real accounts: ask the server for the platform's sign-in page. The caller sends the browser there. */
export function useStartConnect() {
  return useMutation({
    mutationFn: (input: { platform: Platform }) =>
      request('/api/channels/connect', connectLinkSchema, { method: 'POST', body: JSON.stringify(input) }),
  });
}

/** Real accounts: remove the connection on the server. */
export function useRemoveChannel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`${BASE_URL}/api/channels/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!response.ok) throw new ApiError('Could not disconnect this channel.', response.status);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['channels'] }),
  });
}

/** Reconnect or disconnect. Channels are never deleted, so posts and history keep pointing at something real. */
export function useSetChannelHealth() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, health }: { id: string; health: Channel['health'] }) =>
      request(`/api/channels/${id}`, channelSchema, { method: 'PATCH', body: JSON.stringify({ health }) }),
    onMutate: async ({ id, health }) => {
      await queryClient.cancelQueries({ queryKey: ['channels'] });
      const previous = queryClient.getQueryData<Channel[]>(['channels']);
      queryClient.setQueryData<Channel[]>(['channels'], (old) => old?.map((c) => (c.id === id ? { ...c, health } : c)));
      return { previous };
    },
    onError: (_e, _i, context) => {
      if (context?.previous) queryClient.setQueryData(['channels'], context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['channels'] }),
  });
}

// ---- Team -------------------------------------------------------------------

export const useInvites = () =>
  useQuery({ queryKey: ['invites'], queryFn: () => request('/api/invites', z.array(inviteSchema)) });

export function useInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; role: Role }) =>
      request('/api/invites', inviteSchema, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['invites'] });
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    },
  });
}

export function useCancelInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request(`/api/invites/${id}`, okSchema, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['invites'] });
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    },
  });
}

export function useChangeRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) =>
      request(`/api/users/${id}`, userSchema, { method: 'PATCH', body: JSON.stringify({ role }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request(`/api/users/${id}`, okSchema, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    },
  });
}

// ---- Notifications, brand kit, billing, workspace ------------------------------

export const useNotificationPrefs = () =>
  useQuery({ queryKey: ['notification-prefs'], queryFn: () => request('/api/notification-prefs', notificationPrefsSchema) });

/** Every toggle saves at once; a failure puts the previous settings back. */
export function useSaveNotificationPrefs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (prefs: NotificationPrefs) =>
      request('/api/notification-prefs', notificationPrefsSchema, { method: 'PUT', body: JSON.stringify(prefs) }),
    onMutate: async (prefs) => {
      await queryClient.cancelQueries({ queryKey: ['notification-prefs'] });
      const previous = queryClient.getQueryData<NotificationPrefs>(['notification-prefs']);
      queryClient.setQueryData(['notification-prefs'], prefs);
      return { previous };
    },
    onError: (_e, _i, context) => {
      if (context?.previous) queryClient.setQueryData(['notification-prefs'], context.previous);
    },
  });
}

export const useBrandKit = () =>
  useQuery({ queryKey: ['brand-kit'], queryFn: () => request('/api/brand-kit', brandKitSchema) });

export function useSaveBrandKit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (kit: BrandKit) =>
      request('/api/brand-kit', brandKitSchema, { method: 'PUT', body: JSON.stringify(kit) }),
    onSuccess: (kit) => queryClient.setQueryData(['brand-kit'], kit),
  });
}

export const useBilling = () =>
  useQuery({ queryKey: ['billing'], queryFn: () => request('/api/billing', billingSchema) });

export function useChangePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: PlanId) =>
      request('/api/billing/plan', billingSchema, { method: 'PUT', body: JSON.stringify({ plan }) }),
    onSuccess: (billing) => queryClient.setQueryData(['billing'], billing),
  });
}

export const useWorkspace = () =>
  useQuery({ queryKey: ['workspace'], queryFn: () => request('/api/workspace', workspaceSchema) });

/** Switching sample content changes most of what the app shows, so everything refetches. */
export function useSetSampleContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sampleContent: boolean) =>
      request('/api/workspace', workspaceSchema, { method: 'PUT', body: JSON.stringify({ sampleContent }) }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

// ---- Inbox ------------------------------------------------------------------

export const useInbox = () =>
  useQuery({ queryKey: ['inbox'], queryFn: () => request('/api/inbox', z.array(inboxItemSchema)) });

export function useUpdateInboxItem() {
  const queryClient = useQueryClient();
  const replace = (old: InboxItem[] | undefined, next: InboxItem) => old?.map((i) => (i.id === next.id ? next : i));
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: InboxPatch }) =>
      request(`/api/inbox/${id}`, inboxItemSchema, { method: 'PATCH', body: JSON.stringify(patch) }),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: ['inbox'] });
      const previous = queryClient.getQueryData<InboxItem[]>(['inbox'])?.find((i) => i.id === id);
      if (previous) queryClient.setQueryData<InboxItem[]>(['inbox'], (old) => replace(old, applyInboxPatch(previous, patch)));
      return { previous };
    },
    onError: (_e, _i, context) => {
      const original = context?.previous;
      if (original) queryClient.setQueryData<InboxItem[]>(['inbox'], (old) => replace(old, original));
    },
    onSuccess: (item) => queryClient.setQueryData<InboxItem[]>(['inbox'], (old) => replace(old, item)),
  });
}

export function useReplyToInboxItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      request(`/api/inbox/${id}/replies`, inboxItemSchema, { method: 'POST', body: JSON.stringify({ body }) }),
    onSuccess: (item) =>
      queryClient.setQueryData<InboxItem[]>(['inbox'], (old) => old?.map((i) => (i.id === item.id ? item : i))),
  });
}

/** Real accounts: the Facebook Pages a login manages, and which of them are channels. */
export interface FacebookPage {
  id: string;
  name: string;
  canPost: boolean;
  selected: boolean;
}

export function useFacebookPages(channelId: string | null) {
  return useQuery({
    queryKey: ['facebook-pages', channelId],
    enabled: channelId !== null,
    queryFn: () =>
      request(
        `/api/channels/${encodeURIComponent(channelId ?? '')}/pages`,
        z.array(z.object({ id: z.string(), name: z.string(), canPost: z.boolean(), selected: z.boolean() })),
      ),
  });
}

export function useSaveFacebookPages() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ channelId, pageIds }: { channelId: string; pageIds: string[] }) => {
      const response = await fetch(`${BASE_URL}/api/channels/${encodeURIComponent(channelId)}/pages`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageIds }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        throw new ApiError(body.message ?? 'Could not save the Pages.', response.status);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['channels'] });
      void queryClient.invalidateQueries({ queryKey: ['facebook-pages'] });
    },
  });
}

// ---- AI image and video generation ------------------------------------------

export type AiKind = 'image' | 'video';
export type AiAspect = '1:1' | '16:9' | '9:16';

const aiStatusSchema = z.object({ enabled: z.boolean() });
const aiStartSchema = z.object({ id: z.string() });
const aiJobSchema = z.object({
  status: z.enum(['running', 'done', 'failed']),
  error: z.string().optional(),
  media: mediaAssetSchema.optional(),
});

export const useAiStatus = () =>
  useQuery({
    queryKey: ['ai-status'],
    queryFn: () => request('/api/ai/status', aiStatusSchema),
    retry: false,
    staleTime: 30_000,
  });

/** Starts a generation and waits for it. Resolves with the new library asset. */
export function useGenerateMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: AiKind; prompt: string; aspect: AiAspect }): Promise<MediaAsset> => {
      const { id } = await request('/api/ai/generate', aiStartSchema, { method: 'POST', body: JSON.stringify(input) });
      const give = Date.now() + 13 * 60_000;
      while (Date.now() < give) {
        await new Promise((r) => setTimeout(r, input.kind === 'image' ? 2000 : 5000));
        const job = await request(`/api/ai/jobs/${id}`, aiJobSchema);
        if (job.status === 'failed') throw new ApiError(job.error ?? 'Generation failed.', 502);
        if (job.status === 'done' && job.media) return job.media;
      }
      throw new ApiError('This is taking too long. Check the media library in a minute.', 504);
    },
    onSuccess: (asset: MediaAsset) => {
      queryClient.setQueryData<MediaAsset[]>(['media'], (old) =>
        old ? [...old.filter((m) => m.id !== asset.id), asset] : [asset],
      );
      void queryClient.invalidateQueries({ queryKey: ['media-folders'] });
    },
  });
}
