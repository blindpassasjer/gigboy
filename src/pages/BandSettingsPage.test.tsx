import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BandSettingsPage from './BandSettingsPage';

const h = vi.hoisted(() => ({
  rename: vi.fn(async () => null), describe: vi.fn(async () => null),
  bands: [{ id: 'b1', name: 'Old name', description: '', ownerId: 'anna', memberIds: ['anna'], memberRoles: {} }],
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'anna' } }) }));
vi.mock('../context/BandsContext', () => ({
  useBands: () => ({ bands: h.bands, loading: false, renameBand: h.rename, updateBandDescription: h.describe }),
}));
vi.mock('../components/BandManagementPanel', () => ({ default: () => null }));
vi.mock('../lib/bandLogos', () => ({ listBandLogos: async () => [] }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const open = () => render(
  <MemoryRouter initialEntries={['/bands/b1/settings']}>
    <Routes><Route path="/bands/:id/settings" element={<BandSettingsPage />} /></Routes>
  </MemoryRouter>,
);

describe('BandSettingsPage', () => {
  it('saves what was typed just before leaving', () => {
    const { unmount } = open();
    fireEvent.change(screen.getByDisplayValue('Old name'), { target: { value: 'New name' } });
    expect(h.rename).not.toHaveBeenCalled();
    unmount();
    expect(h.rename).toHaveBeenCalledWith('b1', 'New name');
  });

  it('saves nothing when a change was typed back', () => {
    const { unmount } = open();
    fireEvent.change(screen.getByDisplayValue('Old name'), { target: { value: 'New name' } });
    fireEvent.change(screen.getByDisplayValue('New name'), { target: { value: 'Old name' } });
    unmount();
    expect(h.rename).not.toHaveBeenCalled();
  });
});
