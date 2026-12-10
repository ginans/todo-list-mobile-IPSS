import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ITask } from '../core/task/interfaces/task.interface';
import { TaskStatus } from '../core/task/enums/task-status.enum';
import { TaskSyncStatus } from '../core/task/enums/task-sync-status.enum';
import { TaskFilterType } from '../core/task/interfaces/task-filter.interface';
import {
  ICloudUser,
  ISyncSummary,
} from '../core/sync/interfaces/cloud-sync.interface';
import { CreateTaskInput } from '../core/task/types/create-task.type';
import { UpdateTaskInput } from '../core/task/types/update-task.type';
import { TaskAdapterFactory } from '../infra/api/factories/task-adapter.factory';
import { firestoreSyncService } from '../infra/firebase/firestore-sync.service';
import { TaskStorageAdapter } from '../infra/storage/task-storage.adapter';
import { taskSyncManager } from '../infra/sync/task-sync.manager';
import { APP_MESSAGES } from '../constants/messages.constants';

export interface UseTasksCloudOptions {
  cloudUser: ICloudUser | null;
  isOnline: boolean;
  syncPhotoThumbnails: boolean;
}

export const useTasks = (userId?: string, cloudOptions?: UseTasksCloudOptions) => {
  const [tasks, setTasks] = useState<ITask[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isActionLoading, setIsActionLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TaskFilterType>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingTombstoneCount, setPendingTombstoneCount] = useState<number>(0);

  const cloudUser = cloudOptions?.cloudUser ?? null;
  const isOnline = cloudOptions?.isOnline ?? true;
  const syncPhotoThumbnails = cloudOptions?.syncPhotoThumbnails ?? true;
  const isSyncingRef = useRef<boolean>(false);
  const tasksRef = useRef<ITask[]>(tasks);
  tasksRef.current = tasks;

  const repository = useMemo(
    () => (userId ? TaskAdapterFactory.getRepository(userId) : null),
    [userId]
  );

  const refreshPendingTombstones = useCallback(async () => {
    if (!(repository instanceof TaskStorageAdapter)) {
      setPendingTombstoneCount(0);
      return;
    }
    try {
      const raw = await repository.getRawAll();
      const count = raw.filter(
        (t) =>
          Boolean(t.deletedAt) &&
          (t.syncStatus === TaskSyncStatus.PENDING ||
            t.syncStatus === TaskSyncStatus.ERROR)
      ).length;
      setPendingTombstoneCount(count);
    } catch {
      setPendingTombstoneCount(0);
    }
  }, [repository]);

  const loadTasks = useCallback(async () => {
    if (!repository) {
      setTasks([]);
      setPendingTombstoneCount(0);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const data = await repository.getAll();
      setTasks(data);
      await refreshPendingTombstones();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : APP_MESSAGES.TASKS.LOAD_ERROR;
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [repository, refreshPendingTombstones]);

  useEffect(() => {
    setTasks([]);
    setFilter('ALL');
    setSearchQuery('');
    setSyncError(null);
    void loadTasks();
  }, [loadTasks]);

  const syncNow = useCallback(async (): Promise<ISyncSummary | null> => {
    if (
      !cloudUser ||
      !(repository instanceof TaskStorageAdapter) ||
      !isOnline ||
      isSyncingRef.current
    ) {
      return null;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    setSyncError(null);

    try {
      const summary = await taskSyncManager.syncBidirectional(
        cloudUser.uid,
        repository,
        { syncPhotoThumbnails }
      );
      const updatedActive = await repository.getAll();
      setTasks(updatedActive);
      await refreshPendingTombstones();
      setLastSyncedAt(summary.syncedAt);
      return summary;
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : APP_MESSAGES.CLOUD.SYNC_ERROR
      );
      return null;
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [cloudUser, repository, isOnline, syncPhotoThumbnails, refreshPendingTombstones]);

  useEffect(() => {
    if (
      !cloudUser ||
      !(repository instanceof TaskStorageAdapter) ||
      !isOnline
    ) {
      return;
    }

    void syncNow();

    const unsubscribe = firestoreSyncService.subscribeToTasks(
      cloudUser.uid,
      (remoteTasks) => {
        if (isSyncingRef.current) {
          return;
        }
        void taskSyncManager
          .applyRemoteSnapshot(remoteTasks, repository)
          .then(async (mergedActive) => {
            setTasks(mergedActive);
            await refreshPendingTombstones();
            setLastSyncedAt(new Date().toISOString());
          })
          .catch(() => {
            // Evitar interrumpir la UI si una actualización en segundo plano falla al guardarse
          });
      },
      (err) => {
        setSyncError(err.message);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [cloudUser, repository, isOnline, syncNow, refreshPendingTombstones]);

  const createTask = useCallback(
    async (input: CreateTaskInput): Promise<boolean> => {
      if (!repository) return false;
      setIsActionLoading(true);
      setError(null);
      try {
        const created = await repository.create({
          ...input,
          userId: input.userId ?? userId,
          syncStatus: cloudUser ? TaskSyncStatus.PENDING : TaskSyncStatus.LOCAL,
        });
        setTasks((prev) => [created, ...prev]);

        if (cloudUser && repository instanceof TaskStorageAdapter && isOnline) {
          const synced = await taskSyncManager.pushSingleTask(
            cloudUser.uid,
            created,
            repository,
            { syncPhotoThumbnails }
          );
          setTasks((prev) =>
            prev.map((item) => (item.id === synced.id ? synced : item))
          );
          if (synced.syncStatus === TaskSyncStatus.SYNCED && synced.lastSyncedAt) {
            setLastSyncedAt(synced.lastSyncedAt);
          }
        }
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : APP_MESSAGES.TASKS.CREATE_ERROR;
        setError(message);
        return false;
      } finally {
        setIsActionLoading(false);
      }
    },
    [repository, userId, cloudUser, isOnline, syncPhotoThumbnails]
  );

  const updateTask = useCallback(
    async (id: string, input: UpdateTaskInput): Promise<boolean> => {
      if (!repository) return false;
      setIsActionLoading(true);
      setError(null);
      try {
        const updated = await repository.update(id, {
          ...input,
          syncStatus: cloudUser ? TaskSyncStatus.PENDING : TaskSyncStatus.LOCAL,
        });
        setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));

        if (cloudUser && repository instanceof TaskStorageAdapter && isOnline) {
          const synced = await taskSyncManager.pushSingleTask(
            cloudUser.uid,
            updated,
            repository,
            { syncPhotoThumbnails }
          );
          setTasks((prev) =>
            prev.map((item) => (item.id === synced.id ? synced : item))
          );
          if (synced.syncStatus === TaskSyncStatus.SYNCED && synced.lastSyncedAt) {
            setLastSyncedAt(synced.lastSyncedAt);
          }
        }
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : APP_MESSAGES.TASKS.UPDATE_ERROR;
        setError(message);
        return false;
      } finally {
        setIsActionLoading(false);
      }
    },
    [repository, cloudUser, isOnline, syncPhotoThumbnails]
  );

  const toggleStatus = useCallback(
    async (id: string): Promise<boolean> => {
      const target = tasksRef.current.find((t) => t.id === id);
      if (!target) return false;

      const nextStatus =
        target.status === TaskStatus.COMPLETED
          ? TaskStatus.PENDING
          : TaskStatus.COMPLETED;

      return updateTask(id, { status: nextStatus });
    },
    [updateTask]
  );

  const deleteTask = useCallback(
    async (id: string): Promise<boolean> => {
      if (!repository) return false;
      setIsActionLoading(true);
      setError(null);
      try {
        if (cloudUser && repository instanceof TaskStorageAdapter) {
          const tombstone = await repository.markDeleted(id);
          if (!tombstone) return false;

          setTasks((prev) => prev.filter((t) => t.id !== id));
          if (isOnline) {
            await taskSyncManager.pushSingleTask(
              cloudUser.uid,
              tombstone,
              repository,
              { syncPhotoThumbnails: false }
            );
          }
          await refreshPendingTombstones();
          return true;
        }

        const success = await repository.delete(id);
        if (success) {
          setTasks((prev) => prev.filter((t) => t.id !== id));
        }
        return success;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : APP_MESSAGES.TASKS.DELETE_ERROR;
        setError(message);
        return false;
      } finally {
        setIsActionLoading(false);
      }
    },
    [repository, cloudUser, isOnline, refreshPendingTombstones]
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      const matchesStatus =
        filter === 'ALL' ? true : task.status === filter;

      const cleanQuery = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !cleanQuery ||
        task.title.toLowerCase().includes(cleanQuery) ||
        Boolean(task.description?.toLowerCase().includes(cleanQuery)) ||
        Boolean(task.location?.address?.toLowerCase().includes(cleanQuery));

      return matchesStatus && matchesSearch;
    });
  }, [tasks, filter, searchQuery]);

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const pending = total - completed;
    const progress = total > 0 ? completed / total : 0;
    const progressPercentage = Math.round(progress * 100);
    const photosCount = tasks.filter((t) =>
      Boolean(t.photoUri ?? t.photoCloudThumb)
    ).length;
    const photosSizeKb = tasks.reduce((acc, t) => acc + (t.photoSizeKb ?? 0), 0);
    const locationsCount = tasks.filter((t) => Boolean(t.location)).length;

    return {
      total,
      completed,
      pending,
      progress,
      progressPercentage,
      photosCount,
      photosSizeKb,
      locationsCount,
    };
  }, [tasks]);

  const pendingSyncCount = useMemo(() => {
    const activePending = tasks.filter(
      (t) =>
        t.syncStatus === TaskSyncStatus.PENDING ||
        t.syncStatus === TaskSyncStatus.ERROR
    ).length;
    return activePending + pendingTombstoneCount;
  }, [tasks, pendingTombstoneCount]);

  return {
    tasks: filteredTasks,
    allTasksCount: tasks.length,
    isLoading,
    isActionLoading,
    error,
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
    stats,
    pendingSyncCount,
    isSyncing,
    lastSyncedAt,
    syncError,
    loadTasks,
    syncNow,
    createTask,
    updateTask,
    deleteTask,
    toggleStatus,
  };
};
