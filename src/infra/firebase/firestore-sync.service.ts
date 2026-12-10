import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { TaskPriority } from '../../core/task/enums/task-priority.enum';
import { TaskStatus } from '../../core/task/enums/task-status.enum';
import { TaskSyncStatus } from '../../core/task/enums/task-sync-status.enum';
import { ITaskLocation } from '../../core/task/interfaces/task-location.interface';
import { ITask } from '../../core/task/interfaces/task.interface';
import { ICloudTaskStore } from '../../core/sync/interfaces/cloud-sync.interface';
import { APP_MESSAGES } from '../../constants/messages.constants';
import { isValidCoordinates } from '../device/location.service';
import { sanitizeText } from '../security/security-validator';
import { getFirebaseFirestore } from './firebase.config';

export interface CloudSerializedTask {
  id: string;
  userId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  createdAt: string;
  updatedAt: string;
  lastSyncedAt: string;
  photoName?: string;
  photoSizeKb?: number;
  photoCloudThumb?: string;
  location?: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    capturedAt: string;
    address?: string;
  };
  deletedAt?: string;
}

const isTaskStatus = (value: unknown): value is TaskStatus =>
  value === TaskStatus.PENDING || value === TaskStatus.COMPLETED;

const isTaskPriority = (value: unknown): value is TaskPriority =>
  value === TaskPriority.LOW ||
  value === TaskPriority.MEDIUM ||
  value === TaskPriority.HIGH;

/**
 * Serializa una tarea para Firestore omitiendo valores undefined y excluyendo
 * siempre la ruta física local `photoUri` para preservar la privacidad del dispositivo.
 */
export const serializeTaskForCloud = (
  task: ITask,
  uid: string,
  includePhotoThumb: boolean,
  syncedAt: string = new Date().toISOString()
): CloudSerializedTask => {
  const payload: CloudSerializedTask = {
    id: task.id,
    userId: uid,
    title: sanitizeText(task.title, { maxLength: 60 }),
    description: task.description
      ? sanitizeText(task.description, { maxLength: 200, allowNewlines: true })
      : '',
    status: task.status,
    priority: task.priority,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    lastSyncedAt: syncedAt,
  };

  if (!task.deletedAt) {
    if (task.photoName) {
      payload.photoName = sanitizeText(task.photoName, { maxLength: 120 });
    }
    if (typeof task.photoSizeKb === 'number') {
      payload.photoSizeKb = task.photoSizeKb;
    }
    if (includePhotoThumb && task.photoCloudThumb) {
      payload.photoCloudThumb = task.photoCloudThumb;
    }
    if (task.location && isValidCoordinates(task.location.latitude, task.location.longitude)) {
      payload.location = {
        latitude: task.location.latitude,
        longitude: task.location.longitude,
        accuracy:
          typeof task.location.accuracy === 'number' ? task.location.accuracy : null,
        capturedAt: task.location.capturedAt || task.updatedAt,
        ...(task.location.address
          ? { address: sanitizeText(task.location.address, { maxLength: 160 }) }
          : {}),
      };
    }
  } else {
    payload.deletedAt = task.deletedAt;
  }

  return payload;
};

/**
 * Deserializa y sanitiza un documento de Firestore validando su estructura mínima.
 */
