import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { appTheme, paperPalette, semanticColors } from '../../theme/app-theme';
import { styles } from './styles/task-header.styles';

interface TaskHeaderProps {
  profileName?: string;
  onOpenProfile?: () => void;
  onOpenCloudSync?: () => void;
  onLogout?: () => void;
  cloudStatus?: {
    isConnected: boolean;
    isOnline: boolean;
    isSyncing: boolean;
    pendingCount: number;
  };
  stats: {
    total: number;
    completed: number;
    pending: number;
    progress: number;
    progressPercentage: number;
  };
}

export const TaskHeader: React.FC<TaskHeaderProps> = ({
  profileName,
  onOpenProfile,
  onOpenCloudSync,
  onLogout,
  cloudStatus,
  stats,
}) => {
  const resolveCloudIcon = (): {
    name: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
    color: string;
  } => {
    if (cloudStatus?.isSyncing) {
      return { name: 'cloud-sync-outline', color: paperPalette.accentPrimary };
    }
    if (cloudStatus && !cloudStatus.isOnline) {
      return { name: 'cloud-off-outline', color: semanticColors.warning };
    }
    if (cloudStatus?.isConnected && cloudStatus.pendingCount > 0) {
      return { name: 'cloud-upload-outline', color: semanticColors.warning };
    }
    if (cloudStatus?.isConnected) {
      return { name: 'cloud-check-outline', color: semanticColors.success };
    }
    return { name: 'cloud-outline', color: paperPalette.inkMuted };
  };

  const cloudVisual = resolveCloudIcon();

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <View style={styles.titleTextGroup}>
          <Text style={styles.title}>Mis Tareas</Text>
          <Text style={styles.subtitle}>
            {profileName ? `Cuaderno de ${profileName}` : 'Organiza tus pendientes diarios'}
          </Text>
        </View>

        {(onOpenCloudSync || onOpenProfile || onLogout) && (
          <View style={styles.headerActions}>
            {onOpenCloudSync && (
              <Pressable
                onPress={onOpenCloudSync}
                style={styles.headerIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Sincronización en la nube"
              >
                <MaterialCommunityIcons
                  name={cloudVisual.name}
                  size={20}
                  color={cloudVisual.color}
                />
                {Boolean(cloudStatus?.pendingCount) && (
                  <View style={styles.syncBadgeDot} />
                )}
              </Pressable>
            )}
            {onOpenProfile && (
              <Pressable
                onPress={onOpenProfile}
                style={styles.headerIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Administrar perfil"
              >
                <MaterialCommunityIcons
                  name="account-circle-outline"
                  size={21}
                  color={paperPalette.accentPrimary}
                />
              </Pressable>
            )}
            {onLogout && (
              <Pressable
                onPress={onLogout}
                style={styles.headerIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Cerrar sesión"
              >
                <MaterialCommunityIcons
                  name="logout"
                  size={20}
                  color={semanticColors.danger}
                />
              </Pressable>
            )}
          </View>
        )}
      </View>

      <View style={styles.progressCard}>
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>Progreso general</Text>
          <Text style={styles.progressPercent}>{stats.progressPercentage}%</Text>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${stats.progressPercentage}%`,
                backgroundColor:
                  stats.progressPercentage === 100
                    ? semanticColors.success
                    : appTheme.colors.primary,
              },
            ]}
          />
        </View>

        <View style={styles.statsBoxesRow}>
          <View style={[styles.statBox, styles.statBoxTotal]}>
            <Text style={[styles.statBoxNumber, { color: appTheme.colors.primary }]}>
              {stats.total}
            </Text>
            <Text style={styles.statBoxLabel}>Totales</Text>
          </View>

          <View style={[styles.statBox, styles.statBoxPending]}>
            <Text style={[styles.statBoxNumber, { color: semanticColors.warning }]}>
              {stats.pending}
            </Text>
            <Text style={styles.statBoxLabel}>Pendientes</Text>
          </View>

          <View style={[styles.statBox, styles.statBoxCompleted]}>
            <Text style={[styles.statBoxNumber, { color: semanticColors.success }]}>
              {stats.completed}
            </Text>
            <Text style={styles.statBoxLabel}>Completadas</Text>
          </View>
        </View>
      </View>
    </View>
  );
};
