/**
 * The AI image and video engine. It talks to fal.ai's queue API: submit a job, poll until it is
 * done, then store the result in the media library like any other upload.
 * Off unless FAL_KEY is set. Model ids can be changed with FAL_IMAGE_MODEL / FAL_VIDEO_MODEL.
 */
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { UPLOAD_DIR, addFolder, getMedia, saveMedia, type MediaRow } from './db.js';

export type AiKind = 'image' | 'video';
export type AiAspect = '1:1' | '16:9' | '9:16';

const QUEUE = 'https://queue.fal.run';
const FOLDER = 'AI Generated';
const MAX_BYTES = 300 * 1024 * 1024;
const GIVE_UP_MS = 12 * 60 * 1000;

const key = () => process.env.FAL_KEY?.trim() || '';
const models = () => ({
  image: process.env.FAL_IMAGE_MODEL?.trim() || 'fal-ai/flux/schnell',
  video: process.env.FAL_VIDEO_MODEL?.trim() || 'fal-ai/ltx-video',
});

export function aiStatus(): { enabled: boolean; models: { image: string; video: string } } {
  return { enabled: Boolean(key()), models: models() };
}

export interface AiJob {
  id: string;
  kind: AiKind;
  prompt: string;
  status: 'running' | 'done' | 'failed';
  mediaId?: string;
  error?: string;
  startedAt: number;
}

const jobs = new Map<string, AiJob>();

export function getJob(id: string): AiJob | undefined {
  return jobs.get(id);
}

const IMAGE_SIZE: Record<AiAspect, string> = { '1:1': 'square_hd', '16:9': 'landscape_16_9', '9:16': 'portrait_16_9' };
const DIMENSIONS: Record<AiAspect, [number, number]> = { '1:1': [1024, 1024], '16:9': [1344, 768], '9:16': [768, 1344] };

async function fal(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Key ${key()}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (!res.ok) {
    const detail = (body as { detail?: unknown } | undefined)?.detail;
    throw new Error(typeof detail === 'string' ? detail : `The AI service answered ${res.status}.`);
  }
  return body;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Starts a job and returns at once; the caller polls getJob. */
export function startGeneration(input: { kind: AiKind; prompt: string; aspect: AiAspect; imageUrl?: string }): AiJob {
  const job: AiJob = { id: `ai_${randomUUID()}`, kind: input.kind, prompt: input.prompt, status: 'running', startedAt: Date.now() };
  jobs.set(job.id, job);
  // Keep the map small: forget finished jobs after a while.
  for (const [id, j] of jobs) if (j.status !== 'running' && Date.now() - j.startedAt > 60 * 60 * 1000) jobs.delete(id);
  void run(job, input).catch((error) => {
    job.status = 'failed';
    job.error = error instanceof Error ? error.message : 'Generation failed.';
  });
  return job;
}

async function run(job: AiJob, input: { kind: AiKind; prompt: string; aspect: AiAspect; imageUrl?: string }): Promise<void> {
  const model = models()[input.kind];
  const body: Record<string, unknown> =
    input.kind === 'image'
      ? { prompt: input.prompt, image_size: IMAGE_SIZE[input.aspect], num_images: 1 }
      : { prompt: input.prompt, aspect_ratio: input.aspect, ...(input.imageUrl ? { image_url: input.imageUrl } : {}) };
  const submitted = (await fal(`${QUEUE}/${model}`, { method: 'POST', body: JSON.stringify(body) })) as {
    status_url?: string;
    response_url?: string;
  };
  if (!submitted.status_url || !submitted.response_url) throw new Error('The AI service did not accept the job.');

  for (;;) {
    if (Date.now() - job.startedAt > GIVE_UP_MS) throw new Error('This is taking too long. Try again.');
    await pause(input.kind === 'image' ? 1500 : 5000);
    const status = (await fal(submitted.status_url)) as { status?: string };
    if (status.status === 'COMPLETED') break;
    if (status.status && !['IN_QUEUE', 'IN_PROGRESS'].includes(status.status)) throw new Error('The AI service could not make this one.');
  }

  const result = (await fal(submitted.response_url)) as {
    images?: { url?: string; width?: number; height?: number }[];
    video?: { url?: string };
  };
  const file = input.kind === 'image' ? result.images?.[0] : result.video;
  const fileUrl = file?.url;
  if (!fileUrl || !/^https:\/\//.test(fileUrl)) throw new Error('The AI service returned no file.');

  const download = await fetch(fileUrl);
  if (!download.ok) throw new Error('Could not download the result.');
  const buffer = Buffer.from(await download.arrayBuffer());
  if (buffer.length === 0 || buffer.length > MAX_BYTES) throw new Error('The result file was not usable.');
  const mime = (download.headers.get('content-type') ?? '').split(';')[0] || (input.kind === 'image' ? 'image/png' : 'video/mp4');
  if (!mime.startsWith(`${input.kind}/`) || mime.includes('svg')) throw new Error('The result was not a ' + input.kind + '.');

  const fileId = randomUUID();
  await writeFile(join(UPLOAD_DIR, fileId), buffer);
  await writeFile(join(UPLOAD_DIR, `${fileId}.type`), mime);

  addFolder(FOLDER);
  const [w, h] = DIMENSIONS[input.aspect];
  const media: MediaRow = {
    id: `media_${randomUUID()}`,
    name: input.prompt.replace(/\s+/g, ' ').slice(0, 60),
    url: `/api/uploads/${fileId}`,
    type: input.kind,
    width: (input.kind === 'image' && (file as { width?: number }).width) || w,
    height: (input.kind === 'image' && (file as { height?: number }).height) || h,
    folder: FOLDER,
    tags: ['ai'],
    usageCount: 0,
    createdAt: new Date().toISOString(),
  };
  saveMedia(media);
  job.mediaId = getMedia(media.id)?.id;
  job.status = 'done';
}
