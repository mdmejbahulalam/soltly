import { create } from 'zustand';
import { can } from '@/lib/permissions';
import type { Post } from '@/types/domain';
import { useSession } from './session';
import { toast } from './toasts';

type Theme = 'light' | 'dark';

interface ComposerDefaults {
  /** ISO string of the slot the user clicked, if any. */
  date?: string;
  /** Preselect this channel (e.g. when filling a queue slot). */
  channelId?: string;
  /** The queue slot the new post will occupy. */
  queueSlotId?: string;
  /** Edit this post instead of creating a new one. */
  post?: Post;
  /** Start a new post with these library items attached. */
  mediaIds?: string[];
}

interface UIState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;

  theme: Theme;
  setTheme: (theme: Theme) => void;

  composerOpen: boolean;
  composerDefaults: ComposerDefaults;
  openComposer: (defaults?: ComposerDefaults) => void;
  closeComposer: () => void;

  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;

  /** Empty array = all channels. */
  channelFilter: string[];
  toggleChannel: (id: string) => void;
  clearChannelFilter: () => void;
}

function initialTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export const useUI = create<UIState>((set) => ({
  // Tablets (768–1199px) start with the icon-only sidebar; the toggle still works.
  sidebarCollapsed: typeof window !== 'undefined' && window.innerWidth < 1200,
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  theme: initialTheme(),
  setTheme: (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('slotly-theme', theme);
    } catch {
      /* storage can be blocked; the theme still applies for this session */
    }
    set({ theme });
  },

  composerOpen: false,
  composerDefaults: {},
  openComposer: (defaults = {}) => {
    // One gate for every entry point: buttons, the `C` shortcut, chips and cards.
    if (!can(useSession.getState().role, 'create')) {
      toast({ title: "Your role can't write posts", description: 'Ask an editor, admin or the owner to make this change.' });
      return;
    }
    set({ composerOpen: true, composerDefaults: defaults });
  },
  closeComposer: () => set({ composerOpen: false }),

  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  shortcutsOpen: false,
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),

  channelFilter: [],
  toggleChannel: (id) =>
    set((s) => ({
      channelFilter: s.channelFilter.includes(id)
        ? s.channelFilter.filter((c) => c !== id)
        : [...s.channelFilter, id],
    })),
  clearChannelFilter: () => set({ channelFilter: [] }),
}));
