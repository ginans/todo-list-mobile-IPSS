import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Modal, Portal, Switch } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ICloudUser } from '../../core/sync/interfaces/cloud-sync.interface';
import { APP_MESSAGES } from '../../constants/messages.constants';
import { paperPalette, semanticColors } from '../../theme/app-theme';
import { AppButton } from '../ui/AppButton';
import { AppInput } from '../ui/AppInput';
import { styles } from './styles/cloud-sync-modal.styles';

interface CloudSyncModalProps {
  visible: boolean;
  onDismiss: () => void;
  isFirebaseConfigured: boolean;
  cloudUser: ICloudUser | null;
  isOnline: boolean;
  isAuthSubmitting: boolean;
  isSyncing: boolean;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  cloudError: string | null;
  syncError: string | null;
  syncPhotoThumbnails: boolean;
  onTogglePhotoThumbnails: (enabled: boolean) => Promise<void>;
  onSignIn: (email: string, password: string) => Promise<boolean>;
  onSignUp: (email: string, password: string) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onClearError: () => void;
}

const formatLastSynced = (iso: string | null): string => {
  if (!iso) return 'Aún no sincronizado en esta sesión';
  try {
    return new Date(iso).toLocaleString('es-CL', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  visible,
  onDismiss,
  isFirebaseConfigured,
  cloudUser,
  isOnline,
  isAuthSubmitting,
  isSyncing,
  pendingSyncCount,
  lastSyncedAt,
  cloudError,
  syncError,
  syncPhotoThumbnails,
  onTogglePhotoThumbnails,
  onSignIn,
  onSignUp,
  onSignOut,
  onSyncNow,
  onClearError,
}) => {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (visible) {
      setPassword('');
      onClearError();
    }
  }, [visible, onClearError]);

  const activeError = cloudError || syncError;

  const handleAuthSubmit = async () => {
    const ok =
      authMode === 'signin'
        ? await onSignIn(email, password)
        : await onSignUp(email, password);
    if (ok) {
      setPassword('');
    }
  };

  return (
    <Portal>
      <Modal
        visible={visible}
        onDismiss={isAuthSubmitting || isSyncing ? undefined : onDismiss}
        contentContainerStyle={styles.modalContainer}
      >
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.headerRow}>
            <View style={styles.iconCircle}>
              <MaterialCommunityIcons
                name={cloudUser ? 'cloud-check-outline' : 'cloud-outline'}
                size={24}
                color={paperPalette.accentPrimary}
              />
            </View>
            <View style={styles.headerMeta}>
              <Text style={styles.title}>Sincronización en la Nube</Text>
              <Text style={styles.subtitle}>
                {cloudUser
                  ? `Conectado como ${cloudUser.email ?? cloudUser.uid}`
                  : 'Respalda e importa tus tareas reales entre dispositivos'}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.statusBanner,
              isOnline ? styles.statusBannerOnline : styles.statusBannerOffline,
            ]}
          >
            <View style={styles.statusLeft}>
              <MaterialCommunityIcons
                name={isOnline ? 'wifi-check' : 'wifi-off'}
                size={17}
                color={isOnline ? semanticColors.success : semanticColors.warning}
              />
              <Text style={styles.statusText}>
                {isOnline
                  ? 'Conectado a internet (tiempo real activo)'
                  : 'Sin conexión — modo cifrado offline'}
              </Text>
            </View>
          </View>

          {activeError && (
            <View style={styles.errorBanner}>
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={18}
                color={semanticColors.danger}
              />
              <Text style={styles.errorText}>{activeError}</Text>
            </View>
          )}

          {!isFirebaseConfigured ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Configuración de Firebase pendiente</Text>
              <Text style={styles.infoBody}>
                {APP_MESSAGES.CLOUD.FIREBASE_NOT_CONFIGURED} Mientras tanto, tu cuaderno
                funciona de forma local con cifrado AES-256-GCM.
              </Text>
            </View>
          ) : cloudUser ? (
            <View>
              <View style={styles.infoCard}>
                <Text style={styles.infoTitle}>Estado de Cloud Firestore</Text>
                <Text style={styles.infoBody}>
                  Última sincronización: {formatLastSynced(lastSyncedAt)}
                </Text>
                <Text style={styles.infoBody}>
                  Cambios pendientes por enviar: {pendingSyncCount}
                </Text>
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchTextGroup}>
                  <Text style={styles.switchTitle}>Sincronizar miniaturas de fotos</Text>
                  <Text style={styles.switchSubtitle}>
                    Guarda una miniatura comprimida en tu cuenta privada para ver tus fotos
                    al abrir otro dispositivo.
                  </Text>
                </View>
                <Switch
                  value={syncPhotoThumbnails}
                  onValueChange={(value) => void onTogglePhotoThumbnails(value)}
                  color={paperPalette.accentPrimary}
                  disabled={isSyncing}
                />
              </View>

              <View style={styles.actionsColumn}>
                <AppButton
                  label="Sincronizar e importar ahora"
                  onPress={() => void onSyncNow()}
                  variant="primary"
                  icon="cloud-sync-outline"
                  loading={isSyncing}
                  disabled={!isOnline || isAuthSubmitting}
                />

                <View style={styles.actionsRow}>
                  <AppButton
                    label="Cerrar sesión nube"
                    onPress={() => void onSignOut()}
                    variant="danger"
                    icon="cloud-off-outline"
                    compact
                    disabled={isSyncing || isAuthSubmitting}
                    style={styles.actionFlex}
                  />
                  <AppButton
                    label="Cerrar"
                    onPress={onDismiss}
                    variant="ghost"
                    compact
                    disabled={isSyncing || isAuthSubmitting}
                    style={styles.actionFlex}
                  />
                </View>
              </View>
            </View>
          ) : (
            <View>
              <View style={styles.modeTabsRow}>
                <Pressable
                  onPress={() => {
                    onClearError();
                    setAuthMode('signin');
                  }}
                  style={[
                    styles.modeTab,
                    authMode === 'signin' && styles.modeTabActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeTabText,
                      authMode === 'signin' && styles.modeTabTextActive,
                    ]}
                  >
                    Iniciar sesión
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    onClearError();
                    setAuthMode('signup');
                  }}
                  style={[
                    styles.modeTab,
                    authMode === 'signup' && styles.modeTabActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeTabText,
                      authMode === 'signup' && styles.modeTabTextActive,
                    ]}
                  >
                    Crear cuenta
                  </Text>
                </Pressable>
              </View>

              <AppInput
                label="Correo electrónico *"
                placeholder="tu-correo@ejemplo.com"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (cloudError) onClearError();
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                disabled={isAuthSubmitting}
              />

              <AppInput
                label="Contraseña *"
                placeholder={
                  authMode === 'signup'
                    ? 'Mín. 8 caracteres (Mayús, minús y número)'
                    : 'Ingresa tu contraseña'
                }
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (cloudError) onClearError();
                }}
                secureTextEntry
                disabled={isAuthSubmitting}
              />

              <View style={styles.actionsColumn}>
                <AppButton
                  label={
                    authMode === 'signin'
                      ? 'Conectar y sincronizar tareas'
                      : 'Crear cuenta y respaldar'
                  }
                  onPress={() => void handleAuthSubmit()}
                  variant="primary"
                  icon="cloud-upload-outline"
                  loading={isAuthSubmitting}
                />
                <AppButton
                  label="Continuar solo local"
                  onPress={onDismiss}
                  variant="ghost"
                  compact
                  disabled={isAuthSubmitting}
                />
              </View>
            </View>
          )}
        </ScrollView>
      </Modal>
    </Portal>
  );
};
