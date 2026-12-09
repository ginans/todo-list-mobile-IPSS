import {
  ICloudTaskStore,
  ISyncSummary,
} from '../../core/sync/interfaces/cloud-sync.interface';
import { TaskSyncStatus } from '../../core/task/enums/task-sync-status.enum';
import { ITask } from '../../core/task/interfaces/task.interface';
import { generateCloudPhotoThumbnail } from '../device/camera.service';
import { firestoreSyncService } from '../firebase/firestore-sync.service';
import { perfLogger } from '../debug/perf-logger';
import { TaskStorageAdapter } from '../storage/task-storage.adapter';

export interface MergeTaskListsResult {
  merged: ITask[];
  toPush: ITask[];
  pulledCount: number;
}

const parseIsoTime = (value?: string): number => {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const preserveLocalPhotoUriIfCompatible = (
  remote: ITask,
  local: ITask
): ITask => {
  if (remote.deletedAt || !local.photoUri) {
    return remote;
  }

  const remoteHasPhoto = Boolean(
    remote.photoName || remote.photoSizeKb !== undefined || remote.photoCloudThumb
  );
  if (!remoteHasPhoto) {
    return remote;
  }

  return {
    ...remote,
    photoUri: local.photoUri,
  };
};

/**
 * Fusiona la lista cifrada local con la lista remota de Firestore usando
 * resolución determinista por marca temporal (`updatedAt` - last-write-wins).
 */
export const mergeTaskLists = (
  localTasks: ITask[],
  remoteTasks: ITask[],
  syncedAt: string
): MergeTaskListsResult => {
  const localMap = new Map(localTasks.map((task) => [task.id, task]));
  const remoteMap = new Map(remoteTasks.map((task) => [task.id, task]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  const merged: ITask[] = [];
  const toPush: ITask[] = [];
  let pulledCount = 0;

  allIds.forEach((id) => {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (local && !remote) {
      if (local.syncStatus === TaskSyncStatus.SYNCED && local.deletedAt) {
        return;
      }
      const pendingTask: ITask = {
        ...local,
        syncStatus: TaskSyncStatus.PENDING,
      };
      merged.push(pendingTask);
      toPush.push(pendingTask);
      return;
    }

    if (!local && remote) {
      const imported: ITask = {
        ...remote,
        syncStatus: TaskSyncStatus.SYNCED,
        lastSyncedAt: remote.lastSyncedAt ?? syncedAt,
      };
      merged.push(imported);
      if (!remote.deletedAt) {
        pulledCount += 1;
      }
      return;
    }

    if (local && remote) {
      const localTime = parseIsoTime(local.updatedAt);
      const remoteTime = parseIsoTime(remote.updatedAt);

      if (localTime > remoteTime) {
        const pendingTask: ITask = {
          ...local,
          syncStatus:
            local.syncStatus === TaskSyncStatus.SYNCED
              ? TaskSyncStatus.SYNCED
              : TaskSyncStatus.PENDING,
        };
        merged.push(pendingTask);
        if (pendingTask.syncStatus !== TaskSyncStatus.SYNCED) {
          toPush.push(pendingTask);
        }
        return;
      }

      if (remoteTime > localTime) {
        const resolvedRemote = preserveLocalPhotoUriIfCompatible(remote, local);
        merged.push({
          ...resolvedRemote,
          syncStatus: TaskSyncStatus.SYNCED,
          lastSyncedAt: resolvedRemote.lastSyncedAt ?? syncedAt,
        });
        pulledCount += 1;
        return;
      }

      // Misma marca temporal: si el cambio local aún estaba pendiente de subir, priorizarlo
      if (
        local.syncStatus === TaskSyncStatus.PENDING ||
        local.syncStatus === TaskSyncStatus.ERROR
      ) {
        const pendingTask: ITask = {
          ...local,
          syncStatus: TaskSyncStatus.PENDING,
        };
        merged.push(pendingTask);
        toPush.push(pendingTask);
        return;
      }

      const resolvedSameTime = preserveLocalPhotoUriIfCompatible(remote, local);
      merged.push({
        ...resolvedSameTime,
        syncStatus: TaskSyncStatus.SYNCED,
        lastSyncedAt: resolvedSameTime.lastSyncedAt ?? syncedAt,
      });
    }
  });

  merged.sort((a, b) => parseIsoTime(b.createdAt) - parseIsoTime(a.createdAt));

  return { merged, toPush, pulledCount };
};

export class TaskSyncManager {
  constructor(private readonly cloudStore: ICloudTaskStore = firestoreSyncService) {}

  async syncBidirectional(
    uid: string,
    storageAdapter: TaskStorageAdapter,
    options: { syncPhotoThumbnails: boolean }
  ): Promise<ISyncSummary> {
    return perfLogger.measureAsync('Sync', 'syncBidirectional', async () => {
      const syncedAt = new Date().toISOString();
      const [localTasks, remoteTasks] = await Promise.all([
        storageAdapter.getRawAll(),
        this.cloudStore.fetchAllTasks(uid),
      ]);

      const { merged, toPush, pulledCount } = mergeTaskLists(
        localTasks,
        remoteTasks,
        syncedAt
      );

      const updatedMerged = [...merged];
      let pushedCount = 0;

      for (const candidate of toPush) {
        let taskToUpload = candidate;

        if (
          options.syncPhotoThumbnails &&
          !taskToUpload.deletedAt &&
          taskToUpload.photoUri &&
          !taskToUpload.photoCloudThumb
        ) {
          const thumb = await generateCloudPhotoThumbnail(taskToUpload.photoUri);
          if (thumb) {
            taskToUpload = { ...taskToUpload, photoCloudThumb: thumb };
          }
        }

        const idx = updatedMerged.findIndex((item) => item.id === taskToUpload.id);

        try {
          await this.cloudStore.upsertTask(uid, taskToUpload, {
            includePhotoThumb: options.syncPhotoThumbnails,
          });
          pushedCount += 1;
          if (idx !== -1) {
            updatedMerged[idx] = {
              ...taskToUpload,
              syncStatus: TaskSyncStatus.SYNCED,
              lastSyncedAt: syncedAt,
            };
          }
        } catch {
          if (idx !== -1) {
            updatedMerged[idx] = {
              ...taskToUpload,
              syncStatus: TaskSyncStatus.ERROR,
            };
          }
        }
      }

      await storageAdapter.replaceAll(updatedMerged);

      const activeCount = updatedMerged.filter((t) => !t.deletedAt).length;
      return {
        pulled: pulledCount,
        pushed: pushedCount,
        total: activeCount,
        syncedAt,
      };
    });
  }

  async pushSingleTask(
    uid: string,
    task: ITask,
    storageAdapter: TaskStorageAdapter,
    options: { syncPhotoThumbnails: boolean }
  ): Promise<ITask> {
    return perfLogger.measureAsync('Sync', 'pushSingleTask', async () => {
      let taskToUpload = task;

      if (
        options.syncPhotoThumbnails &&
        !taskToUpload.deletedAt &&
        taskToUpload.photoUri &&
        !taskToUpload.photoCloudThumb
      ) {
        const thumb = await generateCloudPhotoThumbnail(taskToUpload.photoUri);
        if (thumb) {
          taskToUpload = { ...taskToUpload, photoCloudThumb: thumb };
        }
      }

      const syncedAt = new Date().toISOString();

      try {
        await this.cloudStore.upsertTask(uid, taskToUpload, {
          includePhotoThumb: options.syncPhotoThumbnails,
        });

        const syncedTask: ITask = {
          ...taskToUpload,
          syncStatus: TaskSyncStatus.SYNCED,
          lastSyncedAt: syncedAt,
        };
        const all = await storageAdapter.getRawAll();
        await storageAdapter.replaceAll(
          all.map((item) => (item.id === syncedTask.id ? syncedTask : item))
        );
        return syncedTask;
      } catch {
        const failedTask: ITask = {
          ...taskToUpload,
          syncStatus: TaskSyncStatus.ERROR,
        };
        const all = await storageAdapter.getRawAll();
        await storageAdapter.replaceAll(
          all.map((item) => (item.id === failedTask.id ? failedTask : item))
        );
        return failedTask;
      }
    });
  }

  async applyRemoteSnapshot(
    remoteTasks: ITask[],
    storageAdapter: TaskStorageAdapter
  ): Promise<ITask[]> {
    const syncedAt = new Date().toISOString();
    const localTasks = await storageAdapter.getRawAll();
    const { merged } = mergeTaskLists(localTasks, remoteTasks, syncedAt);
    await storageAdapter.replaceAll(merged);
    return merged.filter((t) => !t.deletedAt);
  }
}

export const taskSyncManager = new TaskSyncManager();
