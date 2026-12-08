import { createBrowserRouter, Navigate } from 'react-router-dom';
import ApprovalsPage from '@/features/approvals/ApprovalsPage';
import CalendarPage from '@/features/calendar/CalendarPage';
import DraftsPage from '@/features/drafts/DraftsPage';
import MediaPage from '@/features/media/MediaPage';
import OnboardingPage from '@/features/onboarding/OnboardingPage';
import QueuePage from '@/features/queue/QueuePage';
import SettingsPage from '@/features/settings/SettingsPage';
import { Shell } from './Shell';

export const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: '/', element: <Navigate to="/calendar" replace /> },
      { path: '/calendar', element: <CalendarPage /> },
      { path: '/queue', element: <QueuePage /> },
      { path: '/drafts', element: <DraftsPage /> },
      { path: '/approvals', element: <ApprovalsPage /> },
      { path: '/media', element: <MediaPage /> },
      // Loaded on demand: the charting library is the heaviest thing in the app.
      {
        path: '/analytics',
        lazy: async () => ({ Component: (await import('@/features/analytics/AnalyticsPage')).default }),
      },
      { path: '/settings', element: <Navigate to="/settings/channels" replace /> },
      { path: '/settings/:tab', element: <SettingsPage /> },
      { path: '/onboarding', element: <OnboardingPage /> },
      // Already signed in: the account pages have nothing to show, and unknown addresses go home.
      { path: '*', element: <Navigate to="/calendar" replace /> },
    ],
  },
]);
