import { STATUS } from '@/lib/status';
import { cn } from '@/lib/cn';
import type { PostStatus } from '@/types/domain';

export function StatusBadge({ status, className }: { status: PostStatus; className?: string }) {
  const { Icon, label, text } = STATUS[status];
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', text, className)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
