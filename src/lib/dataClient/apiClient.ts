import i18n from '../../i18n';
import { translateServerError } from '../../i18n/serverErrors';
import type { Band, Gig, GigAvailability, InputList, PressKit, Setlist, Song, SongList, Tour } from '../../types';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { User } from '../../context/AuthContext';
import type { SongAttachment } from '../songAttachments';
import type { TrashListItem } from '../../components/TrashView';
import type {
  AcceptInviteInput,
  AdminInvitesClient,
  AdminUserListing,
  AdminUsersClient,
  AdminBandListing,
  AdminBandsClient,
  AuthClient,
  AuthMethods,
  Passkey,
  BandAttachmentsClient,
  BandInvite,
  BandInviteContext,
  BandScopedCrudClient,
  BandsClient,
  BandTrashClient,
  CalendarFeed,
  CalendarFeedClient,
  GigAvailabilityClient,
  DataClient,
  InviteContext,
  PressKitImage,
  PressKitImagesClient,
  PressKitShare,
  PressKitSharesClient,
  PublicPressKit,
  PublicPressKitsClient,
  PublicRider,
  PublicRidersClient,
  UserInvite,
} from './types';

/**
 * Self-host `DataClient` implementation: talks to the Express/Postgres server under
 * `server/` via the REST contract at `/api/*`. Auth is a session cookie (name `session`),
 * not a bearer token, so every request goes out with `credentials: 'include'`.
 */
const API_BASE = '/api';

/** Some endpoints answer 200 with an `error` field for form validation; show it in the user's language. */
function translateErrorField(data: unknown): unknown {
  if (data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string') {
    const record = data as { error: string };
    return { ...record, error: translateServerError(record.error) };
  }
  return data;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = i18n.t('serverErrors.requestFailed', { status: response.status });
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) message = translateServerError(body.error);
    } catch {
      // Response wasn't JSON; fall back to the generic message.
    }
    throw new Error(message);
  }

  return translateErrorField(await response.json()) as T;
}

