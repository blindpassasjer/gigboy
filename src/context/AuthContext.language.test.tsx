import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import i18n from '../i18n';
import type { User } from './AuthContext';

const baseUser: User = {
  id: 'u1',
  email: 'u@example.com',
  username: 'u',
  avatar: null,
  fullName: 'U',
  role: 'member',
  storageQuotaBytes: 1,
};

const mocks = vi.hoisted(() => ({
  currentUser: null as unknown,
  updateLanguage: vi.fn(),
}));

vi.mock('../lib/dataClient', () => ({
  dataClient: {
    auth: {
      onAuthStateChanged: (callback: (user: unknown) => void) => {
        callback(mocks.currentUser);
        return () => {};
      },
      updateLanguage: mocks.updateLanguage,
      getAuthMethods: () => Promise.resolve({ passwords: true, magicLinks: false, passkeys: false }),
    },
  },
}));

const { AuthProvider, useAuth } = await import('./AuthContext');

let auth: ReturnType<typeof useAuth> | null = null;
function Probe() {
  auth = useAuth();
  return null;
}

describe('account language', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
    mocks.updateLanguage.mockReset();
    auth = null;
  });

  it('applies the language saved on the account when the user loads', async () => {
    mocks.currentUser = { ...baseUser, language: 'nb' };
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(i18n.resolvedLanguage).toBe('nb'));
  });

  it('leaves the browser language alone when the account has none', async () => {
    mocks.currentUser = { ...baseUser, language: null };
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(auth?.user).not.toBeNull());
    expect(i18n.resolvedLanguage).toBe('en');
  });

  it('switches and saves the language when the user picks one', async () => {
    mocks.currentUser = { ...baseUser, language: null };
    mocks.updateLanguage.mockResolvedValue({ user: { ...baseUser, language: 'es' }, error: null });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(auth?.user).not.toBeNull());

    let error: string | null = 'unset';
    await act(async () => { error = await auth!.updateLanguage('es'); });

    expect(error).toBeNull();
    expect(mocks.updateLanguage).toHaveBeenCalledWith('es');
    expect(i18n.resolvedLanguage).toBe('es');
    expect(auth!.user?.language).toBe('es');
  });

  it('only switches locally when signed out', async () => {
    mocks.currentUser = null;
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(auth).not.toBeNull());
    await act(async () => { await auth!.updateLanguage('it'); });
    expect(mocks.updateLanguage).not.toHaveBeenCalled();
    expect(i18n.resolvedLanguage).toBe('it');
  });
});
