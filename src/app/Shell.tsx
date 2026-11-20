import { useEffect, useMemo } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Toaster } from '@/components/ui/Toaster';
import { ComposerDialog } from '@/features/composer/ComposerDialog';
import { CommandPalette } from '@/features/shortcuts/CommandPalette';
import { ShortcutsDialog } from '@/features/shortcuts/ShortcutsDialog';
import { useHotkeys } from '@/lib/useHotkeys';
import { useUI } from '@/store/ui';
import { MobileTabBar } from './MobileTabBar';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

const TITLES: Record<string, string> = {
  calendar: 'Calendar',
  queue: 'Queue',
  drafts: 'Drafts',
  approvals: 'Approvals',
  media: 'Media library',
  analytics: 'Analytics',
  inbox: 'Inbox',
  settings: 'Settings',
  onboarding: 'Connect a channel',
};

export function Shell() {
  const openComposer = useUI((s) => s.openComposer);
  const setPaletteOpen = useUI((s) => s.setPaletteOpen);
  const setShortcutsOpen = useUI((s) => s.setShortcutsOpen);
  const { pathname } = useLocation();

  // Each page gets its own title, so screen readers and tabs say where you are.
  useEffect(() => {
    const page = TITLES[pathname.split('/')[1] ?? ''];
    document.title = page ? `${page} · Slotly` : 'Slotly';
  }, [pathname]);

  const keys = useMemo(
    () => ({
      c: () => openComposer(),
      '?': () => setShortcutsOpen(true),
      '/': () => document.querySelector<HTMLInputElement>('header input[type="search"]')?.focus(),
    }),
    [openComposer, setShortcutsOpen],
  );
  useHotkeys(keys);

  // Ctrl/⌘ K works even while typing, unlike the single-key shortcuts.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setPaletteOpen]);

  return (
    <div className="flex h-dvh bg-canvas text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[90] focus:rounded-ctl focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-ink"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" tabIndex={-1} className="relative min-h-0 flex-1 overflow-hidden outline-none">
          <Outlet />
        </main>
        <MobileTabBar />
      </div>
      <ComposerDialog />
      <CommandPalette />
      <ShortcutsDialog />
      <Toaster />
    </div>
  );
}
