import crypto from 'node:crypto';
import { Platform } from 'react-native';
import { ICloudTaskStore } from '../core/sync/interfaces/cloud-sync.interface';
import { TaskPriority } from '../core/task/enums/task-priority.enum';
import { TaskStatus } from '../core/task/enums/task-status.enum';
import { TaskSyncStatus } from '../core/task/enums/task-sync-status.enum';
import { ITask } from '../core/task/interfaces/task.interface';
import { generateCloudPhotoThumbnail } from '../infra/device/camera.service';
import {
  deserializeTaskFromCloud,
  serializeTaskForCloud,
} from '../infra/firebase/firestore-sync.service';
import { cryptoService } from '../infra/security/crypto.service';
import { TaskStorageAdapter } from '../infra/storage/task-storage.adapter';
import { TaskSyncManager, mergeTaskLists } from '../infra/sync/task-sync.manager';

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

jest.mock('../infra/device/camera.service', () => ({
  deletePersistedPhoto: jest.fn(() => Promise.resolve()),
  generateCloudPhotoThumbnail: jest.fn(() =>
    Promise.resolve('data:image/jpeg;base64,thumbBase64')
  ),
}));

jest.mock('../infra/device/location.service', () => ({
  isValidCoordinates: (lat: number, lng: number) =>
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    !(lat === 0 && lng === 0) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180,
}));

jest.mock('../infra/firebase/firebase.config', () => ({
  getFirebaseFirestore: jest.fn(() => null),
}));

const buildTask = (overrides: Partial<ITask> = {}): ITask => ({
  id: 'task-1',
  userId: 'local-u1',
  title: 'Comprar café',
  description: 'En grano entero',
  status: TaskStatus.PENDING,
  priority: TaskPriority.MEDIUM,
  createdAt: '2026-12-09T10:00:00.000Z',
  updatedAt: '2026-12-09T10:00:00.000Z',
  syncStatus: TaskSyncStatus.PENDING,
  ...overrides,
});

