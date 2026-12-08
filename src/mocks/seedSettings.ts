import type { BrandKit, Billing, Invite, NotificationPrefs } from '@/types/domain';

export function makeInvites(now = new Date()): Invite[] {
  return [
    {
      id: 'inv_1',
      email: 'priya@agency.example',
      role: 'editor',
      invitedAt: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
      invitedBy: 'u_ava',
    },
  ];
}

export function makeNotificationPrefs(): NotificationPrefs {
  return {
    rules: {
      post_published: { inApp: true, email: false },
      post_failed: { inApp: true, email: true },
      approval_requested: { inApp: true, email: true },
      changes_requested: { inApp: true, email: false },
      mention: { inApp: true, email: false },
    },
    digest: 'weekly',
  };
}

export function makeBrandKit(): BrandKit {
  return { colors: ['#5B5BD6', '#111827', '#F59E0B'], hashtags: ['#Slotly', '#SocialMediaTips', '#ContentCalendar'] };
}

export function makeBilling(now = new Date()): Omit<Billing, 'usage'> {
  const month = (back: number) => new Date(now.getFullYear(), now.getMonth() - back, 1).toISOString();
  return {
    plan: 'pro',
    invoices: [
      { id: 'in_3', date: month(0), amount: 2900, status: 'open' },
      { id: 'in_2', date: month(1), amount: 2900, status: 'paid' },
      { id: 'in_1', date: month(2), amount: 2900, status: 'paid' },
    ],
    paymentMethod: { brand: 'Visa', last4: '4242', expires: '08/28' },
  };
}
