import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useUI } from '@/store/ui';
import { CommandPalette } from './CommandPalette';
import { ShortcutsDialog } from './ShortcutsDialog';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

afterEach(() => {
  cleanup();
  useUI.setState({ paletteOpen: false, shortcutsOpen: false });
});

describe('CommandPalette', () => {
  it('is hidden until opened', () => {
    render(
      <MemoryRouter>
        <CommandPalette />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('filters as you type and navigates with Enter', async () => {
    useUI.setState({ paletteOpen: true });
    render(
      <MemoryRouter initialEntries={['/calendar']}>
        <CommandPalette />
        <Where />
      </MemoryRouter>,
    );
    const input = await screen.findByPlaceholderText(/type a command/i);
    fireEvent.change(input, { target: { value: 'settings' } });
    expect(screen.getByText('Go to Settings')).toBeInTheDocument();
    expect(screen.queryByText('Go to Queue')).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Enter' });
    await screen.findByText('/settings/channels', undefined, { timeout: 2000 });
    expect(useUI.getState().paletteOpen).toBe(false);
  });

  it('says so when nothing matches', async () => {
    useUI.setState({ paletteOpen: true });
    render(
      <MemoryRouter>
        <CommandPalette />
      </MemoryRouter>,
    );
    fireEvent.change(await screen.findByPlaceholderText(/type a command/i), { target: { value: 'zzzzqq' } });
    expect(await screen.findByText('Nothing matches that.')).toBeInTheDocument();
  });
});

describe('ShortcutsDialog', () => {
  it('lists the shortcuts when open and closes on Escape', async () => {
    useUI.setState({ shortcutsOpen: true });
    render(<ShortcutsDialog />);
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    expect(screen.getByText('Create a post')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(useUI.getState().shortcutsOpen).toBe(false);
  });
});
