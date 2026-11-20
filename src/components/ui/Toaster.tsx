import * as ToastPrimitive from '@radix-ui/react-toast';
import { X } from 'lucide-react';
import { useToasts } from '@/store/toasts';
import { Button } from './Button';

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);

  return (
    <ToastPrimitive.Provider swipeDirection="right" duration={5000} label="Notifications">
      {toasts.map((t) => (
        <ToastPrimitive.Root
          key={t.id}
          open
          onOpenChange={(open) => !open && dismiss(t.id)}
          className="flex items-start gap-3 rounded-card border border-line bg-surface p-3 pl-4 shadow-float"
        >
          <div className="min-w-0 flex-1">
            <ToastPrimitive.Title className="text-sm font-semibold">{t.title}</ToastPrimitive.Title>
            {t.description && (
              <ToastPrimitive.Description className="mt-0.5 text-sm text-muted">
                {t.description}
              </ToastPrimitive.Description>
            )}
          </div>
          {t.action && (
            <ToastPrimitive.Action altText={t.action.label} asChild>
              <Button variant="secondary" size="sm" onClick={t.action.onClick}>
                {t.action.label}
              </Button>
            </ToastPrimitive.Action>
          )}
          <ToastPrimitive.Close asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Dismiss">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      <ToastPrimitive.Viewport className="fixed right-4 bottom-20 z-[80] flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2 outline-none md:bottom-4" />
    </ToastPrimitive.Provider>
  );
}
