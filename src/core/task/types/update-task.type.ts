import { TaskPriority } from '../enums/task-priority.enum';
import { TaskStatus } from '../enums/task-status.enum';
import { TaskSyncStatus } from '../enums/task-sync-status.enum';
import { ITaskLocation } from '../interfaces/task-location.interface';

export type UpdateTaskInput = {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  photoUri?: string | null;
  photoName?: string | null;
  photoSizeKb?: number | null;
  photoCloudThumb?: string | null;
  location?: ITaskLocation | null;
  syncStatus?: TaskSyncStatus;
  lastSyncedAt?: string | null;
};
