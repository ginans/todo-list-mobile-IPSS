import crypto from 'node:crypto';
import { TaskPriority } from '../core/task/enums/task-priority.enum';
import { ITask } from '../core/task/interfaces/task.interface';
import { formatTaskDate } from '../components/tasks/TaskItem';
import { PerfLogger } from '../infra/debug/perf-logger';
import { cryptoService } from '../infra/security/crypto.service';
import { TaskStorageAdapter } from '../infra/storage/task-storage.adapter';

const mockAsyncStore = new Map<string, string>();
const mockSecureStore = new Map<string, string>();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  StyleSheet: { create: <T extends Record<string, unknown>>(s: T) => s },
  Image: 'Image',
  Text: 'Text',
  View: 'View',
  Pressable: 'Pressable',
}));

jest.mock('react-native-paper', () => ({
  MD3LightTheme: { colors: {} },
  IconButton: 'IconButton',
  Card: 'Card',
  Chip: 'Chip',
}));

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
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

jest.mock('../infra/device/camera.service', () => ({
  deletePersistedPhoto: jest.fn(() => Promise.resolve()),
}));

jest.mock('../infra/device/location.service', () => ({
  formatCoordinates: (lat: number, lng: number) => `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
}));

describe('Depuración y Optimización de Rendimiento (Fase 4)', () => {
  beforeEach(() => {
    mockAsyncStore.clear();
    mockSecureStore.clear();
    cryptoService.resetCachedKey();
    jest.clearAllMocks();
  });

  it('PerfLogger debería medir operaciones async, respetar el límite de ring buffer (50) y desactivarse en producción', async () => {
    const logger = new PerfLogger();
    logger.setEnabled(false);
    const passthrough = await logger.measureAsync('Crypto', 'noop', async () => 42);
    expect(passthrough).toBe(42);
    expect(logger.getSamples()).toHaveLength(0);

    logger.setEnabled(true);
    for (let i = 0; i < 60; i += 1) {
      await logger.measureAsync('Render', `sample-${i}`, async () => i, { index: i });
    }

    const samples = logger.getSamples();
    expect(samples).toHaveLength(50);
    expect(samples[0].label).toBe('sample-10');
    expect(samples[49].label).toBe('sample-59');
    expect(typeof samples[49].durationMs).toBe('number');

    logger.clearSamples();
    expect(logger.getSamples()).toHaveLength(0);
  });

  it('formatTaskDate debería formatear fechas válidas con Intl.DateTimeFormat reutilizado y mejorar el rendimiento respecto a toLocaleDateString inline', () => {
    const validIso = '2026-12-09T18:00:00.000Z';
    expect(formatTaskDate(validIso).length).toBeGreaterThan(0);
    expect(formatTaskDate('fecha-invalida')).toBe('');

    const iterations = 1000;
    const inlineStart = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      new Date(validIso).toLocaleDateString('es-CL', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    const inlineMs = performance.now() - inlineStart;

    const cachedStart = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      formatTaskDate(validIso);
    }
    const cachedMs = performance.now() - cachedStart;

    console.info(
      `[Benchmark] 1000 formateos de fecha — inline: ${inlineMs.toFixed(2)} ms | Intl cacheado: ${cachedMs.toFixed(2)} ms`
    );
    expect(cachedMs).toBeLessThan(inlineMs);
  });

  it('debería cifrar y descifrar un lote de 100 tareas con coordenadas GPS en menos de 1000 ms', async () => {
    const writer = new TaskStorageAdapter('perf-user');
    const now = new Date().toISOString();
    const bulkTasks: ITask[] = Array.from({ length: 100 }, (_, i) => ({
      id: `task-bulk-${i}`,
      userId: 'perf-user',
      title: `Tarea de prueba de rendimiento #${i + 1}`,
      description: `Descripción detallada para validar el cifrado AES-256-GCM en lote ${i + 1}`,
      status: 'PENDING' as ITask['status'],
      priority: TaskPriority.MEDIUM,
      location: {
        latitude: -33.4489 + i * 0.0001,
        longitude: -70.6693 - i * 0.0001,
        accuracy: 10,
        address: `Avenida Libertador ${100 + i}, Santiago`,
        capturedAt: now,
      },
      createdAt: now,
      updatedAt: now,
    }));

    const encryptStart = performance.now();
    await writer.replaceAll(bulkTasks);
    const encryptMs = performance.now() - encryptStart;

    const reader = new TaskStorageAdapter('perf-user');
    const decryptStart = performance.now();
    const loaded = await reader.getAll();
    const decryptMs = performance.now() - decryptStart;

    console.info(
      `[Benchmark] 100 tareas AES-256-GCM — cifrado+guardado: ${encryptMs.toFixed(2)} ms | lectura+descifrado: ${decryptMs.toFixed(2)} ms`
    );

    expect(loaded).toHaveLength(100);
    expect(loaded[99].location?.address).toBe('Avenida Libertador 199, Santiago');
    expect(encryptMs + decryptMs).toBeLessThan(1000);
  });
});
