import AsyncStorage from '@react-native-async-storage/async-storage';
import { ITask } from '../../core/task/interfaces/task.interface';
import { ITaskRepository } from '../../core/task/interfaces/task-repository.interface';
import { CreateTaskInput } from '../../core/task/types/create-task.type';
import { UpdateTaskInput } from '../../core/task/types/update-task.type';
import { TaskPriority } from '../../core/task/enums/task-priority.enum';
import { TaskStatus } from '../../core/task/enums/task-status.enum';
import { TaskSyncStatus } from '../../core/task/enums/task-sync-status.enum';
import { deletePersistedPhoto } from '../device/camera.service';
import { CryptoIntegrityError, cryptoService } from '../security/crypto.service';
import { sanitizeText } from '../security/security-validator';
import { APP_MESSAGES } from '../../constants/messages.constants';

export const TASKS_STORAGE_BASE_KEY = '@todo_tasks_v2';

export class TaskStorageAdapter implements ITaskRepository {
  private inMemoryTasks: ITask[] | null = null;
  private readonly storageKey: string;
  private readonly userId?: string;

  constructor(userId?: string) {
    this.userId = userId;
    this.storageKey = userId ? `${TASKS_STORAGE_BASE_KEY}_${userId}` : TASKS_STORAGE_BASE_KEY;
  }

  getStorageKey(): string {
    return this.storageKey;
  }

  private async loadFromStorage(): Promise<ITask[]> {
    if (this.inMemoryTasks) {
      return this.inMemoryTasks;
    }

    let stored: string | null = null;
    try {
      stored = await AsyncStorage.getItem(this.storageKey);
    } catch {
      this.inMemoryTasks = [];
      return [];
    }

    if (!stored) {
      this.inMemoryTasks = [];
      return [];
    }

    const { data, wasLegacyPlaintext } = await cryptoService.decryptJson<ITask[]>(
      stored,
      this.storageKey
    );

    if (!Array.isArray(data)) {
      throw new CryptoIntegrityError();
    }

    this.inMemoryTasks = data;

    // Migración transparente: si existían tareas en texto plano de Unidad 2,
    // se reescriben cifradas con AES-256-GCM en la primera lectura.
    if (wasLegacyPlaintext) {
      try {
        await this.saveToStorage(data);
      } catch {
        // Conservar datos leídos en memoria aunque falle la reescritura diferida
      }
    }

    return this.inMemoryTasks;
  }

  private async saveToStorage(tasks: ITask[]): Promise<void> {
    try {
      const encryptedPayload = await cryptoService.encryptJson(tasks, this.storageKey);
      await AsyncStorage.setItem(this.storageKey, encryptedPayload);
      this.inMemoryTasks = tasks;
    } catch {
      throw new Error(APP_MESSAGES.TASKS.STORAGE_SAVE_ERROR);
    }
  }

  async getAll(): Promise<ITask[]> {
    const tasks = await this.loadFromStorage();
    return tasks.filter((t) => !t.deletedAt).map((t) => ({ ...t }));
  }

  async getRawAll(): Promise<ITask[]> {
    const tasks = await this.loadFromStorage();
    return tasks.map((t) => ({ ...t }));
  }

  async replaceAll(tasks: ITask[]): Promise<void> {
    await this.saveToStorage([...tasks]);
  }

  async getById(id: string): Promise<ITask | null> {
    const tasks = await this.loadFromStorage();
    const found = tasks.find((t) => t.id === id && !t.deletedAt);
    return found ? { ...found } : null;
  }

