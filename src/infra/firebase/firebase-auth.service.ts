import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { APP_MESSAGES } from '../../constants/messages.constants';
import { ICloudUser } from '../../core/sync/interfaces/cloud-sync.interface';
import {
  validateEmail,
  validateStrongPassword,
} from '../security/security-validator';
import { getFirebaseAuth } from './firebase.config';

const toCloudUser = (user: User): ICloudUser => ({
  uid: user.uid,
  email: user.email,
});

export const mapFirebaseAuthError = (error: unknown): string => {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return APP_MESSAGES.CLOUD.AUTH_INVALID_CREDENTIALS;
    case 'auth/email-already-in-use':
      return APP_MESSAGES.CLOUD.AUTH_EMAIL_IN_USE;
    case 'auth/weak-password':
      return APP_MESSAGES.SECURITY.PASSWORD_WEAK;
    case 'auth/too-many-requests':
      return APP_MESSAGES.CLOUD.AUTH_TOO_MANY_REQUESTS;
    case 'auth/network-request-failed':
      return APP_MESSAGES.CLOUD.AUTH_NETWORK_ERROR;
    default:
      return APP_MESSAGES.CLOUD.AUTH_GENERIC_ERROR;
  }
};

export const signInWithEmail = async (
  email: string,
  password: string
): Promise<ICloudUser> => {
  const cleanEmail = email.trim().toLowerCase();
  const emailCheck = validateEmail(cleanEmail);
  if (!emailCheck.valid) {
    throw new Error(emailCheck.error);
  }

  if (!password) {
    throw new Error(APP_MESSAGES.CLOUD.AUTH_PASSWORD_REQUIRED);
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error(APP_MESSAGES.CLOUD.FIREBASE_NOT_CONFIGURED);
  }

  try {
    const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return toCloudUser(credential.user);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }
};

export const signUpWithEmail = async (
  email: string,
  password: string
): Promise<ICloudUser> => {
  const cleanEmail = email.trim().toLowerCase();
  const emailCheck = validateEmail(cleanEmail);
  if (!emailCheck.valid) {
    throw new Error(emailCheck.error);
  }

  const passwordCheck = validateStrongPassword(password);
  if (!passwordCheck.valid) {
    throw new Error(passwordCheck.error);
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error(APP_MESSAGES.CLOUD.FIREBASE_NOT_CONFIGURED);
  }

  try {
    const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    return toCloudUser(credential.user);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }
};

export const signOutCloud = async (): Promise<void> => {
  const auth = getFirebaseAuth();
  if (!auth) {
    return;
  }
  await signOut(auth);
};

export const subscribeToCloudAuth = (
  callback: (user: ICloudUser | null) => void
): (() => void) => {
  const auth = getFirebaseAuth();
  if (!auth) {
    callback(null);
    return () => {};
  }

  return onAuthStateChanged(auth, (firebaseUser) => {
    callback(firebaseUser ? toCloudUser(firebaseUser) : null);
  });
};
