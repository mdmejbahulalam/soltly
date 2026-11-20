import { CircleCheck, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { ValidationIssue } from '@/lib/validation';

export interface PanelIssue {
  key: string;
  issue: ValidationIssue;
  /** A one-click fix, when one exists. */
  fix?: { label: string; apply: () => void };
}

export function ValidationPanel({ items }: { items: PanelIssue[] }) {
  return (
    <div aria-live="polite" className="space-y-1.5">
      {items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-ctl bg-accent-soft px-3 py-2 text-sm text-accent">
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
          Ready to schedule.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {items.map(({ key, issue, fix }) => (
            <li
              key={key}
              className={cn(
                'flex items-center gap-2 rounded-ctl border px-3 py-2 text-sm',
                issue.severity === 'error'
                  ? 'border-st-failed/40 bg-st-failed/10'
                  : 'border-st-approval/40 bg-st-approval/10',
              )}
            >
              <TriangleAlert
                className={cn(
                  'size-4 shrink-0',
                  issue.severity === 'error' ? 'text-st-failed' : 'text-st-approval',
                )}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="sr-only">{issue.severity === 'error' ? 'Error: ' : 'Warning: '}</span>
                {issue.message}
              </span>
              {fix && (
                <Button variant="secondary" size="sm" onClick={fix.apply}>
                  {fix.label}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