describe('TaskSyncManager & Firestore Serialization — Sincronización Real Multi-Dispositivo', () => {
  beforeEach(() => {
    mockAsyncStore.clear();
    mockSecureStore.clear();
    cryptoService.resetCachedKey();
    (Platform as { OS: string }).OS = 'android';
    jest.clearAllMocks();
  });

  describe('Serialización y sanitización en FirestoreSyncService', () => {
    it('debería omitir undefined, excluir siempre photoUri local y respetar includePhotoThumb', () => {
      const task = buildTask({
        title: '<script>x</script>Estudiar Expo',
        photoUri: 'file:///data/user/0/app/files/task-photos/privada.jpg',
        photoName: 'privada.jpg',
        photoSizeKb: 140,
        photoCloudThumb: 'data:image/jpeg;base64,thumb123',
        location: {
          latitude: -33.4489,
          longitude: -70.6693,
          accuracy: 12,
          capturedAt: '2026-12-09T10:00:00.000Z',
        },
      });

      const withThumb = serializeTaskForCloud(task, 'uid-cloud', true, '2026-12-09T10:05:00.000Z');
      expect('photoUri' in withThumb).toBe(false);
      expect(withThumb.title).toBe('Estudiar Expo');
      expect(withThumb.photoCloudThumb).toBe('data:image/jpeg;base64,thumb123');
      expect(withThumb.location).toBeDefined();
      expect('address' in withThumb.location!).toBe(false);

      const withoutThumb = serializeTaskForCloud(task, 'uid-cloud', false);
      expect(withoutThumb.photoCloudThumb).toBeUndefined();
    });

    it('debería deserializar documentos remotos sanitizando texto y rechazando payloads sin título', () => {
      expect(deserializeTaskFromCloud('doc-empty', { title: '   ' })).toBeNull();

      const parsed = deserializeTaskFromCloud('doc-1', {
        userId: 'uid-cloud',
        title: '<b>Sincronizada</b>',
        description: '<script>bad()</script>Detalle limpio',
        status: TaskStatus.COMPLETED,
        priority: TaskPriority.HIGH,
        photoCloudThumb: 'data:image/jpeg;base64,abc',
        location: {
          latitude: -33.45,
          longitude: -70.66,
          accuracy: 15,
          address: '<img src=x>Santiago',
          capturedAt: '2026-12-09T11:00:00.000Z',
        },
        createdAt: '2026-12-09T10:00:00.000Z',
        updatedAt: '2026-12-09T11:00:00.000Z',
      });

      expect(parsed).not.toBeNull();
      expect(parsed?.title).toBe('Sincronizada');
      expect(parsed?.description).toBe('Detalle limpio');
      expect(parsed?.location?.address).toBe('Santiago');
      expect(parsed?.syncStatus).toBe(TaskSyncStatus.SYNCED);
    });
  });

  describe('Fusión determinista mergeTaskLists (importación + last-write-wins)', () => {
    it('debería importar tareas nuevas desde la nube, preservar photoUri local y propagar tombstones', () => {
      const localTasks: ITask[] = [
        buildTask({
          id: 't-local-only',
          title: 'Creada offline',
          updatedAt: '2026-12-09T10:05:00.000Z',
          syncStatus: TaskSyncStatus.PENDING,
        }),
        buildTask({
          id: 't-conflict',
          title: 'Versión antigua local',
          photoUri: 'file:///local/photo.jpg',
          photoName: 'photo.jpg',
          updatedAt: '2026-12-09T10:00:00.000Z',
          syncStatus: TaskSyncStatus.SYNCED,
        }),
        buildTask({
          id: 't-deleted-local',
          title: 'Borrada offline',
          deletedAt: '2026-12-09T12:00:00.000Z',
          updatedAt: '2026-12-09T12:00:00.000Z',
          syncStatus: TaskSyncStatus.PENDING,
        }),
      ];

      const remoteTasks: ITask[] = [
        buildTask({
          id: 't-remote-only',
          title: 'Creada en otro dispositivo',
          updatedAt: '2026-12-09T10:10:00.000Z',
          syncStatus: TaskSyncStatus.SYNCED,
        }),
        buildTask({
          id: 't-conflict',
          title: 'Actualizada en otro dispositivo',
          photoName: 'photo.jpg',
          photoCloudThumb: 'data:image/jpeg;base64,cloud',
          updatedAt: '2026-12-09T11:00:00.000Z',
          syncStatus: TaskSyncStatus.SYNCED,
        }),
        buildTask({
          id: 't-deleted-local',
          title: 'Borrada offline',
          updatedAt: '2026-12-09T09:00:00.000Z',
          syncStatus: TaskSyncStatus.SYNCED,
        }),
      ];

      const result = mergeTaskLists(localTasks, remoteTasks, '2026-12-09T12:05:00.000Z');

      expect(result.pulledCount).toBe(2);
      expect(result.toPush.map((t) => t.id).sort()).toEqual([
        't-deleted-local',
        't-local-only',
      ]);

      const conflictWinner = result.merged.find((t) => t.id === 't-conflict');
      expect(conflictWinner?.title).toBe('Actualizada en otro dispositivo');
      expect(conflictWinner?.photoUri).toBe('file:///local/photo.jpg');
      expect(conflictWinner?.syncStatus).toBe(TaskSyncStatus.SYNCED);

      const imported = result.merged.find((t) => t.id === 't-remote-only');
      expect(imported?.syncStatus).toBe(TaskSyncStatus.SYNCED);
    });
  });

  describe('TaskSyncManager — Flujo Offline-First y Tiempo Real', () => {
    it('debería sincronizar pendientes, generar miniatura privada e importar tareas remotas al reconectar', async () => {
      const storage = new TaskStorageAdapter('profile-1');
      await storage.create({
        id: 't-offline',
        title: 'Tarea creada sin red',
        priority: TaskPriority.HIGH,
        photoUri: 'file:///app/documents/task-photos/foto.jpg',
        photoName: 'foto.jpg',
        photoSizeKb: 120,
        syncStatus: TaskSyncStatus.PENDING,
      });

      const remoteStore: ITask[] = [
        buildTask({
          id: 't-from-device-b',
          title: 'Tarea desde Android 12',
          syncStatus: TaskSyncStatus.SYNCED,
        }),
      ];

      const mockCloudStore: ICloudTaskStore = {
        fetchAllTasks: jest.fn(async () => remoteStore),
        upsertTask: jest.fn(async (_uid, task) => {
          remoteStore.push(task);
        }),
        subscribeToTasks: jest.fn(() => jest.fn()),
      };

      const manager = new TaskSyncManager(mockCloudStore);
      const summary = await manager.syncBidirectional('uid-usertest', storage, {
        syncPhotoThumbnails: true,
      });

      expect(summary.pulled).toBe(1);
      expect(summary.pushed).toBe(1);
      expect(summary.total).toBe(2);
      expect(generateCloudPhotoThumbnail).toHaveBeenCalledWith(
        'file:///app/documents/task-photos/foto.jpg'
      );
      expect(mockCloudStore.upsertTask).toHaveBeenCalledTimes(1);

      const storedTasks = await storage.getAll();
      expect(storedTasks).toHaveLength(2);
      expect(storedTasks.every((t) => t.syncStatus === TaskSyncStatus.SYNCED)).toBe(true);
    });

    it('debería marcar estado ERROR si falla la subida y reintentar con éxito después', async () => {
      const storage = new TaskStorageAdapter('profile-retry');
      const created = await storage.create({
        title: 'Tarea con falla de red',
        priority: TaskPriority.MEDIUM,
        syncStatus: TaskSyncStatus.PENDING,
      });

      const mockCloudStore: ICloudTaskStore = {
        fetchAllTasks: jest.fn(async () => []),
        upsertTask: jest
          .fn()
          .mockRejectedValueOnce(new Error('Network timeout'))
          .mockResolvedValueOnce(undefined),
        subscribeToTasks: jest.fn(() => jest.fn()),
      };

      const manager = new TaskSyncManager(mockCloudStore);

      const failedResult = await manager.pushSingleTask('uid-usertest', created, storage, {
        syncPhotoThumbnails: false,
      });
      expect(failedResult.syncStatus).toBe(TaskSyncStatus.ERROR);

      const retrySummary = await manager.syncBidirectional('uid-usertest', storage, {
        syncPhotoThumbnails: false,
      });
      expect(retrySummary.pushed).toBe(1);
      const afterRetry = await storage.getById(created.id);
      expect(afterRetry?.syncStatus).toBe(TaskSyncStatus.SYNCED);
    });

    it('debería aplicar actualizaciones en tiempo real de onSnapshot ocultando tombstones eliminadas', async () => {
      const storage = new TaskStorageAdapter('profile-rt');
      await storage.create({
        id: 't-keep',
        title: 'Mantener',
        syncStatus: TaskSyncStatus.SYNCED,
      });
      await storage.create({
        id: 't-removed-remotely',
        title: 'Será borrada desde otro emulador',
        syncStatus: TaskSyncStatus.SYNCED,
      });

      const mockCloudStore: ICloudTaskStore = {
        fetchAllTasks: jest.fn(async () => []),
        upsertTask: jest.fn(async () => undefined),
        subscribeToTasks: jest.fn(() => jest.fn()),
      };
      const manager = new TaskSyncManager(mockCloudStore);

      const visible = await manager.applyRemoteSnapshot(
        [
          buildTask({
            id: 't-keep',
            title: 'Mantener',
            syncStatus: TaskSyncStatus.SYNCED,
          }),
          buildTask({
            id: 't-removed-remotely',
            title: 'Será borrada desde otro emulador',
            deletedAt: '2099-01-01T00:00:00.000Z',
            updatedAt: '2099-01-01T00:00:00.000Z',
            syncStatus: TaskSyncStatus.SYNCED,
          }),
          buildTask({
            id: 't-new-live',
            title: 'Llegó en vivo',
            syncStatus: TaskSyncStatus.SYNCED,
          }),
        ],
        storage
      );

      expect(visible.map((t) => t.id)).toContain('t-keep');
      expect(visible.map((t) => t.id)).toContain('t-new-live');
      expect(visible.map((t) => t.id)).not.toContain('t-removed-remotely');
    });
  });
});
