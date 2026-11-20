import type { Platform } from '@/types/domain';

/**
 * Set VITE_REAL_CHANNELS=true (in .env.local) to use real accounts through the Slotly server
 * (see server/). Everything else (posts, queue, inbox...) stays on the mock API for now.
 */
export const REAL_CHANNELS = import.meta.env.VITE_REAL_CHANNELS === 'true';

/** The platforms the server can connect today. */
export const REAL_PLATFORMS: Platform[] = ['x', 'linkedin', 'facebook', 'instagram', 'tiktok', 'youtube'];

/**
 * Set VITE_REAL_POSTS=true to keep posts and media on the Slotly server (SQLite), where the
 * publisher sends due posts to the real platforms. Needs the server running; queue slots,
 * inbox and analytics stay on the mock API.
 */
export const REAL_POSTS = import.meta.env.VITE_REAL_POSTS === 'true';

/**
 * Set VITE_REAL_ANALYTICS=true to show real numbers on the Analytics screen: Facebook Page insights and
 * posts, and YouTube channel and video statistics, read through the Slotly server. Without it the
 * screen shows generated sample numbers.
 */
export const REAL_ANALYTICS = import.meta.env.VITE_REAL_ANALYTICS === 'true';
