import { APP_MESSAGES } from '../constants/messages.constants';
import {
  mapFirebaseAuthError,
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  subscribeToCloudAuth,
} from '../infra/firebase/firebase-auth.service';
import { getFirebaseAuth } from '../infra/firebase/firebase.config';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';

jest.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: jest.fn(),
  createUserWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
  onAuthStateChanged: jest.fn(),
}));

jest.mock('../infra/firebase/firebase.config', () => ({
  getFirebaseAuth: jest.fn(),
}));

describe('FirebaseAuthService — Autenticación en la Nube y Fallback Seguro', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('debería validar formato de correo y contraseña fuerte antes de invocar Firebase', async () => {
    await expect(signInWithEmail('correo-invalido', 'Segura2026')).rejects.toThrow(
      APP_MESSAGES.SECURITY.EMAIL_INVALID
    );
    await expect(signInWithEmail('usertest@example.com', '')).rejects.toThrow(
      APP_MESSAGES.CLOUD.AUTH_PASSWORD_REQUIRED
    );
    await expect(signUpWithEmail('usertest@example.com', 'debil')).rejects.toThrow(
      APP_MESSAGES.SECURITY.PASSWORD_WEAK
    );

    expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('debería degradar con seguridad cuando Firebase no está configurado en .env', async () => {
    (getFirebaseAuth as jest.Mock).mockReturnValue(null);

    await expect(signInWithEmail('usertest@example.com', 'Segura2026')).rejects.toThrow(
      APP_MESSAGES.CLOUD.FIREBASE_NOT_CONFIGURED
    );
    await expect(signUpWithEmail('usertest@example.com', 'Segura2026')).rejects.toThrow(
      APP_MESSAGES.CLOUD.FIREBASE_NOT_CONFIGURED
    );
    await expect(signOutCloud()).resolves.toBeUndefined();

    const callback = jest.fn();
    const unsub = subscribeToCloudAuth(callback);
    expect(callback).toHaveBeenCalledWith(null);
    unsub();
  });

  it('debería autenticar, registrar y observar cambios de usuario cuando Firebase está activo', async () => {
    const fakeAuth = { name: 'mock-auth' };
    (getFirebaseAuth as jest.Mock).mockReturnValue(fakeAuth);
    (signInWithEmailAndPassword as jest.Mock).mockResolvedValue({
      user: { uid: 'uid-1', email: 'usertest@example.com' },
    });
    (createUserWithEmailAndPassword as jest.Mock).mockResolvedValue({
      user: { uid: 'uid-2', email: 'nueva@ipss.cl' },
    });
    (signOut as jest.Mock).mockResolvedValue(undefined);
    (onAuthStateChanged as jest.Mock).mockImplementation((_auth, cb) => {
      cb({ uid: 'uid-1', email: 'usertest@example.com' });
      return jest.fn();
    });

    const signedIn = await signInWithEmail('  USERTEST@example.com ', 'Segura2026');
    expect(signedIn).toEqual({ uid: 'uid-1', email: 'usertest@example.com' });
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(
      fakeAuth,
      'usertest@example.com',
      'Segura2026'
    );

    const signedUp = await signUpWithEmail('nueva@ipss.cl', 'Segura2026');
    expect(signedUp).toEqual({ uid: 'uid-2', email: 'nueva@ipss.cl' });

    const observer = jest.fn();
    subscribeToCloudAuth(observer);
    expect(observer).toHaveBeenCalledWith({ uid: 'uid-1', email: 'usertest@example.com' });

    await signOutCloud();
    expect(signOut).toHaveBeenCalledWith(fakeAuth);
  });

  it('debería mapear códigos de error reales de Firebase Auth sin filtrar detalles internos', async () => {
    const fakeAuth = { name: 'mock-auth' };
    (getFirebaseAuth as jest.Mock).mockReturnValue(fakeAuth);

    (signInWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
      code: 'auth/invalid-credential',
    });
    await expect(signInWithEmail('usertest@example.com', 'Segura2026')).rejects.toThrow(
      APP_MESSAGES.CLOUD.AUTH_INVALID_CREDENTIALS
    );

    (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
      code: 'auth/email-already-in-use',
    });
    await expect(signUpWithEmail('usertest@example.com', 'Segura2026')).rejects.toThrow(
      APP_MESSAGES.CLOUD.AUTH_EMAIL_IN_USE
    );

    expect(mapFirebaseAuthError({ code: 'auth/too-many-requests' })).toBe(
      APP_MESSAGES.CLOUD.AUTH_TOO_MANY_REQUESTS
    );
    expect(mapFirebaseAuthError({ code: 'auth/network-request-failed' })).toBe(
      APP_MESSAGES.CLOUD.AUTH_NETWORK_ERROR
    );
    expect(mapFirebaseAuthError(new Error('raw internal stack'))).toBe(
      APP_MESSAGES.CLOUD.AUTH_GENERIC_ERROR
    );
  });
});
