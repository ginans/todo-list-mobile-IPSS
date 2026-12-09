import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import * as firebaseAuth from 'firebase/auth';
import { Auth, Persistence, getAuth, initializeAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { envConfig } from '../../config/env.config';

interface FirebaseInstances {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
}

type ReactNativePersistenceFactory = (storage: typeof AsyncStorage) => Persistence;

let cachedInstances: FirebaseInstances | null = null;

const resolveReactNativePersistence = (): Persistence | undefined => {
  const authModule = firebaseAuth as Record<string, unknown>;
  const factory = authModule.getReactNativePersistence as
    | ReactNativePersistenceFactory
    | undefined;
  if (typeof factory === 'function') {
    return factory(AsyncStorage);
  }
  return undefined;
};

const createAuthInstance = (app: FirebaseApp): Auth => {
  if (Platform.OS === 'web') {
    return getAuth(app);
  }

  try {
    const persistence = resolveReactNativePersistence();
    if (persistence) {
      return initializeAuth(app, { persistence });
    }
    return getAuth(app);
  } catch {
    return getAuth(app);
  }
};

export const isFirebaseReady = (): boolean => envConfig.isFirebaseConfigured;

export const getFirebaseInstances = (): FirebaseInstances | null => {
  if (!envConfig.isFirebaseConfigured) {
    return null;
  }

  if (cachedInstances) {
    return cachedInstances;
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(envConfig.firebase);
  const auth = createAuthInstance(app);
  const firestore = getFirestore(app);

  cachedInstances = { app, auth, firestore };
  return cachedInstances;
};

export const getFirebaseAuth = (): Auth | null => {
  return getFirebaseInstances()?.auth ?? null;
};

export const getFirebaseFirestore = (): Firestore | null => {
  return getFirebaseInstances()?.firestore ?? null;
};
