import crypto from 'node:crypto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  CryptoIntegrityError,
  CryptoService,
  isEncryptedEnvelope,
} from '../infra/security/crypto.service';

const mockAsyncStore = new Map<string, string>();
const mockSecureStore = new Map<string, string>();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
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

describe('CryptoService — Cifrado Autenticado AES-256-GCM en Reposo', () => {
  beforeEach(() => {
    mockAsyncStore.clear();
    mockSecureStore.clear();
    (Platform as { OS: string }).OS = 'android';
    jest.clearAllMocks();
  });

  it('debería cifrar JSON con AES-256-GCM almacenando la clave maestra en SecureStore y generando nonces únicos', async () => {
    const service = new CryptoService();
    const payload = {
      title: 'Ir al banco',
      gps: { latitude: -33.4489, longitude: -70.6693, address: 'Alameda 123' },
    };

    const firstEncrypted = await service.encryptJson(payload, '@todo_tasks_v2_usertest');
    const secondEncrypted = await service.encryptJson(payload, '@todo_tasks_v2_usertest');

    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
    expect(firstEncrypted).not.toContain('Ir al banco');
    expect(firstEncrypted).not.toContain('Alameda 123');
    expect(firstEncrypted).not.toContain('-33.4489');

    const env1 = JSON.parse(firstEncrypted);
    const env2 = JSON.parse(secondEncrypted);
    expect(isEncryptedEnvelope(env1)).toBe(true);
    expect(isEncryptedEnvelope(env2)).toBe(true);
    expect(env1.iv).not.toBe(env2.iv);
    expect(env1.ct).not.toBe(env2.ct);

    // Simular reinicio de app borrando caché de clave en memoria
    service.resetCachedKey();
    const decrypted = await service.decryptJson<typeof payload>(
      firstEncrypted,
      '@todo_tasks_v2_usertest'
    );
    expect(decrypted.wasLegacyPlaintext).toBe(false);
    expect(decrypted.data).toEqual(payload);
  });

  it('debería detectar manipulación (tampering) del ciphertext lanzando CryptoIntegrityError', async () => {
    const service = new CryptoService();
    const encrypted = await service.encryptJson([{ title: 'Confidencial' }], '@todo_tasks_v2_u1');
    const parsed = JSON.parse(encrypted);

    // Alterar un carácter hexadecimal del ciphertext autenticado
    const flippedFirstChar = parsed.ct.startsWith('0') ? '1' : '0';
    const tampered = JSON.stringify({
      ...parsed,
      ct: `${flippedFirstChar}${parsed.ct.slice(1)}`,
    });

    await expect(
      service.decryptJson(tampered, '@todo_tasks_v2_u1')
    ).rejects.toThrow(CryptoIntegrityError);
  });

  it('debería rechazar el trasplante de un sobre cifrado de un perfil a otro mediante validación AAD', async () => {
    const service = new CryptoService();
    const encryptedForUserTest = await service.encryptJson(
      [{ title: 'Secreto de UserTest' }],
      '@todo_tasks_v2_usertest'
    );

    await expect(
      service.decryptJson(encryptedForUserTest, '@todo_tasks_v2_otro')
    ).rejects.toThrow(CryptoIntegrityError);
  });

  it('debería soportar migración transparente de datos legacy en texto plano de Unidad 2', async () => {
    const service = new CryptoService();
    const legacyTasks = [{ id: 'task-1', title: 'Tarea de Unidad 2' }];
    const result = await service.decryptJson<typeof legacyTasks>(
      JSON.stringify(legacyTasks),
      '@todo_tasks_v2_usertest'
    );

    expect(result.wasLegacyPlaintext).toBe(true);
    expect(result.data).toEqual(legacyTasks);
  });

  it('debería usar respaldo de clave en AsyncStorage únicamente en entorno Web', async () => {
    (Platform as { OS: string }).OS = 'web';
    const service = new CryptoService();

    const encrypted = await service.encryptJson({ ok: true }, 'web-ctx');
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);

    const decoded = await service.decryptJson<{ ok: boolean }>(encrypted, 'web-ctx');
    expect(decoded.data).toEqual({ ok: true });
  });
});
