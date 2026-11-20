import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  FileText,
  Image,
  Inbox,
  Keyboard,
  ListOrdered,
  Moon,
  Plus,
  Settings,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUI } from '@/store/ui';

interface Item {
  id: string;
  label: string;
  Icon: LucideIcon;
  keywords?: string[];
  run: () => void;
}

const ITEM_CLASS =
  'flex cursor-pointer items-center gap-3 rounded-ctl px-3 py-2.5 text-sm text-ink data-[selected=true]:bg-accent-soft data-[selected=true]:text-accent';

export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const setOpen = useUI((s) => s.setPaletteOpen);
  const theme = useUI((s) => s.theme);
  const setTheme = useUI((s) => s.setTheme);
  const openComposer = useUI((s) => s.openComposer);
  const setShortcutsOpen = useUI((s) => s.setShortcutsOpen);
  const navigate = useNavigate();

  const go = (to: string) => () => navigate(to);
  const pages: Item[] = [
    { id: 'calendar', label: 'Go to Calendar', Icon: CalendarDays, run: go('/calendar') },
    { id: 'queue', label: 'Go to Queue', Icon: ListOrdered, run: go('/queue') },
    { id: 'drafts', label: 'Go to Drafts', Icon: FileText, run: go('/drafts') },
    { id: 'approvals', label: 'Go to Approvals', Icon: CheckCircle2, run: go('/approvals') },
    { id: 'media', label: 'Go to Media library', Icon: Image, run: go('/media') },
    { id: 'analytics', label: 'Go to Analytics', Icon: BarChart3, run: go('/analytics') },
    { id: 'inbox', label: 'Go to Inbox', Icon: Inbox, run: go('/inbox') },
    { id: 'settings', label: 'Go to Settings', Icon: Settings, keywords: ['team', 'billing', 'brand'], run: go('/settings/channels') },
  ];
  const actions: Item[] = [
    { id: 'create', label: 'Create post', Icon: Plus, keywords: ['new', 'write'], run: () => openComposer() },
    {
      id: 'theme',
      label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
      Icon: theme === 'dark' ? Sun : Moon,
      keywords: ['dark', 'light', 'mode'],
      run: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
    },
    { id: 'shortcuts', label: 'Show keyboard shortcuts', Icon: Keyboard, run: () => setShortcutsOpen(true) },
  ];

  const choose = (item: Item) => {
    setOpen(false);
    // Let the palette close first so focus returns before another dialog opens.
    setTimeout(item.run, 0);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[15dvh] left-1/2 z-50 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-card border border-line bg-surface shadow-float"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <Command label="Command palette">
            <Command.Input
              autoFocus
              placeholder="Type a command or page…"
              className="h-12 w-full border-b border-line bg-transparent px-4 text-sm outline-none placeholder:text-muted"
            />
            <Command.List className="max-h-80 overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-center text-sm text-muted">Nothing matches that.</Command.Empty>
              <Command.Group heading="Actions" className="text-xs text-muted [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5">
                {actions.map((item) => (
                  <Command.Item key={item.id} value={item.label} keywords={item.keywords} onSelect={() => choose(item)} className={ITEM_CLASS}>
                    <item.Icon className="size-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Pages" className="text-xs text-muted [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5">
                {pages.map((item) => (
                  <Command.Item key={item.id} value={item.label} keywords={item.keywords} onSelect={() => choose(item)} className={ITEM_CLASS}>
                    <item.Icon className="size-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
