import type { NewMedia } from '@/api/client';

function measure(url: string, video: boolean): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (video) {
      const el = document.createElement('video');
      el.preload = 'metadata';
      el.onloadedmetadata = () => resolve({ width: el.videoWidth, height: el.videoHeight });
      el.onerror = () => reject(new Error('unreadable video'));
      el.src = url;
    } else {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('unreadable image'));
      img.src = url;
    }
  });
}

export const isMediaFile = (file: File): boolean => file.type.startsWith('image/') || file.type.startsWith('video/');

/**
 * Turns a chosen file into what the API needs, reading its size so aspect-ratio
 * problems can be spotted later. Returns null for anything that isn't an image or video.
 * A file the browser can't decode is still accepted, with unknown (0×0) dimensions.
 */
export async function readMediaFile(file: File): Promise<NewMedia | null> {
  if (!isMediaFile(file)) return null;
  const video = file.type.startsWith('video/');
  const url = URL.createObjectURL(file);
  const size = await measure(url, video).catch(() => ({ width: 0, height: 0 }));
  return {
    name: file.name.replace(/\.[^.]+$/, '') || 'Untitled',
    url,
    type: video ? 'video' : 'image',
    ...size,
  };
}
