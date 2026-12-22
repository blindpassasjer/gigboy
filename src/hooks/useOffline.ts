import { useSyncExternalStore } from 'react';
import { getOfflineSnapshot, subscribeOffline } from '../lib/offline/offlineItems';

/** What is saved on this device, and what is being saved right now. */
export function useOffline() {
  return useSyncExternalStore(subscribeOffline, getOfflineSnapshot);
}
