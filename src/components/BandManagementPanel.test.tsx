import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Band } from '../types';
import BandManagementPanel from './BandManagementPanel';

const h = vi.hoisted(() => ({ confirm: vi.fn(), remove: vi.fn(async () => null), userId: 'anna' }));
vi.mock('../utils/toastDialogs', () => ({ showConfirmToast: h.confirm }));
vi.mock('../utils/anchoredToast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: h.userId, email: 'x' } }) }));
vi.mock('../context/BandsContext', () => ({ useBands: () => ({ removeMember: h.remove }) }));

const band = {
  id: 'b1', name: 'Crew', ownerId: 'anna', memberIds: ['anna', 'bob'], memberRoles: {}, memberEmails: {},
  memberUsernames: { anna: 'anna', bob: 'bob' }, memberFullNames: {}, memberAvatars: {},
} as unknown as Band;

beforeEach(() => { h.userId = 'anna'; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });

describe('BandManagementPanel', () => {
  it('asks before removing a bandmate', async () => {
    render(<BandManagementPanel band={band} canEditBand isOwner />);
    h.confirm.mockResolvedValueOnce(false);
    await press('Remove');
    expect(h.confirm.mock.calls[0][0]).toBe('Remove bob from Crew? They need a new invite link to come back.');
    expect(h.remove).not.toHaveBeenCalled();
    h.confirm.mockResolvedValueOnce(true);
    await press('Remove');
    expect(h.remove).toHaveBeenCalledWith('b1', 'bob');
  });

  it('asks before leaving the band', async () => {
    h.userId = 'bob';
    const leave = vi.fn(async () => null);
    render(<BandManagementPanel band={band} canEditBand={false} isOwner={false} showLeaveCurrentUser onLeaveCurrentUser={leave} />);
    h.confirm.mockResolvedValueOnce(false);
    await press('Leave band');
    expect(leave).not.toHaveBeenCalled();
    h.confirm.mockResolvedValueOnce(true);
    await press('Leave band');
    expect(leave).toHaveBeenCalled();
  });
});
