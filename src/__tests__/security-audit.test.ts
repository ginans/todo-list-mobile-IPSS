import crypto from 'node:crypto';
import { Platform } from 'react-native';
import { ProfileStorageAdapter } from '../infra/storage/profile-storage.adapter';
import { TaskStorageAdapter } from '../infra/storage/task-storage.adapter';
import { TaskHttpAdapter } from '../infra/api/adapters/task-http.adapter';
import {
  CryptoIntegrityError,
  ENCRYPTION_ALGORITHM,
  cryptoService,
} from '../infra/security/crypto.service';
import {
  assertSecureHttpsUrl,
  sanitizeText,
  validateEmail,
  validateStrongPassword,
} from '../infra/security/security-validator';
import { shouldCloseSessionAfterBackground } from '../hooks/useBackgroundAutoLogout';
import { TaskPriority } from '../core/task/enums/task-priority.enum';

const mockAsyncStore = new Map<string, string>();
const mockSecureStore = new Map<string, string>();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) => Promise.resolve(mockAsyncStore.get(key) ?? null)),
  setItem: jest.fn((key: string, value: string) => {
    mockAsyncStore.set(key, value);
    return Promise.resolve();
  }),
  removeItem: jest.fn((key: string) => {
    mockAsyncStore.delete(key);
    return Promise.resolve();
  }),
}));

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_algorithm: string, value: string) =>
    crypto.createHash('sha256').update(value).digest('hex')
  ),
  getRandomBytes: jest.fn((count: number) => new Uint8Array(crypto.randomBytes(count))),
  getRandomBytesAsync: jest.fn(async (count: number) => new Uint8Array(crypto.randomBytes(count))),
}));

jest.mock('expo-secure-store', () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockSecureStore.set(key, value);
    return Promise.resolve();
  }),
  getItemAsync: jest.fn((key: string) => Promise.resolve(mockSecureStore.get(key) ?? null)),
  deleteItemAsync: jest.fn((key: string) => {
    mockSecureStore.delete(key);
    return Promise.resolve();
  }),
}));

jest.mock('../infra/device/camera.service', () => ({
  deletePersistedPhoto: jest.fn(() => Promise.resolve()),
}));

