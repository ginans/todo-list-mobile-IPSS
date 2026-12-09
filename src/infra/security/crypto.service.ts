import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { gcm } from '@noble/ciphers/aes.js';
import {
  bytesToHex,
  bytesToUtf8,
  hexToBytes,
  utf8ToBytes,
} from '@noble/ciphers/utils.js';
import { APP_MESSAGES } from '../../constants/messages.constants';
import { perfLogger } from '../debug/perf-logger';

const SECURE_MASTER_KEY_NAME = 'todo_data_aes256_key_v1';
const WEB_FALLBACK_KEY_NAME = '@todo_web_aes256_key_v1';
const AES_256_KEY_BYTES = 32;
const GCM_NONCE_BYTES = 12;
export const ENCRYPTION_ENVELOPE_VERSION = 1 as const;
export const ENCRYPTION_ALGORITHM = 'AES-256-GCM' as const;

export interface IEncryptedEnvelope {
  v: typeof ENCRYPTION_ENVELOPE_VERSION;
  alg: typeof ENCRYPTION_ALGORITHM;
  iv: string;
  ct: string;
}

export class CryptoIntegrityError extends Error {
  constructor(message: string = APP_MESSAGES.SECURITY.DATA_INTEGRITY_ERROR) {
    super(message);
    this.name = 'CryptoIntegrityError';
  }
}

export const isEncryptedEnvelope = (value: unknown): value is IEncryptedEnvelope => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate.v === ENCRYPTION_ENVELOPE_VERSION &&
    candidate.alg === ENCRYPTION_ALGORITHM &&
    typeof candidate.iv === 'string' &&
    typeof candidate.ct === 'string' &&
    candidate.iv.length === GCM_NONCE_BYTES * 2 &&
    candidate.ct.length >= 32
  );
};

const canUseSecureStore = async (): Promise<boolean> => {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
};

const generateRandomBytes = async (byteCount: number): Promise<Uint8Array> => {
  if (typeof Crypto.getRandomBytesAsync === 'function') {
    return Crypto.getRandomBytesAsync(byteCount);
  }
  return Crypto.getRandomBytes(byteCount);
};

export class CryptoService {
  private cachedMasterKey: Uint8Array | null = null;

  resetCachedKey(): void {
    this.cachedMasterKey = null;
  }

  private async loadOrCreateMasterKey(): Promise<Uint8Array> {
    if (this.cachedMasterKey) {
      return this.cachedMasterKey;
    }

    const useSecureStore = await canUseSecureStore();
    let storedHex: string | null = null;

    if (useSecureStore) {
      storedHex = await SecureStore.getItemAsync(SECURE_MASTER_KEY_NAME);
    } else {
      storedHex = await AsyncStorage.getItem(WEB_FALLBACK_KEY_NAME);
    }

    if (storedHex && /^[0-9a-f]{64}$/i.test(storedHex)) {
      this.cachedMasterKey = hexToBytes(storedHex);
      return this.cachedMasterKey;
    }

    const freshKey = await generateRandomBytes(AES_256_KEY_BYTES);
    const freshHex = bytesToHex(freshKey);

    if (useSecureStore) {
      await SecureStore.setItemAsync(SECURE_MASTER_KEY_NAME, freshHex);
    } else {
      await AsyncStorage.setItem(WEB_FALLBACK_KEY_NAME, freshHex);
    }

    this.cachedMasterKey = freshKey;
    return freshKey;
  }

  /**
   * Cifra un payload JSON con AES-256-GCM (cifrado autenticado AEAD).
   * Usa un nonce aleatorio único de 96 bits por operación y vincula aadContext
   * (ej. clave de almacenamiento del perfil) para impedir reenvío entre perfiles.
   */
  async encryptJson<T>(data: T, aadContext?: string): Promise<string> {
    const serialized = JSON.stringify(data);
    return perfLogger.measureAsync(
      'Crypto',
      'encryptJson',
      async () => {
        const key = await this.loadOrCreateMasterKey();
        const iv = await generateRandomBytes(GCM_NONCE_BYTES);
        const plaintext = utf8ToBytes(serialized);
        const aad = aadContext ? utf8ToBytes(aadContext) : undefined;

        const cipher = gcm(key, iv, aad);
        const ciphertext = cipher.encrypt(plaintext);

        const envelope: IEncryptedEnvelope = {
          v: ENCRYPTION_ENVELOPE_VERSION,
          alg: ENCRYPTION_ALGORITHM,
          iv: bytesToHex(iv),
          ct: bytesToHex(ciphertext),
        };

        return JSON.stringify(envelope);
      },
      { bytes: serialized.length }
    );
  }

  /**
   * Descifra y verifica la integridad (tag GCM) de un sobre cifrado.
   * Si encuentra JSON plano heredado de versiones anteriores (Unidad 2),
   * lo devuelve marcando wasLegacyPlaintext=true para migración transparente.
   */
  async decryptJson<T>(
    storedValue: string,
    aadContext?: string
  ): Promise<{ data: T; wasLegacyPlaintext: boolean }> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(storedValue);
    } catch {
      throw new CryptoIntegrityError();
    }

    if (!isEncryptedEnvelope(parsed)) {
      // Si intenta parecer un sobre cifrado v1 pero está malformado, rechazar por integridad
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        ('alg' in parsed || ('v' in parsed && 'ct' in parsed))
      ) {
        throw new CryptoIntegrityError();
      }
      return { data: parsed as T, wasLegacyPlaintext: true };
    }

    return perfLogger.measureAsync(
      'Crypto',
      'decryptJson',
      async () => {
        try {
          const key = await this.loadOrCreateMasterKey();
          const iv = hexToBytes(parsed.iv);
          const ciphertext = hexToBytes(parsed.ct);
          const aad = aadContext ? utf8ToBytes(aadContext) : undefined;

          const cipher = gcm(key, iv, aad);
          const plaintext = cipher.decrypt(ciphertext);
          const jsonText = bytesToUtf8(plaintext);
          return {
            data: JSON.parse(jsonText) as T,
            wasLegacyPlaintext: false,
          };
        } catch {
          throw new CryptoIntegrityError();
        }
      },
      { ciphertextHexLen: parsed.ct.length }
    );
  }
}

export const cryptoService = new CryptoService();
