import { TaskPriority } from '../enums/task-priority.enum';
import { TaskStatus } from '../enums/task-status.enum';
import { TaskSyncStatus } from '../enums/task-sync-status.enum';
import { ITaskLocation } from '../interfaces/task-location.interface';

export type CreateTaskInput = {
  id?: string;
  userId?: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  photoUri?: string;
  photoName?: string;
  photoSizeKb?: number;
  photoCloudThumb?: string;
  location?: ITaskLocation;
  syncStatus?: TaskSyncStatus;
};