  async create(input: CreateTaskInput): Promise<ITask> {
    const tasks = await this.loadFromStorage();

    const now = new Date().toISOString();
    const sanitizedTitle = sanitizeText(input.title, { maxLength: 60 });
    const sanitizedDescription = input.description
      ? sanitizeText(input.description, { maxLength: 200, allowNewlines: true })
      : '';

    const newTask: ITask = {
      id: input.id ?? `task-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      userId: input.userId ?? this.userId,
      title: sanitizedTitle,
      description: sanitizedDescription,
      status: input.status || TaskStatus.PENDING,
      priority: input.priority || TaskPriority.MEDIUM,
      ...(input.photoUri ? { photoUri: input.photoUri } : {}),
      ...(input.photoName ? { photoName: input.photoName } : {}),
      ...(input.photoSizeKb !== undefined ? { photoSizeKb: input.photoSizeKb } : {}),
      ...(input.photoCloudThumb ? { photoCloudThumb: input.photoCloudThumb } : {}),
      ...(input.location ? { location: input.location } : {}),
      syncStatus: input.syncStatus ?? TaskSyncStatus.LOCAL,
      createdAt: now,
      updatedAt: now,
    };

    const updatedTasks = [newTask, ...tasks];
    await this.saveToStorage(updatedTasks);
    return newTask;
  }

  async update(id: string, input: UpdateTaskInput): Promise<ITask> {
    const tasks = await this.loadFromStorage();

    const index = tasks.findIndex((t) => t.id === id);
    if (index === -1) {
      throw new Error(APP_MESSAGES.TASKS.NOT_FOUND(id));
    }

    const existing = tasks[index];
    const previousPhotoUri = existing.photoUri;

    const updated: ITask = {
      ...existing,
      ...(input.title !== undefined && {
        title: sanitizeText(input.title, { maxLength: 60 }),
      }),
      ...(input.description !== undefined && {
        description: sanitizeText(input.description, {
          maxLength: 200,
          allowNewlines: true,
        }),
      }),
      ...(input.status !== undefined && { status: input.status }),
      ...(input.priority !== undefined && { priority: input.priority }),
      ...(input.syncStatus !== undefined && { syncStatus: input.syncStatus }),
      updatedAt: new Date().toISOString(),
    };

    if (input.lastSyncedAt === null) {
      delete updated.lastSyncedAt;
    } else if (input.lastSyncedAt !== undefined) {
      updated.lastSyncedAt = input.lastSyncedAt;
    }

    if (input.photoUri === null) {
      delete updated.photoUri;
      delete updated.photoName;
      delete updated.photoSizeKb;
      delete updated.photoCloudThumb;
    } else if (input.photoUri !== undefined) {
      updated.photoUri = input.photoUri;
      if (input.photoName !== undefined && input.photoName !== null) {
        updated.photoName = input.photoName;
      }
      if (input.photoSizeKb !== undefined && input.photoSizeKb !== null) {
        updated.photoSizeKb = input.photoSizeKb;
      }
      if (input.photoUri !== previousPhotoUri && input.photoCloudThumb === undefined) {
        delete updated.photoCloudThumb;
      }
    }

    if (input.photoCloudThumb === null) {
      delete updated.photoCloudThumb;
    } else if (input.photoCloudThumb !== undefined) {
      updated.photoCloudThumb = input.photoCloudThumb;
    }

    if (input.location === null) {
      delete updated.location;
    } else if (input.location !== undefined) {
      updated.location = input.location;
    }

    const nextTasks = [...tasks];
    nextTasks[index] = updated;
    await this.saveToStorage(nextTasks);

    if (previousPhotoUri && previousPhotoUri !== updated.photoUri) {
      await deletePersistedPhoto(previousPhotoUri);
    }

    return updated;
  }

  async delete(id: string): Promise<boolean> {
    const tasks = await this.loadFromStorage();

    const target = tasks.find((t) => t.id === id);
    if (!target) {
      return false;
    }

    const filtered = tasks.filter((t) => t.id !== id);
    await this.saveToStorage(filtered);

    if (target.photoUri) {
      await deletePersistedPhoto(target.photoUri);
    }

    return true;
  }

  async markDeleted(id: string): Promise<ITask | null> {
    const tasks = await this.loadFromStorage();
    const index = tasks.findIndex((t) => t.id === id);
    if (index === -1) {
      return null;
    }

    const existing = tasks[index];
    const previousPhotoUri = existing.photoUri;
    const now = new Date().toISOString();

    const tombstone: ITask = {
      ...existing,
      deletedAt: now,
      updatedAt: now,
      syncStatus: TaskSyncStatus.PENDING,
    };

    delete tombstone.photoUri;
    delete tombstone.photoCloudThumb;

    const nextTasks = [...tasks];
    nextTasks[index] = tombstone;
    await this.saveToStorage(nextTasks);

    if (previousPhotoUri) {
      await deletePersistedPhoto(previousPhotoUri);
    }

    return tombstone;
  }
}
