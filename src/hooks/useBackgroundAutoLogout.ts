import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';

export const DEFAULT_BACKGROUND_LOGOUT_MS = 60_000;

export const shouldCloseSessionAfterBackground = (
  backgroundedAt: number | null,
  now: number,
  timeoutMs: number = DEFAULT_BACKGROUND_LOGOUT_MS
): boolean => {
  if (backgroundedAt === null || timeoutMs <= 0) {
    return false;
  }
  return now - backgroundedAt >= timeoutMs;
};

interface UseBackgroundAutoLogoutOptions {
  enabled: boolean;
  onLogout: () => void;
  timeoutMs?: number;
}

/**
 * Cierra automáticamente la sesión local cuando la aplicación permanece en segundo plano
 * más tiempo que timeoutMs (por defecto 60 s), evitando cierres molestos al abrir
 * brevemente la cámara o el diálogo biométrico del sistema operativo.
 */
export const useBackgroundAutoLogout = ({
  enabled,
  onLogout,
  timeoutMs = DEFAULT_BACKGROUND_LOGOUT_MS,
}: UseBackgroundAutoLogoutOptions): void => {
  const backgroundedAtRef = useRef<number | null>(null);
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus | null | undefined) ?? 'active'
  );

  useEffect(() => {
    if (!enabled || Platform.OS === 'web') {
      backgroundedAtRef.current = null;
      return;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === 'background') {
        backgroundedAtRef.current = Date.now();
        return;
      }

      if (prevState !== 'active' && nextState === 'active') {
        if (
          shouldCloseSessionAfterBackground(
            backgroundedAtRef.current,
            Date.now(),
            timeoutMs
          )
        ) {
          backgroundedAtRef.current = null;
          onLogout();
          return;
        }
        backgroundedAtRef.current = null;
      }
    });

    return () => {
      subscription.remove();
    };
  }, [enabled, onLogout, timeoutMs]);
};
