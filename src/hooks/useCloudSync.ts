import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { envConfig } from '../config/env.config';
import { APP_MESSAGES } from '../constants/messages.constants';
import {
  ICloudSyncPreferences,
  ICloudUser,
} from '../core/sync/interfaces/cloud-sync.interface';
import {
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  subscribeToCloudAuth,
} from '../infra/firebase/firebase-auth.service';

const CLOUD_PREFS_STORAGE_KEY = '@todo_cloud_sync_prefs_v1';
const CLOUD_OWNER_PROFILE_KEY = '@todo_cloud_owner_profile_v1';

const resolveIsOnlineFromNetwork = (state: Network.NetworkState): boolean => {
  if (state.isConnected === false) {
    return false;
  }
  if (state.isInternetReachable === false) {
    return false;
  }
  return Boolean(state.isConnected ?? true);
};

export const useCloudSync = (activeProfileId?: string) => {
  const [rawCloudUser, setRawCloudUser] = useState<ICloudUser | null>(null);
  const [cloudOwnerProfileId, setCloudOwnerProfileId] = useState<string | null>(null);
  const [isOwnerLoaded, setIsOwnerLoaded] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
      return navigator.onLine;
    }
    return true;
  });
  const [isCloudAuthLoading, setIsCloudAuthLoading] = useState<boolean>(
    envConfig.isFirebaseConfigured
  );
  const [isAuthSubmitting, setIsAuthSubmitting] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [syncPhotoThumbnails, setSyncPhotoThumbnailsState] = useState<boolean>(true);

  useEffect(() => {
    const loadPreferences = async () => {
      try {
        const raw = await AsyncStorage.getItem(CLOUD_PREFS_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<ICloudSyncPreferences>;
        if (typeof parsed.syncPhotoThumbnails === 'boolean') {
          setSyncPhotoThumbnailsState(parsed.syncPhotoThumbnails);
        }
      } catch {
        // Mantener valor por defecto si falla la lectura de preferencias
      }
    };
    void loadPreferences();
  }, []);

  useEffect(() => {
    const loadCloudOwner = async () => {
      try {
        const storedOwner = await AsyncStorage.getItem(CLOUD_OWNER_PROFILE_KEY);
        setCloudOwnerProfileId(storedOwner);
      } catch {
        setCloudOwnerProfileId(null);
      } finally {
        setIsOwnerLoaded(true);
      }
    };
    void loadCloudOwner();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToCloudAuth((user) => {
      setRawCloudUser(user);
      setIsCloudAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (
      isOwnerLoaded &&
      activeProfileId &&
      rawCloudUser &&
      cloudOwnerProfileId !== activeProfileId
    ) {
      void signOutCloud().catch(() => undefined);
      void AsyncStorage.removeItem(CLOUD_OWNER_PROFILE_KEY).catch(() => undefined);
      setRawCloudUser(null);
      setCloudOwnerProfileId(null);
    }
  }, [isOwnerLoaded, activeProfileId, rawCloudUser, cloudOwnerProfileId]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined') {
        return;
      }
      const handleOnline = () => setIsOnline(true);
      const handleOffline = () => setIsOnline(false);

      setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }

    let isMounted = true;
    void Network.getNetworkStateAsync()
      .then((state) => {
        if (isMounted) {
          setIsOnline(resolveIsOnlineFromNetwork(state));
        }
      })
      .catch(() => {
        // Mantener último estado conocido si falla la consulta puntual
      });

    const subscription = Network.addNetworkStateListener((state) => {
      setIsOnline(resolveIsOnlineFromNetwork(state));
    });

    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, []);

  const setSyncPhotoThumbnails = useCallback(async (enabled: boolean) => {
    setSyncPhotoThumbnailsState(enabled);
    try {
      const payload: ICloudSyncPreferences = { syncPhotoThumbnails: enabled };
      await AsyncStorage.setItem(CLOUD_PREFS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar si falla guardar preferencia visual
    }
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setCloudError(null);
      setIsAuthSubmitting(true);
      try {
        const user = await signInWithEmail(email, password);
        if (activeProfileId) {
          try {
            await AsyncStorage.setItem(CLOUD_OWNER_PROFILE_KEY, activeProfileId);
          } catch {
            // Ignorar fallo puntual al guardar vínculo con perfil local
          }
          setCloudOwnerProfileId(activeProfileId);
        }
        setRawCloudUser(user);
        return true;
      } catch (error) {
        setCloudError(
          error instanceof Error ? error.message : APP_MESSAGES.CLOUD.AUTH_GENERIC_ERROR
        );
        return false;
      } finally {
        setIsAuthSubmitting(false);
      }
    },
    [activeProfileId]
  );

  const signUp = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setCloudError(null);
      setIsAuthSubmitting(true);
      try {
        const user = await signUpWithEmail(email, password);
        if (activeProfileId) {
          try {
            await AsyncStorage.setItem(CLOUD_OWNER_PROFILE_KEY, activeProfileId);
          } catch {
            // Ignorar fallo puntual al guardar vínculo con perfil local
          }
          setCloudOwnerProfileId(activeProfileId);
        }
        setRawCloudUser(user);
        return true;
      } catch (error) {
        setCloudError(
          error instanceof Error ? error.message : APP_MESSAGES.CLOUD.AUTH_GENERIC_ERROR
        );
        return false;
      } finally {
        setIsAuthSubmitting(false);
      }
    },
    [activeProfileId]
  );

  const signOut = useCallback(async (): Promise<void> => {
    setCloudError(null);
    setIsAuthSubmitting(true);
    try {
      await signOutCloud();
    } finally {
      try {
        await AsyncStorage.removeItem(CLOUD_OWNER_PROFILE_KEY);
      } catch {
        // Ignorar fallo al limpiar vínculo del propietario local
      }
      setRawCloudUser(null);
      setCloudOwnerProfileId(null);
      setIsAuthSubmitting(false);
    }
  }, []);

  const clearCloudError = useCallback(() => {
    setCloudError(null);
  }, []);

  const cloudUser =
    activeProfileId &&
    isOwnerLoaded &&
    rawCloudUser &&
    cloudOwnerProfileId === activeProfileId
      ? rawCloudUser
      : null;

  return {
    isFirebaseConfigured: envConfig.isFirebaseConfigured,
    cloudUser,
    isOnline,
    isCloudAuthLoading,
    isAuthSubmitting,
    cloudError,
    syncPhotoThumbnails,
    setSyncPhotoThumbnails,
    signIn,
    signUp,
    signOut,
    clearCloudError,
  };
};
