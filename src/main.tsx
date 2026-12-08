import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { LoginPage } from './features/auth/LoginPage';
import './styles/index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

async function enableMocking() {
  // Set VITE_USE_MOCKS=false to talk to a real API (see src/api/client.ts).
  if (import.meta.env.VITE_USE_MOCKS === 'false') return;
  const { worker } = await import('./mocks/browser');
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
}

/** Asks the server whether it needs a password. No server (mock-only dev) or no password means "go ahead". */
async function needsSignIn(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/me', { cache: 'no-store' });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return false;
    const me = (await res.json()) as { authRequired?: boolean; authenticated?: boolean };
    return me.authRequired === true && me.authenticated !== true;
  } catch {
    return false;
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

needsSignIn().then(async (locked) => {
  if (locked) {
    root.render(<LoginPage onSignedIn={() => window.location.reload()} />);
    return;
  }
  await enableMocking();
  showApp();
});
