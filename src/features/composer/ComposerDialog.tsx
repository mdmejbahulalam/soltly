import * as Dialog from '@radix-ui/react-dialog';
import { useUI } from '@/store/ui';
import { Composer } from './Composer';

/**
 * Full-screen sheet on phones, two-pane dialog on desktop. Radix unmounts the
 * content when closed, so every open starts from a fresh composer (an
 * autosaved draft is restored by <Composer />).
 */
export function ComposerDialog() {
  const open = useUI((s) => s.composerOpen);
  const close = useUI((s) => s.closeComposer);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed inset-0 z-50 flex flex-col bg-surface md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(92dvh,860px)] md:w-[min(1120px,calc(100vw-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-card md:border md:border-line md:shadow-float">
          <Composer onClose={close} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
