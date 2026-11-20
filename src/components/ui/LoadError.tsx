import { TriangleAlert } from 'lucide-react';
import { Button } from './Button';
import { EmptyState } from './EmptyState';

/** The shared "that didn't load" state: says what failed and offers a retry. */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <EmptyState
      Icon={TriangleAlert}
      title={`Couldn't load ${what}`}
      description="Something went wrong. Check your connection and try again."
      action={<Button onClick={onRetry}>Retry</Button>}
    />
  );
}
