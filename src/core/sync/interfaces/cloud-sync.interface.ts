import { ITask } from '../../task/interfaces/task.interface';

export interface ICloudUser {
  uid: string;
  email: string | null;
}

export interface ICloudTaskStore {
  fetchAllTasks(uid: string): Promise<ITask[]>;
  upsertTask(
    uid: string,
    task: ITask,
    options?: { includePhotoThumb?: boolean }
  ): Promise<void>;
  subscribeToTasks(
    uid: string,
    onTasks: (tasks: ITask[]) => void,
    onError: (error: Error) => void
  ): () => void;
}

export interface ISyncSummary {
  pulled: number;
  pushed: number;
  total: number;
  syncedAt: string;
}

export interface ICloudSyncPreferences {
  syncPhotoThumbnails: boolean;
}
