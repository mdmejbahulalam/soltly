/** `#RGB` or `#RRGGBB` (the `#` is optional) as upper-case `#RRGGBB`, or null if it isn't a colour. */
export function normalizeHex(raw: string): string | null {
  const hex = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return `#${[...hex].map((c) => c + c).join('')}`.toUpperCase();
  }
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex}`.toUpperCase() : null;
}

/** Black or white, whichever reads better on this colour. */
export function textOn(hex: string): '#000000' | '#FFFFFF' {
  const value = normalizeHex(hex) ?? '#FFFFFF';
  const channel = (i: number) => {
    const c = parseInt(value.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
  return luminance > 0.4 ? '#000000' : '#FFFFFF';
}

/** `#SlotlyTips`: one leading `#`, letters, numbers and underscores only. Case is kept. Empty if nothing is left. */
export function normalizeHashtag(raw: string): string {
  const word = raw.trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
  return word ? `#${word}` : '';
}

/** Adds hashtags (split on commas, spaces and newlines), skipping repeats however they are cased. */
export function mergeHashtags(existing: string[], input: string): string[] {
  const out = [...existing];
  const seen = new Set(existing.map((h) => h.toLowerCase()));
  for (const part of input.split(/[\s,]+/)) {
    const tag = normalizeHashtag(part);
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      out.push(tag);
    }
  }
  return out;
}

/** Appends hashtags the caption doesn't already contain, on their own line. */
export function appendHashtags(caption: string, hashtags: string[]): string {
  const have = new Set((caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.toLowerCase()));
  const missing = hashtags.filter((h) => !have.has(h.toLowerCase()));
  if (missing.length === 0) return caption;
  const base = caption.trimEnd();
  return base ? `${base}\n\n${missing.join(' ')}` : missing.join(' ');
}