export const deserializeTaskFromCloud = (
  docId: string,
  data: Record<string, unknown>
): ITask | null => {
  if (typeof data.title !== 'string' || !data.title.trim()) {
    return null;
  }

  const rawLocation = data.location as Record<string, unknown> | undefined;
  let parsedLocation: ITaskLocation | undefined;

  if (
    rawLocation &&
    typeof rawLocation.latitude === 'number' &&
    typeof rawLocation.longitude === 'number' &&
    isValidCoordinates(rawLocation.latitude, rawLocation.longitude)
  ) {
    parsedLocation = {
      latitude: rawLocation.latitude,
      longitude: rawLocation.longitude,
      accuracy: typeof rawLocation.accuracy === 'number' ? rawLocation.accuracy : null,
      capturedAt:
        typeof rawLocation.capturedAt === 'string'
          ? rawLocation.capturedAt
          : new Date().toISOString(),
      ...(typeof rawLocation.address === 'string' && rawLocation.address.trim()
        ? { address: sanitizeText(rawLocation.address, { maxLength: 160 }) }
        : {}),
    };
  }

  const now = new Date().toISOString();
  const cloudThumb =
    typeof data.photoCloudThumb === 'string' &&
    data.photoCloudThumb.startsWith('data:image/jpeg;base64,')
      ? data.photoCloudThumb
      : undefined;

  return {
    id: typeof data.id === 'string' && data.id.trim() ? data.id : docId,
    userId: typeof data.userId === 'string' ? data.userId : undefined,
    title: sanitizeText(data.title, { maxLength: 60 }),
    description:
      typeof data.description === 'string'
        ? sanitizeText(data.description, { maxLength: 200, allowNewlines: true })
        : '',
    status: isTaskStatus(data.status) ? data.status : TaskStatus.PENDING,
    priority: isTaskPriority(data.priority) ? data.priority : TaskPriority.MEDIUM,
    ...(typeof data.photoName === 'string' && data.photoName.trim()
      ? { photoName: sanitizeText(data.photoName, { maxLength: 120 }) }
      : {}),
    ...(typeof data.photoSizeKb === 'number' ? { photoSizeKb: data.photoSizeKb } : {}),
    ...(cloudThumb ? { photoCloudThumb: cloudThumb } : {}),
    ...(parsedLocation ? { location: parsedLocation } : {}),
    syncStatus: TaskSyncStatus.SYNCED,
    lastSyncedAt:
      typeof data.lastSyncedAt === 'string' ? data.lastSyncedAt : now,
    ...(typeof data.deletedAt === 'string' ? { deletedAt: data.deletedAt } : {}),
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : now,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : now,
  };
};

export class FirestoreSyncService implements ICloudTaskStore {
  private getTasksCollection(uid: string) {
    const firestore = getFirebaseFirestore();
    if (!firestore) {
      throw new Error(APP_MESSAGES.CLOUD.FIREBASE_NOT_CONFIGURED);
    }
    return collection(firestore, 'users', uid, 'tasks');
  }

  async fetchAllTasks(uid: string): Promise<ITask[]> {
    const tasksCollection = this.getTasksCollection(uid);
    const snapshot = await getDocs(tasksCollection);
    const items: ITask[] = [];
    snapshot.forEach((docSnap) => {
      const parsed = deserializeTaskFromCloud(
        docSnap.id,
        docSnap.data() as Record<string, unknown>
      );
      if (parsed) {
        items.push(parsed);
      }
    });
    return items;
  }

  async upsertTask(
    uid: string,
    task: ITask,
    options?: { includePhotoThumb?: boolean }
  ): Promise<void> {
    const firestore = getFirebaseFirestore();
    if (!firestore) {
      throw new Error(APP_MESSAGES.CLOUD.FIREBASE_NOT_CONFIGURED);
    }

    const taskRef = doc(firestore, 'users', uid, 'tasks', task.id);
    const payload = serializeTaskForCloud(
      task,
      uid,
      Boolean(options?.includePhotoThumb)
    );
    await setDoc(taskRef, payload, { merge: true });
  }

  subscribeToTasks(
    uid: string,
    onTasks: (tasks: ITask[]) => void,
    onError: (error: Error) => void
  ): () => void {
    const tasksCollection = this.getTasksCollection(uid);
    return onSnapshot(
      tasksCollection,
      (snapshot) => {
        const items: ITask[] = [];
        snapshot.forEach((docSnap) => {
          const parsed = deserializeTaskFromCloud(
            docSnap.id,
            docSnap.data() as Record<string, unknown>
          );
          if (parsed) {
            items.push(parsed);
          }
        });
        onTasks(items);
      },
      (err) => {
        onError(err instanceof Error ? err : new Error(APP_MESSAGES.CLOUD.SYNC_ERROR));
      }
    );
  }
}

export const firestoreSyncService = new FirestoreSyncService();
