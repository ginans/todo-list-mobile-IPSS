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

const resolveIsOnlineFromNetwork = (state: Network.NetworkState): boolean => {
  if (state.isConnected === false) {
    return false;
  }
  if (state.isInternetReachable === false) {
    return false;
  }
  return Boolean(state.isConnected ?? true);
};

export const useCloudSync = () => {
  const [cloudUser, setCloudUser] = useState<ICloudUser | null>(null);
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
    const unsubscribe = subscribeToCloudAuth((user) => {
      setCloudUser(user);
      setIsCloudAuthLoading(false);
    });
    return unsubscribe;
  }, []);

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

  const signIn = useCallback(async (email: string, password: string): Promise<boolean> => {
    setCloudError(null);
    setIsAuthSubmitting(true);
    try {
      const user = await signInWithEmail(email, password);
      setCloudUser(user);
      return true;
    } catch (error) {
      setCloudError(
        error instanceof Error ? error.message : APP_MESSAGES.CLOUD.AUTH_GENERIC_ERROR
      );
      return false;
    } finally {
      setIsAuthSubmitting(false);
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string): Promise<boolean> => {
    setCloudError(null);
    setIsAuthSubmitting(true);
    try {
      const user = await signUpWithEmail(email, password);
      setCloudUser(user);
      return true;
    } catch (error) {
      setCloudError(
        error instanceof Error ? error.message : APP_MESSAGES.CLOUD.AUTH_GENERIC_ERROR
      );
      return false;
    } finally {
      setIsAuthSubmitting(false);
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setCloudError(null);
    setIsAuthSubmitting(true);
    try {
      await signOutCloud();
      setCloudUser(null);
    } finally {
      setIsAuthSubmitting(false);
    }
  }, []);

  const clearCloudError = useCallback(() => {
    setCloudError(null);
  }, []);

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
