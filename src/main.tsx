import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { AuthPages } from './features/auth/AuthPages';
import { fetchMe } from './lib/account';
import { useSession } from './store/session';
import './styles/index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

async function enableMocking() {
  // Set VITE_USE_MOCKS=false to talk to a real API (see src/api/client.ts).
  if (import.meta.env.VITE_USE_MOCKS === 'false') return;
  try {
    const { worker } = await import('./mocks/browser');
    await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
  } catch (error) {
    // A browser that can't run the mock service worker still gets the app (and the real server's data).
    console.warn('Sample data is unavailable:', error);
  }
}

const root = createRoot(document.getElementById('root')!);

function showApp() {
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}

// Ask the server who is signed in. No server (mock-only dev) or no accounts turned on means "go ahead".
fetchMe().then(async (me) => {
  if (me?.authRequired && !me.authenticated) {
    root.render(<AuthPages hasUsers={me.hasUsers !== false} />);
    return;
  }
  if (me?.user) useSession.getState().setAccount(me.user);
  await enableMocking();
  showApp();
});
