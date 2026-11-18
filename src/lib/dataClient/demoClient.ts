import i18n from '../../i18n';
import type { Gig, InputList, PressKit, Setlist, Song, SongList, Tour } from '../../types';
import type {
  AdminInvitesClient,
  AdminUsersClient,
  AdminBandsClient,
  AuthClient,
  BandAttachmentsClient,
  BandScopedCrudClient,
  BandsClient,
  BandTrashClient,
  CalendarFeedClient,
  GigAvailabilityClient,
  DataClient,
  PressKitImagesClient,
  PressKitSharesClient,
  PublicPressKitsClient,
  PublicRidersClient,
} from './types';
import * as store from '../demo/demoStore';
import { delay } from '../demo/demoStore';

/**
 * Client-side-only `DataClient` implementation used by the static demo build
 * (`VITE_DEMO=true`, see `npm run build:demo`). Backs onto `demoStore`, an in-memory store
 * seeded with sample data and persisted to `localStorage` — no network calls, no real server.
 */

function crudClient<T extends { id: string }>(crud: {
  list(bandId: string): T[];
  create(bandId: string, item: T): T;
  update(bandId: string, item: T): T;
  remove(bandId: string, id: string): void;
}): BandScopedCrudClient<T> {
  return {
    list: (bandId) => delay(crud.list(bandId)),
    create: (bandId, item) => delay(crud.create(bandId, item)),
    update: (bandId, item) => delay(crud.update(bandId, item)),
    remove: (bandId, id) => delay(crud.remove(bandId, id)).then(() => undefined),
  };
}

const bandsClient: BandsClient = {
  list: () => delay(store.listBands()),
  create: async () => {
    throw new Error(i18n.t('dataErrors.demoNoNewBands'));
  },
  update: (id, input) => {
    const band = store.getDemoBand();
    if (id !== band.id) throw new Error(i18n.t('serverErrors.bandNotFound'));
    Object.assign(band, input);
    return delay(band);
  },
  remove: async () => {
    throw new Error(i18n.t('dataErrors.demoNoDeleteBand'));
  },
  createInviteLink: (bandId, options = {}) => {
    const band = store.getDemoBand();
    if (bandId !== band.id) throw new Error(i18n.t('serverErrors.bandNotFound'));
    return delay({
      inviteId: 'demo-invite',
      inviteUrl: `${window.location.origin}${window.location.pathname}#/invite/demo-invite`,
      expiresAt: new Date(Date.now() + (options.expiresInDays ?? 7) * 24 * 60 * 60 * 1000).toISOString(),
      allowSignup: options.allowSignup ?? false,
    });
  },
  acceptInvite: () => delay(store.getDemoBand()),
  getInvite: () => delay({ invite: null, error: i18n.t('dataErrors.demoNoInvites') }),
  signUpWithInvite: () => delay({ user: null, bandId: null, error: i18n.t('dataErrors.demoNoInvites') }),
  removeMember: async () => {
    throw new Error(i18n.t('dataErrors.demoNoMembers'));
  },
};

const authClient: AuthClient = {
  getCurrentUser: () => delay(store.getDemoUser()),
  onAuthStateChanged(callback) {
    let cancelled = false;
    void delay(store.isDemoSignedIn() ? store.getDemoUser() : null).then((user) => {
      if (!cancelled) callback(user);
    });
    return () => {
      cancelled = true;
    };
  },
  login: () => {
    store.setDemoSignedIn(true);
    return delay({ user: store.getDemoUser(), error: null });
  },
  getAuthMethods: () => delay({ passwords: true, magicLinks: false, passkeys: false }),
  requestSignInEmail: () => delay({ error: 'Email sign-in is disabled in the demo.' }),
  verifySignInLink: () => delay({ user: null, error: 'Email sign-in is disabled in the demo.' }),
  verifySignInCode: () => delay({ user: null, error: 'Email sign-in is disabled in the demo.' }),
  signInWithPasskey: () => delay({ user: null, error: 'Passkeys are disabled in the demo.' }),
  listPasskeys: () => delay([]),
  addPasskey: () => delay({ passkey: null, error: 'Passkeys are disabled in the demo.' }),
  renamePasskey: async () => {
    throw new Error('Passkeys are disabled in the demo.');
  },
  deletePasskey: async () => {
    throw new Error('Passkeys are disabled in the demo.');
  },
  getInvite: () => delay({ invite: null, error: i18n.t('dataErrors.demoNoInvites') }),
  acceptInvite: () => {
    store.setDemoSignedIn(true);
    return delay({ user: store.getDemoUser(), error: null });
  },
  logout: async () => {
    store.setDemoSignedIn(false);
    store.resetDemoStore();
    await delay(undefined);
  },
  updateEmail: (email) => {
    const user = { ...store.getDemoUser(), email };
    return delay({ user, error: null });
  },
  updateUsername: (username) => {
    const user = { ...store.getDemoUser(), username };
    return delay({ user, error: null });
  },
  updateFullName: (fullName) => {
    const user = { ...store.getDemoUser(), fullName };
    return delay({ user, error: null });
  },
  updateLanguage: (language) => delay({ user: store.updateDemoUser({ language }), error: null }),
  updatePreferences: (preferences) => {
    const current = store.getDemoUser();
    return delay({ user: store.updateDemoUser({ preferences: { ...current.preferences, ...preferences } }), error: null });
  },
  updatePassword: () => delay({ error: null }),
  deleteAccount: async () => {
    store.resetDemoStore();
    return delay({ error: null });
  },
};

