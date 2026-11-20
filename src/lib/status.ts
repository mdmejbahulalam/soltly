import {
  BadgeCheck,
  CalendarClock,
  CircleCheck,
  CircleDashed,
  Hourglass,
  Send,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { PostStatus } from '@/types/domain';

export interface StatusMeta {
  label: string;
  Icon: LucideIcon;
  /** Full class names are spelled out so Tailwind can see them. */
  text: string;
  border: string;
}

/** Status is always shown as colour + icon + label, never colour alone. */
export const STATUS: Record<PostStatus, StatusMeta> = {
  draft: { label: 'Draft', Icon: CircleDashed, text: 'text-st-draft', border: 'border-l-st-draft' },
  needs_approval: {
    label: 'Needs approval',
    Icon: Hourglass,
    text: 'text-st-approval',
    border: 'border-l-st-approval',
  },
  approved: { label: 'Approved', Icon: BadgeCheck, text: 'text-st-scheduled', border: 'border-l-st-scheduled' },
  scheduled: {
    label: 'Scheduled',
    Icon: CalendarClock,
    text: 'text-st-scheduled',
    border: 'border-l-st-scheduled',
  },
  publishing: { label: 'Publishing', Icon: Send, text: 'text-st-scheduled', border: 'border-l-st-scheduled' },
  published: {
    label: 'Published',
    Icon: CircleCheck,
    text: 'text-st-published',
    border: 'border-l-st-published',
  },
  failed: { label: 'Failed', Icon: TriangleAlert, text: 'text-st-failed', border: 'border-l-st-failed' },
};
