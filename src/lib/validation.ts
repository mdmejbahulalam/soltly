import type { MediaAsset, Platform } from '@/types/domain';
import { PLATFORMS } from './platforms';

export interface ValidationIssue {
  code: 'empty' | 'too_long' | 'missing_alt' | 'no_channels' | 'past_time' | 'bad_aspect';
  severity: 'error' | 'warning';
  platform?: Platform;
  channelId?: string;
  mediaId?: string;
  message: string;
}

function segmenter(): Intl.Segmenter | null {
  return typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;
}

function graphemes(text: string): string[] {
  const seg = segmenter();
  return seg ? [...seg.segment(text)].map((s) => s.segment) : [...text];
}

/** Counts user-perceived characters (emoji count as one). */
export function countChars(text: string): number {
  return graphemes(text).length;
}

/** Shortens text to `max` characters, ending with an ellipsis when it was cut. */
export function truncateToLimit(text: string, max: number): string {
  const parts = graphemes(text);
  if (parts.length <= max) return text;
  return parts.slice(0, Math.max(0, max - 1)).join('').trimEnd() + '…';
}

export function validateCaption(caption: string, platforms: Platform[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (platforms.length === 0) {
    issues.push({ code: 'no_channels', severity: 'error', message: 'Pick at least one channel.' });
  }
  if (caption.trim().length === 0) {
    issues.push({ code: 'empty', severity: 'error', message: 'Add a caption before scheduling.' });
    return issues;
  }
  const length = countChars(caption);
  for (const platform of platforms) {
    const { maxChars, label } = PLATFORMS[platform];
    if (length > maxChars) {
      issues.push({
        code: 'too_long',
        severity: 'error',
        platform,
        message: `${label}: ${length - maxChars} characters over the ${maxChars} limit.`,
      });
    }
  }
  return issues;
}

export function validateMedia(media: Pick<MediaAsset, 'id' | 'altText' | 'type'>[]): ValidationIssue[] {
  return media
    .filter((m) => m.type === 'image' && !m.altText?.trim())
    .map((m) => ({
      code: 'missing_alt' as const,
      severity: 'warning' as const,
      mediaId: m.id,
      message: 'An image is missing alt text.',
    }));
}

/** Instagram feed images must sit between 4:5 (0.8) and 1.91:1. */
export function validateAspectRatio(
  media: { id: string; type: 'image' | 'video'; width?: number; height?: number }[],
  platforms: Platform[],
): ValidationIssue[] {
  if (!platforms.includes('instagram')) return [];
  return media
    .filter((m) => m.type === 'image' && m.width && m.height)
    .filter((m) => {
      const ratio = (m.width as number) / (m.height as number);
      return ratio < 0.8 || ratio > 1.91;
    })
    .map((m) => ({
      code: 'bad_aspect' as const,
      severity: 'warning' as const,
      platform: 'instagram' as const,
      mediaId: m.id,
      message: 'Instagram: use an image between 4:5 and 1.91:1.',
    }));
}

export function validateSchedule(when: Date, now: Date = new Date()): ValidationIssue[] {
  return when.getTime() <= now.getTime()
    ? [{ code: 'past_time', severity: 'error', message: 'Pick a time in the future.' }]
    : [];
}
