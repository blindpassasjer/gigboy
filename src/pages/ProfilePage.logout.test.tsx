import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import ProfilePage from './ProfilePage';

const { logout, toast } = vi.hoisted(() => ({
  logout: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

vi.mock('../utils/anchoredToast', () => ({ default: toast }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', email: 'me@example.com', username: 'me', fullName: 'Me', avatar: null, role: 'member', storageQuotaBytes: 1 }, logout }),
}));
vi.mock('../context/BandsContext', () => ({ useBands: () => ({ bands: [] }) }));

it('says so when logging out did not work, and lets you try again', async () => {
  logout.mockRejectedValue(new TypeError('Failed to fetch'));
  render(<MemoryRouter><ProfilePage /></MemoryRouter>);
  const button = screen.getByRole('button', { name: 'Log out' });
  fireEvent.click(button);
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Could not log out. Check your connection and try again.'));
  expect(button).toBeEnabled();
});