describe('Auditoría de Seguridad Automatizada (OWASP MASVS / Mobile Top 10)', () => {
  beforeEach(() => {
    mockAsyncStore.clear();
    mockSecureStore.clear();
    cryptoService.resetCachedKey();
    (Platform as { OS: string }).OS = 'android';
    jest.clearAllMocks();
  });

  describe('Protección contra fuerza bruta persistente tras reinicio de la app', () => {
    it('debería mantener el bloqueo de 30s incluso si se reinicia la instancia de ProfileStorageAdapter', async () => {
      const adapterBeforeRestart = new ProfileStorageAdapter();
      const profile = await adapterBeforeRestart.createProfile({
        name: 'UserTest',
        pin: '2468',
        biometricEnabled: false,
      });

      for (let i = 0; i < 4; i += 1) {
        expect(await adapterBeforeRestart.verifyPin(profile.id, '0000')).toBe(false);
      }

      await expect(adapterBeforeRestart.verifyPin(profile.id, '0000')).rejects.toThrow(
        /Demasiados intentos fallidos/
      );

      // Simular cierre forzado y reapertura de la app con una nueva instancia limpia
      const adapterAfterRestart = new ProfileStorageAdapter();
      await expect(adapterAfterRestart.verifyPin(profile.id, '2468')).rejects.toThrow(
        /Demasiados intentos fallidos/
      );
    });
  });

  describe('Integridad y cifrado en reposo en TaskStorageAdapter', () => {
    it('debería migrar automáticamente tareas legacy en texto plano a formato cifrado AES-256-GCM', async () => {
      const repo = new TaskStorageAdapter('legacy-user');
      const legacyPayload = [
        {
          id: 'task-legacy-1',
          title: 'Dato sensible legacy',
          status: 'PENDING',
          priority: 'HIGH',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];
      mockAsyncStore.set(repo.getStorageKey(), JSON.stringify(legacyPayload));

      const tasks = await repo.getAll();
      expect(tasks).toHaveLength(1);
      expect(tasks[0].title).toBe('Dato sensible legacy');

      // Tras la carga debe quedar reescrito cifrado en AsyncStorage
      const rewritten = mockAsyncStore.get(repo.getStorageKey())!;
      expect(rewritten).not.toContain('Dato sensible legacy');
      expect(rewritten).toContain(ENCRYPTION_ALGORITHM);
    });

    it('debería bloquear la lectura lanzando CryptoIntegrityError si alguien manipula AsyncStorage', async () => {
      const writer = new TaskStorageAdapter('victim');
      await writer.create({ title: 'Tarea protegida', priority: TaskPriority.HIGH });

      const raw = JSON.parse(mockAsyncStore.get(writer.getStorageKey())!);
      raw.ct = `${raw.ct.startsWith('a') ? 'b' : 'a'}${raw.ct.slice(1)}`;
      mockAsyncStore.set(writer.getStorageKey(), JSON.stringify(raw));

      const freshReader = new TaskStorageAdapter('victim');
      await expect(freshReader.getAll()).rejects.toThrow(CryptoIntegrityError);
    });
  });

  describe('Sanitización anti-XSS, política de contraseñas y transporte HTTPS', () => {
    it('debería eliminar scripts, etiquetas HTML y caracteres de control al sanitizar entradas', async () => {
      const dirty = '<script>alert("xss")</script><b>Comprar</b> café\u0000 limpio';
      expect(sanitizeText(dirty, { maxLength: 60 })).toBe('Comprar café limpio');

      const repo = new TaskStorageAdapter('xss-user');
      const created = await repo.create({
        title: '<img src=x onerror=alert(1)>Revisar entrega',
        description: '<script>steal()</script>Detalle seguro',
        priority: TaskPriority.MEDIUM,
      });

      expect(created.title).toBe('Revisar entrega');
      expect(created.description).toBe('Detalle seguro');
    });

    it('debería exigir HTTPS para URLs externas y permitir loopback local solo cuando se autoriza', () => {
      expect(assertSecureHttpsUrl('https://firestore.googleapis.com/v1')).toBe(
        'https://firestore.googleapis.com/v1'
      );
      expect(() => assertSecureHttpsUrl('http://api.externa-insegura.com/tasks')).toThrow(
        /HTTPS seguro/
      );
      expect(() => assertSecureHttpsUrl('javascript:alert(1)')).toThrow(/HTTPS seguro/);
      expect(
        assertSecureHttpsUrl('http://10.0.2.2:3000/api', { allowLocalhost: true })
      ).toBe('http://10.0.2.2:3000/api');

      expect(() => new TaskHttpAdapter('http://evil.example.com/api')).toThrow(/HTTPS seguro/);
    });

    it('debería validar correos y exigir contraseñas fuertes para autenticación en la nube', () => {
      expect(validateEmail('usertest@example.com').valid).toBe(true);
      expect(validateEmail('no-es-correo').valid).toBe(false);

      expect(validateStrongPassword('123456').valid).toBe(false);
      expect(validateStrongPassword('sinmayusculas1').valid).toBe(false);
      expect(validateStrongPassword('SinNumeros').valid).toBe(false);
      expect(validateStrongPassword('Segura2026!').valid).toBe(true);
    });
  });

  describe('Política de cierre automático de sesión tras permanecer en segundo plano', () => {
    it('debería cerrar la sesión únicamente cuando se excede el umbral de inactividad en background', () => {
      expect(shouldCloseSessionAfterBackground(null, 100_000, 60_000)).toBe(false);
      expect(shouldCloseSessionAfterBackground(100_000, 115_000, 60_000)).toBe(false); // Ej. cámara abierta 15s
      expect(shouldCloseSessionAfterBackground(100_000, 160_000, 60_000)).toBe(true);
      expect(shouldCloseSessionAfterBackground(100_000, 190_000, 60_000)).toBe(true);
    });
  });
});
