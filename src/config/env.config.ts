export type DataSourceMode = 'local' | 'api';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim() || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID?.trim() || '',
} as const;

export const envConfig = {
  dataSource: (process.env.EXPO_PUBLIC_DATA_SOURCE === 'api'
    ? 'api'
    : 'local') as DataSourceMode,
  apiUrl: process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api',
  appEnv: process.env.EXPO_PUBLIC_APP_ENV || 'development',
  firebase: firebaseConfig,
  isFirebaseConfigured: Boolean(
    firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
  ),
} as const;
