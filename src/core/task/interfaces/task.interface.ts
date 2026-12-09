import { TaskPriority } from '../enums/task-priority.enum';
import { TaskStatus } from '../enums/task-status.enum';
import { TaskSyncStatus } from '../enums/task-sync-status.enum';
import { ITaskLocation } from './task-location.interface';

export interface ITask {
  id: string;
  userId?: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  photoUri?: string;
  photoName?: string;
  photoSizeKb?: number;
  photoCloudThumb?: string;
  location?: ITaskLocation;
  syncStatus?: TaskSyncStatus;
  lastSyncedAt?: string;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}