const publicRidersClient: PublicRidersClient = {
  get: (bandId, riderId) => delay(store.getPublicRider(bandId, riderId)),
};

const publicPressKitsClient: PublicPressKitsClient = {
  get: (token) => delay(store.getPublicPressKit(token)),
};

const bandAttachmentsClient: BandAttachmentsClient = {
  list: (bandId, songId) => delay(store.listAttachments(bandId, songId)),
  upload: (bandId, songId, file) => delay(store.addAttachment(bandId, songId, file)),
  rename: (bandId, songId, attachmentId, name) =>
    delay(store.renameAttachment(bandId, songId, attachmentId, name)).then(() => undefined),
  remove: (bandId, songId, attachmentId) =>
    delay(store.removeAttachment(bandId, songId, attachmentId)).then(() => undefined),
};

const bandTrashClient: BandTrashClient = {
  list: (bandId) => delay(store.listTrash(bandId)),
  restore: (bandId, trashId) => delay(store.restoreTrash(bandId)(trashId)),
  remove: (bandId, trashId) => delay(store.removeTrashPermanently(bandId)(trashId)),
  empty: (bandId) => delay(store.emptyTrash(bandId)),
};

const bandPressKitImagesClient: PressKitImagesClient = {
  list: (bandId) => delay(store.listPressKitImages(bandId)),
  upload: (bandId, file, thumbnail) => delay(store.addPressKitImage(bandId, file, thumbnail)),
  remove: (bandId, imageId) => delay(store.removePressKitImage(bandId, imageId)).then(() => undefined),
};

const gigAvailabilityClient: GigAvailabilityClient = {
  list: (bandId) => delay(store.listGigAvailability(bandId)),
  set: (bandId, gigId, status) => delay(store.setGigAvailability(bandId, gigId, status)),
};

const calendarFeedClient: CalendarFeedClient = {
  get: (bandId) => delay(store.getCalendarFeed(bandId)),
  create: (bandId) => delay(store.createCalendarFeed(bandId)),
  regenerate: (bandId) => delay(store.regenerateCalendarFeed(bandId)),
  disable: (bandId) => delay(store.disableCalendarFeed(bandId)).then(() => undefined),
};

const bandPressKitSharesClient: PressKitSharesClient = {
  get: (bandId, kitId) => delay(store.getPressKitShare(bandId, kitId)),
  create: (bandId, kitId) => delay(store.createPressKitShare(bandId, kitId)),
  disable: (bandId, kitId) => delay(store.disablePressKitShare(bandId, kitId)).then(() => undefined),
};

// The demo user is never an admin, and admin routes are gated behind that in the UI —
// these only need to satisfy the type contract, not do anything useful.
const adminInvitesClient: AdminInvitesClient = {
  list: () => delay([]),
  create: async () => {
    throw new Error(i18n.t('dataErrors.demoNoAdmin'));
  },
  revoke: async () => {
    throw new Error(i18n.t('dataErrors.demoNoAdmin'));
  },
};

const adminBandsClient: AdminBandsClient = {
  list: () => delay([]),
  setMemberSignup: async () => {
    throw new Error(i18n.t('dataErrors.demoNoAdmin'));
  },
};

const adminUsersClient: AdminUsersClient = {
  list: () => delay([]),
  setQuota: async () => {
    throw new Error(i18n.t('dataErrors.demoNoAdmin'));
  },
  setEmail: async () => {
    throw new Error('Admin actions are disabled in the demo.');
  },
  setRole: async () => {
    throw new Error(i18n.t('dataErrors.demoNoAdmin'));
  },
  remove: async () => {
    throw new Error(i18n.t('dataErrors.demoNoAdmin'));
  },
};

export const demoClient: DataClient = {
  auth: authClient,
  bands: bandsClient,
  bandSongs: crudClient<Song>(store.songsCrud),
  bandSongLists: crudClient<SongList>(store.songListsCrud),
  bandSetlists: crudClient<Setlist>(store.setlistsCrud),
  bandRiders: crudClient<InputList>(store.ridersCrud),
  bandTours: crudClient<Tour>(store.toursCrud),
  bandGigs: crudClient<Gig>(store.gigsCrud),
  gigAvailability: gigAvailabilityClient,
  calendarFeed: calendarFeedClient,
  publicRiders: publicRidersClient,
  bandAttachments: bandAttachmentsClient,
  bandTrash: bandTrashClient,
  bandPressKits: crudClient<PressKit>(store.pressKitsCrud),
  bandPressKitImages: bandPressKitImagesClient,
  bandPressKitShares: bandPressKitSharesClient,
  publicPressKits: publicPressKitsClient,
  adminInvites: adminInvitesClient,
  adminUsers: adminUsersClient,
  adminBands: adminBandsClient,
};
