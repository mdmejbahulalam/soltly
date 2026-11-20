import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { handlers } from '@/mocks/handlers';
import { useSession } from '@/store/session';
import SettingsPage from '@/features/settings/SettingsPage';
import { Route, Routes } from 'react-router-dom';
import InboxPage from './InboxPage';

// The app calls relative URLs; Node's fetch needs an origin, so add one in tests.
const realFetch = globalThis.fetch;
const server = setupServer(...handlers);

beforeAll(() => {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    realFetch(typeof input === 'string' && input.startsWith('/') ? `http://localhost${input}` : input, init),
  );
  server.listen();
});
afterEach(() => {
  cleanup();
  useSession.getState().setUser({ id: 'u_ava', role: 'owner' });
});
afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
});

function renderAt(path: string, element: React.ReactNode, route = path.split('?')[0] as string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Inbox (against the mock API)', () => {
  it('opens a thread, replies and resolves it', async () => {
    renderAt('/inbox', <InboxPage />);

    const message = await screen.findByRole('button', { name: /Maya Lin/ }, { timeout: 5000 });
    fireEvent.click(message);

    const box = await screen.findByLabelText('Reply to Maya Lin');
    fireEvent.change(box, { target: { value: 'It is in the post link.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    expect(await screen.findByText('It is in the post link.', undefined, { timeout: 3000 })).toBeInTheDocument();

    const resolve = screen.getByRole('button', { name: 'Resolve' });
    await waitFor(() => expect(resolve).toBeEnabled());
    fireEvent.click(resolve);
    // Resolved items leave the Open list.
    await waitFor(() => expect(screen.queryByRole('button', { name: /Maya Lin/ })).not.toBeInTheDocument(), { timeout: 3000 });
    expect(await screen.findByRole('button', { name: /Resolved 1/ }, { timeout: 3000 })).toBeInTheDocument();
  });

  // Maya Lin was resolved above and the mock database lives for the whole file, so use another message.
  it('gives viewers no reply box', async () => {
    useSession.getState().setUser({ id: 'u_dee', role: 'viewer' });
    renderAt('/inbox', <InboxPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Tom Hale/ }, { timeout: 5000 }));
    expect(await screen.findByText(/View-only access/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Reply to Tom Hale')).not.toBeInTheDocument();
  });
});

describe('Settings → Team (against the mock API)', () => {
  it('rejects a bad email, then accepts a good one', async () => {
    renderAt('/settings/team', <SettingsPage />, '/settings/:tab');
    const email = await screen.findByLabelText('Email address', undefined, { timeout: 5000 });

    fireEvent.change(email, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('valid email');

    fireEvent.change(email, { target: { value: 'fresh@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    const list = await screen.findByText('fresh@example.com', undefined, { timeout: 3000 });
    expect(within(list.closest('li') as HTMLElement).getByText(/pending/)).toBeInTheDocument();
  });

  it('shows the plan limit instead of the invite form once seats run out', async () => {
    renderAt('/settings/team', <SettingsPage />, '/settings/:tab');
    // The previous test took the last Pro seat (the mock database lives for the whole file).
    expect(await screen.findByText(/Every seat on your plan is in use/, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
  });
});
