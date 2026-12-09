import React, { useEffect, useState } from 'react';
import {
  View,
  FlatList,
  Image,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  ImageBackground,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  PaperProvider,
  FAB,
  Snackbar,
  ActivityIndicator,
  Modal,
  Portal,
} from 'react-native-paper';
import { StatusBar } from 'expo-status-bar';

import { appTheme } from './src/theme/app-theme';
import { useAuthProfiles } from './src/hooks/useAuthProfiles';
import { useBackgroundAutoLogout } from './src/hooks/useBackgroundAutoLogout';
import { useCloudSync } from './src/hooks/useCloudSync';
import { useTasks } from './src/hooks/useTasks';
import { APP_MESSAGES } from './src/constants/messages.constants';
import { ITask } from './src/core/task/interfaces/task.interface';
import { CreateTaskInput } from './src/core/task/types/create-task.type';
import { UpdateTaskInput } from './src/core/task/types/update-task.type';

import { ProfileAuthScreen } from './src/components/auth/ProfileAuthScreen';
import { ProfileSettingsModal } from './src/components/auth/ProfileSettingsModal';
import { CloudSyncModal } from './src/components/auth/CloudSyncModal';
import { TaskHeader } from './src/components/tasks/TaskHeader';
import { TaskFilterTabs } from './src/components/tasks/TaskFilterTabs';
import { TaskItem } from './src/components/tasks/TaskItem';
import { TaskFormModal } from './src/components/tasks/TaskFormModal';
import { TaskEmptyState } from './src/components/tasks/TaskEmptyState';
import { AppButton } from './src/components/ui/AppButton';
import { AppConfirmDialog } from './src/components/ui/AppConfirmDialog';
import { styles } from './src/styles/app.styles';

const paperTexture = require('./assets/paper-texture.png');

