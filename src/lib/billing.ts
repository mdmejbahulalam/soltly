import type { Billing, PlanId } from '@/types/domain';

export interface Plan {
  id: PlanId;
  label: string;
  /** Whole cents per month. */
  price: number;
  /** `null` = no limit. */
  limits: { channels: number | null; seats: number | null; posts: number | null };
  blurb: string;
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    label: 'Free',
    price: 0,
    limits: { channels: 3, seats: 1, posts: 30 },
    blurb: 'For trying it out on your own.',
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    price: 2900,
    limits: { channels: 10, seats: 6, posts: 500 },
    blurb: 'For a small team publishing every week.',
  },
  business: {
    id: 'business',
    label: 'Business',
    price: 9900,
    limits: { channels: 30, seats: 25, posts: null },
    blurb: 'For agencies and bigger teams.',
  },
};

export const PLAN_ORDER: readonly PlanId[] = ['free', 'pro', 'business'];

export type Meter = 'channels' | 'seats' | 'posts';

export const formatMoney = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** Whether one more of something fits. */
export function hasRoom(used: number, limit: number | null): boolean {
  return limit === null || used < limit;
}

export interface MeterState {
  ratio: number;
  state: 'ok' | 'near' | 'full' | 'unlimited';
}

/** `near` from 80%, so a limit is a warning before it is a wall. */
export function meterState(used: number, limit: number | null): MeterState {
  if (limit === null) return { ratio: 0, state: 'unlimited' };
  const ratio = limit === 0 ? 1 : Math.min(1, used / limit);
  return { ratio, state: used >= limit ? 'full' : ratio >= 0.8 ? 'near' : 'ok' };
}

/** What stops a move to `next`: the things already in use that it couldn't hold. Empty means it's fine. */
export function downgradeBlockers(usage: Billing['usage'], next: PlanId): string[] {
  const { limits } = PLANS[next];
  const blockers: string[] = [];
  if (limits.channels !== null && usage.channels > limits.channels) {
    blockers.push(`${usage.channels} channels connected, ${PLANS[next].label} allows ${limits.channels}`);
  }
  if (limits.seats !== null && usage.seats > limits.seats) {
    blockers.push(`${usage.seats} team seats in use, ${PLANS[next].label} allows ${limits.seats}`);
  }
  return blockers;
}
