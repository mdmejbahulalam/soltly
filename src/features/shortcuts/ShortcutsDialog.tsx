import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useUI } from '@/store/ui';

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['C'], label: 'Create a post' },
  { keys: ['Ctrl/⌘', 'K'], label: 'Open the command palette' },
  { keys: ['/'], label: 'Focus search' },
  { keys: ['?'], label: 'Show this list' },
  { keys: ['T'], label: 'Calendar: jump to today' },
  { keys: ['←', '→'], label: 'Calendar: previous or next month, week or day' },
  { keys: ['M', 'W', 'D', 'L'], label: 'Calendar: month, week, day or list view' },
  { keys: ['Esc'], label: 'Close the open dialog or menu' },
];

export function ShortcutsDialog() {
  const open = useUI((s) => s.shortcutsOpen);
  const setOpen = useUI((s) => s.setShortcutsOpen);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-card border border-line bg-surface p-5 shadow-float"
        >
          <div className="flex items-center">
            <Dialog.Title className="mr-auto text-base font-semibold">Keyboard shortcuts</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label="Close">
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>
          <p className="mt-1 text-sm text-muted">Single-key shortcuts are off while you type in a field.</p>
          <dl className="mt-4 divide-y divide-line text-sm">
            {SHORTCUTS.map((s) => (
              <div key={s.label} className="flex items-center gap-3 py-2">
                <dt className="mr-auto">{s.label}</dt>
                <dd className="flex gap-1">
                  {s.keys.map((k) => (
                    <kbd key={k} className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-xs font-medium">
                      {k}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