export default function App() {
  const {
    profiles,
    activeProfile,
    lastProfileId,
    isAuthLoading,
    authError,
    biometricCapability,
    createProfile,
    unlockWithPin,
    unlockWithBiometrics,
    deleteProfile,
    logout,
    clearAuthError,
  } = useAuthProfiles();

  const {
    isFirebaseConfigured,
    cloudUser,
    isOnline,
    isAuthSubmitting,
    cloudError,
    syncPhotoThumbnails,
    setSyncPhotoThumbnails,
    signIn: signInCloud,
    signUp: signUpCloud,
    signOut: signOutCloud,
    clearCloudError,
  } = useCloudSync();

  const {
    tasks,
    allTasksCount,
    isLoading,
    isActionLoading,
    error: tasksError,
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
  } = useTasks(activeProfile?.id, {
    cloudUser,
    isOnline,
    syncPhotoThumbnails,
  });

  const [isFormModalVisible, setIsFormModalVisible] = useState(false);
  const [isProfileModalVisible, setIsProfileModalVisible] = useState(false);
  const [isCloudModalVisible, setIsCloudModalVisible] = useState(false);
  const [previewPhotoUri, setPreviewPhotoUri] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<ITask | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<ITask | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
  };

  useBackgroundAutoLogout({
    enabled: Boolean(activeProfile),
    onLogout: () => {
      setIsFormModalVisible(false);
      setIsProfileModalVisible(false);
      setIsCloudModalVisible(false);
      setPreviewPhotoUri(null);
      setTaskToDelete(null);
      void logout();
      setToastMessage(APP_MESSAGES.SECURITY.SESSION_BACKGROUND_CLOSED);
    },
  });

  useEffect(() => {
    if (tasksError) {
      setToastMessage(`⚠ ${tasksError}`);
    }
  }, [tasksError]);

  const handleOpenCreate = () => {
    setEditingTask(null);
    setIsFormModalVisible(true);
  };

  const handleOpenEdit = (task: ITask) => {
    setEditingTask(task);
    setIsFormModalVisible(true);
  };

  const handleFormSubmit = async (
    payload: CreateTaskInput | UpdateTaskInput
  ): Promise<boolean> => {
    if (editingTask) {
      const success = await updateTask(editingTask.id, payload);
      if (success) {
        showToast('✓ Tarea actualizada exitosamente');
      }
      return success;
    } else {
      const success = await createTask(payload as CreateTaskInput);
      if (success) {
        showToast(
          cloudUser && !isOnline
            ? APP_MESSAGES.CLOUD.SYNC_OFFLINE_SAVED
            : '✓ Tarea agregada a la lista'
        );
      }
      return success;
    }
  };

  const handleConfirmDelete = async () => {
    if (!taskToDelete) return;
    const success = await deleteTask(taskToDelete.id);
    if (success) {
      showToast('🗑 Tarea eliminada');
    }
    setTaskToDelete(null);
  };

  return (
    <SafeAreaProvider>
      <PaperProvider theme={appTheme}>
        <StatusBar style="dark" />
        <ImageBackground
          source={paperTexture}
          resizeMode="cover"
          style={styles.paperBackground}
        >
          <SafeAreaView style={styles.safeArea}>
            <KeyboardAvoidingView
              style={styles.keyboardContainer}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              {isAuthLoading ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={appTheme.colors.primary} />
                </View>
              ) : !activeProfile ? (
                <ProfileAuthScreen
                  profiles={profiles}
                  defaultProfileId={lastProfileId}
                  biometricCapability={biometricCapability}
                  authError={authError}
                  onCreateProfile={createProfile}
                  onUnlockWithPin={unlockWithPin}
                  onUnlockWithBiometrics={unlockWithBiometrics}
                  onClearError={clearAuthError}
                />
              ) : (
                <>
                  <TaskHeader
                    profileName={activeProfile.name}
                    onOpenCloudSync={() => setIsCloudModalVisible(true)}
                    onOpenProfile={() => setIsProfileModalVisible(true)}
                    onLogout={logout}
                    cloudStatus={{
                      isConnected: Boolean(cloudUser),
                      isOnline,
                      isSyncing,
                      pendingCount: pendingSyncCount,
                    }}
                    stats={stats}
                  />

                  <TaskFilterTabs
                    filter={filter}
                    onFilterChange={setFilter}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    counts={{
                      all: allTasksCount,
                      pending: stats.pending,
                      completed: stats.completed,
                    }}
                  />

                  {isLoading && tasks.length === 0 ? (
                    <View style={styles.loadingContainer}>
                      <ActivityIndicator size="large" color={appTheme.colors.primary} />
                    </View>
                  ) : (
                    <FlatList
                      data={tasks}
                      keyExtractor={(item) => item.id}
                      renderItem={({ item }) => (
                        <TaskItem
                          task={item}
                          onToggleStatus={toggleStatus}
                          onEdit={handleOpenEdit}
                          onDelete={setTaskToDelete}
                          onPreviewPhoto={setPreviewPhotoUri}
                        />
                      )}
                      contentContainerStyle={styles.listContent}
                      refreshControl={
                        <RefreshControl
                          refreshing={isLoading}
                          onRefresh={loadTasks}
                          colors={[appTheme.colors.primary]}
                          tintColor={appTheme.colors.primary}
                        />
                      }
                      ListEmptyComponent={
                        <TaskEmptyState
                          hasFilters={filter !== 'ALL' || Boolean(searchQuery)}
                          onClearFilters={() => {
                            setFilter('ALL');
                            setSearchQuery('');
                          }}
                          onAddTask={handleOpenCreate}
                        />
                      }
                    />
                  )}

                  <FAB
                    icon="plus"
                    label="Nueva Tarea"
                    onPress={handleOpenCreate}
                    style={styles.fab}
                    color="#FFFDF8"
                  />

                  <TaskFormModal
                    visible={isFormModalVisible}
                    onDismiss={() => setIsFormModalVisible(false)}
                    onSubmit={handleFormSubmit}
                    initialTask={editingTask}
                    loading={isActionLoading}
                  />

                  <AppConfirmDialog
                    visible={Boolean(taskToDelete)}
                    title="¿Eliminar esta tarea?"
                    message={
                      taskToDelete
                        ? `Se eliminará permanentemente la tarea "${taskToDelete.title}". Esta acción no se puede deshacer.`
                        : ''
                    }
                    confirmLabel="Eliminar"
                    cancelLabel="Cancelar"
                    isDestructive
                    onConfirm={handleConfirmDelete}
                    onCancel={() => setTaskToDelete(null)}
                    loading={isActionLoading}
                  />

                  <ProfileSettingsModal
                    visible={isProfileModalVisible}
                    onDismiss={() => setIsProfileModalVisible(false)}
                    profile={activeProfile}
                    biometricLabel={biometricCapability.label}
                    onDeleteProfile={async () => {
                      await deleteProfile(activeProfile.id);
                    }}
                    storageStats={{
                      total: stats.total,
                      photosCount: stats.photosCount,
                      photosSizeKb: stats.photosSizeKb,
                      locationsCount: stats.locationsCount,
                    }}
                  />

                  <CloudSyncModal
                    visible={isCloudModalVisible}
                    onDismiss={() => setIsCloudModalVisible(false)}
                    isFirebaseConfigured={isFirebaseConfigured}
                    cloudUser={cloudUser}
                    isOnline={isOnline}
                    isAuthSubmitting={isAuthSubmitting}
                    isSyncing={isSyncing}
                    pendingSyncCount={pendingSyncCount}
                    lastSyncedAt={lastSyncedAt}
                    cloudError={cloudError}
                    syncError={syncError}
                    syncPhotoThumbnails={syncPhotoThumbnails}
                    onTogglePhotoThumbnails={setSyncPhotoThumbnails}
                    onSignIn={async (email, password) => {
                      const ok = await signInCloud(email, password);
                      if (ok) {
                        showToast(APP_MESSAGES.CLOUD.AUTH_SIGNIN_SUCCESS);
                      }
                      return ok;
                    }}
                    onSignUp={async (email, password) => {
                      const ok = await signUpCloud(email, password);
                      if (ok) {
                        showToast(APP_MESSAGES.CLOUD.AUTH_SIGNUP_SUCCESS);
                      }
                      return ok;
                    }}
                    onSignOut={async () => {
                      await signOutCloud();
                      showToast(APP_MESSAGES.CLOUD.AUTH_SIGNOUT_SUCCESS);
                    }}
                    onSyncNow={async () => {
                      const summary = await syncNow();
                      if (summary) {
                        showToast(
                          APP_MESSAGES.CLOUD.SYNC_SUCCESS(
                            summary.pulled,
                            summary.pushed
                          )
                        );
                      }
                    }}
                    onClearError={clearCloudError}
                  />

                  <Portal>
                    <Modal
                      visible={Boolean(previewPhotoUri)}
                      onDismiss={() => setPreviewPhotoUri(null)}
                      contentContainerStyle={styles.photoModalContainer}
                    >
                      {previewPhotoUri && (
                        <Image
                          source={{ uri: previewPhotoUri }}
                          style={styles.photoModalImage}
                          resizeMode="contain"
                        />
                      )}
                      <AppButton
                        label="Cerrar vista previa"
                        onPress={() => setPreviewPhotoUri(null)}
                        variant="primary"
                        compact
                      />
                    </Modal>
                  </Portal>
                </>
              )}

              <Snackbar
                visible={Boolean(toastMessage)}
                onDismiss={() => setToastMessage(null)}
                duration={2600}
                style={styles.snackbar}
              >
                {toastMessage}
              </Snackbar>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </ImageBackground>
      </PaperProvider>
    </SafeAreaProvider>
  );
}
