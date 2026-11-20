/** Slotly platform id <-> Composio toolkit slug. */
export const PLATFORM_TOOLKITS = {
  x: 'twitter',
  linkedin: 'linkedin',
  facebook: 'facebook',
  instagram: 'instagram',
  tiktok: 'tiktok',
  youtube: 'youtube',
} as const;

export type SupportedPlatform = keyof typeof PLATFORM_TOOLKITS;

export const PLATFORM_LABELS: Record<SupportedPlatform, string> = {
  x: 'X',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
};

export function isSupportedPlatform(value: unknown): value is SupportedPlatform {
  return typeof value === 'string' && Object.hasOwn(PLATFORM_TOOLKITS, value);
}

export function platformForToolkit(slug: string): SupportedPlatform | null {
  const hit = (Object.entries(PLATFORM_TOOLKITS) as [SupportedPlatform, string][]).find(
    ([, toolkit]) => toolkit === slug.toLowerCase(),
  );
  return hit ? hit[0] : null;
}