function createBandScopedCrudClient<T extends { id: string }>(
  resource: string,
  singularKey: string,
  pluralKey: string
): BandScopedCrudClient<T> {
  return {
    async list(bandId) {
      const data = await apiFetch<Record<string, T[]>>(`/bands/${bandId}/${resource}`);
      return data[pluralKey] ?? [];
    },
    async create(bandId, item) {
      const data = await apiFetch<Record<string, T>>(`/bands/${bandId}/${resource}`, {
        method: 'POST',
        body: JSON.stringify(item),
      });
      return data[singularKey];
    },
    async update(bandId, item) {
      const data = await apiFetch<Record<string, T>>(`/bands/${bandId}/${resource}/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify(item),
      });
      return data[singularKey];
    },
    async remove(bandId, id) {
      await apiFetch<Record<string, never>>(`/bands/${bandId}/${resource}/${id}`, { method: 'DELETE' });
    },
  };
}

const bandsClient: BandsClient = {
  async list() {
    const data = await apiFetch<{ bands: Band[] }>('/bands');
    return data.bands ?? [];
  },
  async create(input) {
    const data = await apiFetch<{ band: Band }>('/bands', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.band;
  },
  async update(id, input) {
    const data = await apiFetch<{ band: Band }>(`/bands/${id}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return data.band;
  },
  async remove(id) {
    await apiFetch<Record<string, never>>(`/bands/${id}`, { method: 'DELETE' });
  },
  async createInviteLink(bandId, options = {}) {
    return apiFetch<BandInvite>(`/bands/${bandId}/invite-link`, {
      method: 'POST',
      body: JSON.stringify(options),
    });
  },
  async acceptInvite(inviteId) {
    const data = await apiFetch<{ band: Band }>(`/bands/invites/${inviteId}/accept`, { method: 'POST' });
    return data.band;
  },
  async getInvite(inviteId) {
    try {
      const invite = await apiFetch<BandInviteContext>(`/band-invites/${encodeURIComponent(inviteId)}`);
      return { invite, error: null };
    } catch (err) {
      return { invite: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.lookUpInvite') };
    }
  },
  async signUpWithInvite(inviteId, input: AcceptInviteInput) {
    try {
      return await apiFetch<{ user: User | null; bandId: string | null; error: string | null }>(
        `/band-invites/${encodeURIComponent(inviteId)}/signup`,
        { method: 'POST', body: JSON.stringify(input) },
      );
    } catch (err) {
      return { user: null, bandId: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.createAccount') };
    }
  },
  async removeMember(bandId, userId) {
    await apiFetch<Record<string, never>>(`/bands/${bandId}/members/${userId}`, { method: 'DELETE' });
  },
};

const publicRidersClient: PublicRidersClient = {
  async get(bandId, riderId) {
    const response = await fetch(`${API_BASE}/public/bands/${bandId}/riders/${riderId}`);
    if (response.status === 404) return null;

    if (!response.ok) {
      let message = i18n.t('serverErrors.requestFailed', { status: response.status });
      try {
        const body = (await response.json()) as { error?: string };
        if (body?.error) message = translateServerError(body.error);
      } catch {
        // Response wasn't JSON; fall back to the generic message.
      }
      throw new Error(message);
    }

    return response.json() as Promise<PublicRider>;
  },
};

const publicPressKitsClient: PublicPressKitsClient = {
  async get(token) {
    const response = await fetch(`${API_BASE}/public/press-kits/${token}`);
    if (response.status === 404) return null;

    if (!response.ok) {
      let message = i18n.t('serverErrors.requestFailed', { status: response.status });
      try {
        const body = (await response.json()) as { error?: string };
        if (body?.error) message = translateServerError(body.error);
      } catch {
        // Response wasn't JSON; fall back to the generic message.
      }
      throw new Error(message);
    }

    return response.json() as Promise<PublicPressKit>;
  },
};

/** The server returns a path; prefix the origin the app is served from so the link works on any domain. */
function toCalendarFeed(feed: { token: string; feedPath: string }): CalendarFeed {
  return { token: feed.token, feedUrl: `${window.location.origin}${feed.feedPath}` };
}

type ApiCalendarFeed = { token: string; feedPath: string };

const gigAvailabilityClient: GigAvailabilityClient = {
  async list(bandId) {
    const data = await apiFetch<{ availability: GigAvailability[] }>(`/bands/${bandId}/gig-availability`);
    return data.availability;
  },
  async set(bandId, gigId, status) {
    const path = `/bands/${bandId}/gig-availability/${encodeURIComponent(gigId)}`;
    if (status === null) {
      await apiFetch<Record<string, never>>(path, { method: 'DELETE' });
      return null;
    }
    const data = await apiFetch<{ availability: GigAvailability }>(path, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    return data.availability;
  },
};

const calendarFeedClient: CalendarFeedClient = {
  async get(bandId) {
    const data = await apiFetch<{ feed: ApiCalendarFeed | null }>(`/bands/${bandId}/calendar-feed`);
    return data.feed ? toCalendarFeed(data.feed) : null;
  },
  async create(bandId) {
    const data = await apiFetch<{ feed: ApiCalendarFeed }>(`/bands/${bandId}/calendar-feed`, { method: 'POST' });
    return toCalendarFeed(data.feed);
  },
  async regenerate(bandId) {
    const data = await apiFetch<{ feed: ApiCalendarFeed }>(`/bands/${bandId}/calendar-feed/regenerate`, {
      method: 'POST',
    });
    return toCalendarFeed(data.feed);
  },
  async disable(bandId) {
    await apiFetch<Record<string, never>>(`/bands/${bandId}/calendar-feed/disable`, { method: 'POST' });
  },
};

const bandPressKitSharesClient: PressKitSharesClient = {
  async get(bandId, kitId) {
    const data = await apiFetch<{ share: PressKitShare | null }>(`/bands/${bandId}/press-kits/${kitId}/share`);
    return data.share ?? null;
  },
  async create(bandId, kitId) {
    const data = await apiFetch<{ share: PressKitShare }>(`/bands/${bandId}/press-kits/${kitId}/share`, {
      method: 'POST',
    });
    return data.share;
  },
  async disable(bandId, kitId) {
    await apiFetch<Record<string, never>>(`/bands/${bandId}/press-kits/${kitId}/share/disable`, { method: 'POST' });
  },
};

/**
 * Like `apiFetch`, but for `multipart/form-data` uploads: takes a `FormData` body and
 * deliberately omits a `Content-Type` header so the browser sets the multipart boundary.
 */
async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  if (!response.ok) {
    let message = i18n.t('serverErrors.requestFailed', { status: response.status });
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) message = translateServerError(body.error);
    } catch {
      // Response wasn't JSON; fall back to the generic message.
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

function createBandAttachmentsClient(base: (bandId: string, songId: string) => string): BandAttachmentsClient {
  return {
    async list(bandId, songId) {
      const data = await apiFetch<{ attachments: SongAttachment[] }>(base(bandId, songId));
      return data.attachments ?? [];
    },
    async upload(bandId, songId, file) {
      const formData = new FormData();
      formData.append('file', file);
      const data = await apiUpload<{ attachment: SongAttachment }>(base(bandId, songId), formData);
      return data.attachment;
    },
    async rename(bandId, songId, attachmentId, name) {
      await apiFetch<{ attachment: SongAttachment }>(`${base(bandId, songId)}/${attachmentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      });
    },
    async remove(bandId, songId, attachmentId) {
      await apiFetch<Record<string, never>>(`${base(bandId, songId)}/${attachmentId}`, { method: 'DELETE' });
    },
  };
}

const bandAttachmentsClient = createBandAttachmentsClient(
  (bandId, songId) => `/bands/${bandId}/songs/${songId}/attachments`
);

const bandPressKitImagesClient: PressKitImagesClient = {
  async list(bandId) {
    const data = await apiFetch<{ images: PressKitImage[] }>(`/bands/${bandId}/press-kit-images`);
    return data.images ?? [];
  },
  async upload(bandId, file, thumbnail) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('thumb', thumbnail, `thumbnail.${thumbnail.type === 'image/png' ? 'png' : thumbnail.type === 'image/jpeg' ? 'jpg' : 'webp'}`);
    const data = await apiUpload<{ image: PressKitImage }>(`/bands/${bandId}/press-kit-images`, formData);
    return data.image;
  },
  async remove(bandId, imageId) {
    await apiFetch<Record<string, never>>(`/bands/${bandId}/press-kit-images/${imageId}`, { method: 'DELETE' });
  },
};

/** Turns a thrown `apiFetch` error into the `Promise<string | null>` shape `TrashView.tsx` expects. */
async function runTrashMutation(action: () => Promise<unknown>, fallbackMessage: string): Promise<string | null> {
  try {
    await action();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : fallbackMessage;
  }
}

const bandTrashClient: BandTrashClient = {
  async list(bandId) {
    const data = await apiFetch<{ items: TrashListItem[] }>(`/bands/${bandId}/trash`);
    return data.items ?? [];
  },
  restore(bandId, trashId) {
    return runTrashMutation(
      () => apiFetch(`/bands/${bandId}/trash/${trashId}/restore`, { method: 'POST' }),
      i18n.t('dataErrors.restoreItem')
    );
  },
  remove(bandId, trashId) {
    return runTrashMutation(
      () => apiFetch(`/bands/${bandId}/trash/${trashId}`, { method: 'DELETE' }),
      i18n.t('dataErrors.deleteItemForever')
    );
  },
  empty(bandId) {
    return runTrashMutation(
      () => apiFetch(`/bands/${bandId}/trash`, { method: 'DELETE' }),
      i18n.t('dataErrors.emptyTrash')
    );
  },
};

/** True when a WebAuthn call ended because the user dismissed it or another ceremony replaced it. */
function isCancelledCeremony(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'NotAllowedError' || err.name === 'AbortError';
}

const authClient: AuthClient = {
  async getCurrentUser() {
    try {
      const data = await apiFetch<{ user: User | null }>('/auth/me');
      return data.user;
    } catch {
      return null;
    }
  },
  onAuthStateChanged(callback) {
    let cancelled = false;
    void authClient.getCurrentUser().then((user) => {
      if (!cancelled) callback(user);
    });
    return () => {
      cancelled = true;
    };
  },
  async login(email, password) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.login') };
    }
  },
  async getAuthMethods() {
    try {
      return await apiFetch<AuthMethods>('/auth/config');
    } catch {
      // An older server without the endpoint only knows passwords.
      return { passwords: true, magicLinks: false, passkeys: false };
    }
  },
  async requestSignInEmail(email) {
    try {
      return await apiFetch<{ error: string | null }>('/auth/magic-link', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : i18n.t('dataErrors.sendSignInEmail') };
    }
  },
  async verifySignInLink(token) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/magic-link/verify-link', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('login.failed') };
    }
  },
  async verifySignInCode(email, code) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/magic-link/verify-code', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('login.failed') };
    }
  },
  async signInWithPasskey(options) {
    const autofill = Boolean(options?.autofill);
    try {
      const { options: optionsJSON } = await apiFetch<{ options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>(
        '/auth/passkeys/login/options',
        { method: 'POST' },
      );
      const response = await startAuthentication({ optionsJSON, useBrowserAutofill: autofill });
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/passkeys/login/verify', {
        method: 'POST',
        body: JSON.stringify({ response }),
      });
    } catch (err) {
      if (isCancelledCeremony(err)) return { user: null, error: null };
      // Autofill runs in the background; a failure to start it shouldn't shout at the user.
      if (autofill) return { user: null, error: null };
      return { user: null, error: err instanceof Error ? err.message : i18n.t('passkeys.signInFailed') };
    }
  },
  async listPasskeys() {
    const data = await apiFetch<{ passkeys: Passkey[] }>('/auth/passkeys');
    return data.passkeys;
  },
  async addPasskey() {
    try {
      const { options: optionsJSON } = await apiFetch<{ options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>(
        '/auth/passkeys/register/options',
        { method: 'POST' },
      );
      const response = await startRegistration({ optionsJSON });
      return await apiFetch<{ passkey: Passkey | null; error: string | null }>('/auth/passkeys/register/verify', {
        method: 'POST',
        body: JSON.stringify({ response }),
      });
    } catch (err) {
      if (err instanceof Error && 'code' in err && err.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
        return { passkey: null, error: i18n.t('passkeys.alreadyOnDevice') };
      }
      if (isCancelledCeremony(err)) return { passkey: null, error: null };
      return { passkey: null, error: err instanceof Error ? err.message : i18n.t('passkeys.setupFailed') };
    }
  },
  async renamePasskey(id, name) {
    await apiFetch(`/auth/passkeys/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ name }) });
  },
  async deletePasskey(id) {
    await apiFetch(`/auth/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async getInvite(token) {
    try {
      const invite = await apiFetch<InviteContext>(`/invites/${token}`);
      return { invite, error: null };
    } catch (err) {
      return { invite: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.lookUpInvite') };
    }
  },
  async acceptInvite(token, input: AcceptInviteInput) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>(`/invites/${token}/accept`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.acceptInvite') };
    }
  },
  async logout() {
    await apiFetch<Record<string, never>>('/auth/logout', { method: 'POST' });
  },
  async updateEmail(email, currentPassword) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ email, currentPassword }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.updateEmail') };
    }
  },
  async updateUsername(username) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ username }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.updateUsername') };
    }
  },
  async updateFullName(fullName) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.updateFullName') };
    }
  },
  async updateLanguage(language) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ language }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.saveLanguage') };
    }
  },
  async updatePreferences(preferences) {
    try {
      return await apiFetch<{ user: User | null; error: string | null }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ preferences }),
      });
    } catch (err) {
      return { user: null, error: err instanceof Error ? err.message : i18n.t('dataErrors.savePreferences') };
    }
  },
  async updatePassword(currentPassword, newPassword) {
    try {
      return await apiFetch<{ error: string | null }>('/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : i18n.t('dataErrors.updatePassword') };
    }
  },
  async deleteAccount(currentPassword) {
    try {
      return await apiFetch<{ error: string | null }>('/auth/me', { method: 'DELETE', body: JSON.stringify({ currentPassword }) });
    } catch (err) {
      return { error: err instanceof Error ? err.message : i18n.t('dataErrors.deleteAccount') };
    }
  },
};

const adminInvitesClient: AdminInvitesClient = {
  async list() {
    const data = await apiFetch<{ invites: UserInvite[] }>('/admin/invites');
    return data.invites;
  },
  async create(input) {
    return apiFetch<{ inviteId: string; inviteUrl: string; expiresAt: string }>('/admin/invites', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  async revoke(id) {
    await apiFetch<Record<string, never>>(`/admin/invites/${id}`, { method: 'DELETE' });
  },
};

const adminBandsClient: AdminBandsClient = {
  async list() {
    const data = await apiFetch<{ bands: AdminBandListing[] }>('/admin/bands');
    return data.bands;
  },
  async setMemberSignup(bandId, memberSignup) {
    await apiFetch(`/admin/bands/${encodeURIComponent(bandId)}/member-signup`, {
      method: 'PATCH',
      body: JSON.stringify({ memberSignup }),
    });
  },
};

const adminUsersClient: AdminUsersClient = {
  async list() {
    const data = await apiFetch<{ users: AdminUserListing[] }>('/admin/users');
    return data.users;
  },
  async setQuota(id, storageQuotaBytes) {
    await apiFetch<{ id: string; storageQuotaBytes: number; hasCustomQuota: boolean }>(`/admin/users/${id}/quota`, {
      method: 'PATCH',
      body: JSON.stringify({ storageQuotaBytes }),
    });
  },
  async setEmail(id, email) {
    await apiFetch<{ id: string; email: string }>(`/admin/users/${id}/email`, {
      method: 'PATCH',
      body: JSON.stringify({ email }),
    });
  },
  async setRole(id, role) {
    await apiFetch<{ id: string; role: 'member' | 'admin' }>(`/admin/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },
  async remove(id) {
    await apiFetch<Record<string, never>>(`/admin/users/${id}`, { method: 'DELETE' });
  },
};

export const apiClient: DataClient = {
  auth: authClient,
  bands: bandsClient,
  bandSongs: createBandScopedCrudClient<Song>('songs', 'song', 'songs'),
  bandSongLists: createBandScopedCrudClient<SongList>('song-lists', 'songList', 'songLists'),
  bandSetlists: createBandScopedCrudClient<Setlist>('setlists', 'setlist', 'setlists'),
  bandRiders: createBandScopedCrudClient<InputList>('riders', 'rider', 'riders'),
  bandTours: createBandScopedCrudClient<Tour>('tours', 'tour', 'tours'),
  bandGigs: createBandScopedCrudClient<Gig>('gigs', 'gig', 'gigs'),
  gigAvailability: gigAvailabilityClient,
  calendarFeed: calendarFeedClient,
  publicRiders: publicRidersClient,
  bandAttachments: bandAttachmentsClient,
  bandTrash: bandTrashClient,
  bandPressKits: createBandScopedCrudClient<PressKit>('press-kits', 'pressKit', 'pressKits'),
  bandPressKitImages: bandPressKitImagesClient,
  bandPressKitShares: bandPressKitSharesClient,
  publicPressKits: publicPressKitsClient,
  adminInvites: adminInvitesClient,
  adminUsers: adminUsersClient,
  adminBands: adminBandsClient,
};
