# Mis Tareas — Aplicación Móvil Segura con Cloud Sync, Emuladores y Pruebas Híbridas

Aplicación móvil multiplataforma de gestión de tareas con estética *"Paper & Ink Notebook"*, construida sobre una arquitectura desacoplada por capas en **React Native, Expo SDK 58 y TypeScript**. Integra periféricos internos del dispositivo (cámara, galería, GPS de alta precisión y biometría), cifrado local autenticado **AES-256-GCM**, respaldo y sincronización en tiempo real mediante **Firebase Authentication + Cloud Firestore** con operación *offline-first*, emulación Android dual con KVM (`Pixel_9_API_36` y `Pixel_7_API_34`) y una pirámide híbrida de pruebas con **Jest**, **Playwright** multi-dispositivo y **Maestro CLI**.

Desarrollada para el **Instituto Profesional San Sebastián** como entrega de la **Evaluación Sumativa — Unidad N° 3** de la asignatura **Desarrollo de Aplicaciones Móviles — Sección 51**.

| | |
| :--- | :--- |
| **Desarrolladora** | Gina Norambuena Sánchez |
| **Docente** | Boris Belmar |
| **Asignatura** | Desarrollo de Aplicaciones Móviles — Sección 51 |
| **Institución** | Instituto Profesional San Sebastián |
| **Evaluación** | Evaluación Sumativa — Unidad N° 3 |

---

## Tabla de contenidos

- [Características](#características)
- [Tecnologías y Stack Nativo](#tecnologías-y-stack-nativo)
- [Requisitos](#requisitos)
- [Puesta en marcha](#puesta-en-marcha)
  - [1. Clonar el repositorio e instalar dependencias](#1-clonar-el-repositorio-e-instalar-dependencias)
  - [2. Configurar variables de entorno](#2-configurar-variables-de-entorno)
  - [3. Levantar el servidor de desarrollo](#3-levantar-el-servidor-de-desarrollo)
- [Comandos útiles](#comandos-útiles)
- [Variables de entorno](#variables-de-entorno)
- [Arquitectura de la Aplicación](#arquitectura-de-la-aplicación)
  - [Estructura de Directorios](#estructura-de-directorios)
  - [Diagrama de Capas y Periféricos](#diagrama-de-capas-y-periféricos)
- [Implementación de Periféricos](#implementación-de-periféricos)
  - [1. Cámara y Galería](#1-cámara-y-galería)
  - [2. Geolocalización GPS](#2-geolocalización-gps)
  - [3. Autenticación Biométrica](#3-autenticación-biométrica)
- [Gestión de Permisos, Seguridad y Almacenamiento Local](#gestión-de-permisos-seguridad-y-almacenamiento-local)
  - [Permisos Declarativos y Solicitud Just-In-Time](#permisos-declarativos-y-solicitud-just-in-time)
  - [Seguridad y Privacidad Multi-Perfil](#seguridad-y-privacidad-multi-perfil)
  - [Almacenamiento Local Offline](#almacenamiento-local-offline)
- [Pruebas de Funcionalidad, Fiabilidad, Rendimiento y Seguridad](#pruebas-de-funcionalidad-fiabilidad-rendimiento-y-seguridad)
  - [Cobertura Unitaria y Benchmarks con Jest](#cobertura-unitaria-y-benchmarks-con-jest)
  - [Pruebas End-to-End Multi-Dispositivo (Playwright) y Nativas (Maestro)](#pruebas-end-to-end-multi-dispositivo-playwright-y-nativas-maestro)
- [Evidencia Visual](#evidencia-visual)
  - [Unidad N° 3 — Emuladores Android 16 y 14, Cloud Firestore y Seguridad](#unidad-n-3--emuladores-android-16-y-14-cloud-firestore-y-seguridad)
  - [Unidad N° 2 — Flujo Principal y Dispositivo Físico (Referencia Previa)](#unidad-n-2--flujo-principal-y-dispositivo-físico-referencia-previa)
- [Nota sobre el proceso de desarrollo](#nota-sobre-el-proceso-de-desarrollo)

---

## Características

- **Gestión completa de tareas:** Creación, edición, completado con barra de progreso reactiva, eliminación con diálogo de confirmación, filtros por estado `Todas`, `Pendientes` y `Hechas`, y búsqueda en tiempo real por título, descripción o dirección GPS.
- **Captura fotográfica y galería:** Toma directa de fotografías con la cámara nativa o selección desde galería, optimización automática a JPEG hasta `1080px` de ancho, generación de miniaturas comprimidas para sincronización cloud, visualización del nombre real del archivo, vista previa ampliada y limpieza automática de archivos descartados.
- **Geolocalización GPS:** Registro de coordenadas de latitud y longitud con precisión GNSS (`Accuracy.High`), precisión estimada en metros, resolución de dirección legible mediante geocodificación inversa y continuidad total sin conexión a internet.
- **Autenticación local multi-perfil, lockout persistente y biometría:** Perfiles independientes protegidos mediante PIN de 4 dígitos con `SHA-256` y `SecureStore`, desbloqueo biométrico por Huella Digital o Face ID exclusivo para el propietario principal, bloqueo persistente tras 5 intentos fallidos y cierre automático tras 60 segundos en segundo plano.
- **Cifrado autenticado AES-256-GCM y sincronización Cloud Firestore offline-first:** Persistencia local cifrada con `@noble/ciphers` (`AES-256-GCM`) y clave en `SecureStore`, más sincronización bidireccional en tiempo real por `uid` mediante **Firebase Authentication + Cloud Firestore** y cola offline con indicadores visuales (`En la nube`, `Pendiente`, `Error sync`).

---

## Tecnologías y Stack Nativo

El proyecto evoluciona sobre la base técnica en **React Native, Expo SDK 58 y TypeScript**, accediendo directamente a los periféricos internos del dispositivo mediante módulos oficiales de Expo:

| Dependencia | Versión | Periférico / Responsabilidad | Archivo Principal |
| :--- | :---: | :--- | :--- |
| **`expo`** | `~58.0.21` | Runtime nativo, config plugins y CLI multiplataforma. | `app.json` |
| **`react-native`** | `0.88.1` | Renderizado nativo Android e iOS sobre motor Hermes. | `App.tsx` |
| **`typescript`** | `~6.0.3` | Tipado estático estricto separado entre código fuente y pruebas. | `tsconfig.json` |
| **`expo-image-picker`** | `~58.0.10` | Acceso a cámara nativa y galería del dispositivo. | `src/infra/device/camera.service.ts` |
| **`expo-image-manipulator`** | `~58.0.16` | Redimensionamiento hasta `1080px` y compresión JPEG al 70%. | `src/infra/device/camera.service.ts` |
| **`expo-file-system`** | `~58.0.14` | Persistencia física en `Paths.document/task-photos/` y limpieza local. | `src/infra/device/camera.service.ts` |
| **`expo-location`** | `~58.0.22` | Lectura GPS, verificación de servicio y geocodificación inversa. | `src/infra/device/location.service.ts` |
| **`expo-local-authentication`** | `~58.0.3` | Sensor biométrico para Huella Digital, Face ID, rostro e iris. | `src/infra/device/biometric.service.ts` |
| **`expo-secure-store`** | `~58.0.3` | Almacenamiento cifrado de credenciales en Keychain y Keystore. | `src/infra/storage/profile-storage.adapter.ts` |
| **`expo-crypto`** | `~58.0.8` | Hashing criptográfico `SHA-256` para PINs de usuario. | `src/infra/storage/profile-storage.adapter.ts` |
| **`@react-native-async-storage/async-storage`** | `2.2.0` | Persistencia local clave-valor aislada por perfil. | `src/infra/storage/task-storage.adapter.ts` |
| **`@noble/ciphers`** | `^2.5.0` | Cifrado autenticado en reposo `AES-256-GCM` con nonce único y AAD. | `src/infra/security/crypto.service.ts` |
| **`firebase`** | `^13.4.0` | Autenticación Email/Password y base de datos en tiempo real Cloud Firestore. | `src/infra/firebase/` |
| **`expo-network`** | `~58.0.6` | Detección de conectividad y transición automática offline/online. | `src/infra/sync/task-sync.manager.ts` |
| **`react-native-paper`** | `^5.15.3` | Primitivas Material 3 para modales, diálogos, `Snackbar` y `FAB`. | `src/components/ui/` |
| **`jest` + `ts-jest`** | `^30.5.2` | Pruebas unitarias, seguridad, rendimiento y cobertura modular (`9 suites · 68 tests`). | `src/__tests__/` |
| **`@playwright/test`** | `^1.65.1` | Pruebas E2E multi-dispositivo (`android-pixel7`, `ios-iphone15`, `tablet-galaxy-tab-s10-fe`). | `e2e/` |
| **`Maestro CLI`** | `2.13.0` | Automatización nativa End-to-End dentro de Expo Go en emuladores Android. | `.maestro/` |

---

## Requisitos

- **Node.js 22 LTS o superior**
- **Gestor de paquetes JavaScript** como `npm`, `pnpm`, `yarn` o `bun`
- **Expo Go** instalado en un dispositivo físico Android o iOS para probar cámara nativa, GPS real y biometría
- **Google Chrome** o navegadores de Playwright instalados con `npx playwright install chromium` para ejecutar la suite E2E

---

## Puesta en marcha

### 1. Clonar el repositorio e instalar dependencias

```bash
git clone https://github.com/ginans/todo-list-mobile-IPSS.git
cd todo-list-mobile-IPSS
npm install
```

### 2. Configurar variables de entorno

Crear el archivo `.env` en la raíz a partir de `.env.example`:

```bash
cp .env.example .env
```

### 3. Levantar el servidor de desarrollo

```bash
# Modo móvil para escanear con Expo Go en Android o iOS
npm start

# Modo navegador web responsivo
npm run web
```

---

## Comandos útiles

| Comando | Descripción |
| :--- | :--- |
| `npm start` | Inicia Metro Bundler para ejecutar la aplicación en dispositivo físico con Expo Go. |
| `npm run android` | Inicia el proyecto apuntando a un dispositivo o emulador Android. |
| `npm run ios` | Inicia el proyecto apuntando a un simulador iOS. |
| `npm run web` | Levanta la versión web en `http://localhost:8081`. |
| `npm run typecheck` | Valida tipos TypeScript tanto en la aplicación como en las pruebas automatizadas. |
| `npm test` | Ejecuta las 9 suites unitarias y de integración con Jest (`68/68` casos). |
| `npm run test:coverage` | Ejecuta las pruebas unitarias generando la tabla de cobertura y benchmarks. |
| `npm run test:e2e` | Ejecuta la batería E2E multi-dispositivo en Playwright (`21` pruebas en 3 perfiles). |
| `npm run test:e2e:trace` | Ejecuta Playwright con trazas completas (`trace on`) para inspección visual. |
| `npm run test:maestro` | Ejecuta la batería nativa Maestro (`.maestro/`) sobre el emulador Android activo. |
| `npm run emulator:list` | Lista los AVDs Android configurados (`Pixel_9_API_36`, `Pixel_7_API_34`) y dispositivos ADB. |
| `npm run emulator:start:a16` | Inicia el emulador **Android 16** (`Pixel_9_API_36`). |
| `npm run emulator:start:a14` | Inicia el emulador **Android 14** (`Pixel_7_API_34`). |
| `npm run emulator:gps` | Inyecta coordenadas GPS de Santiago (`-33.4489, -70.6693`) al emulador activo. |
| `npm run emulator:offline` | Desactiva Wi-Fi y datos móviles del emulador para probar cola offline. |
| `npm run emulator:online` | Reactiva Wi-Fi y datos móviles del emulador para validar resincronización. |
| `npm run emulator:logcat` | Filtra logs de `ReactNativeJS` y métricas `[Perf]` en `adb logcat`. |

---

## Variables de entorno

| Variable | Valor por defecto | Descripción |
| :--- | :---: | :--- |
| `EXPO_PUBLIC_DATA_SOURCE` | `local` | Define el origen de datos local (`TaskStorageAdapter`) combinado con respaldo en Firebase. |
| `EXPO_PUBLIC_API_URL` | `http://localhost:3000/api` | URL base reservada para `TaskHttpAdapter` con validación estricta HTTPS en producción. |
| `EXPO_PUBLIC_APP_ENV` | `development` | Identificador del entorno de ejecución. |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | `—` | Clave pública de la app web en Firebase Authentication / Firestore. |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | `—` | Dominio de autenticación del proyecto Firebase (`*.firebaseapp.com`). |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | `—` | Identificador del proyecto Firebase (`todo-list-mobile-mis-tareas`). |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | `—` | Bucket asociado al proyecto Firebase. |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `—` | Identificador del emisor configurado en Firebase Console. |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | `—` | ID de aplicación registrado en el proyecto Firebase. |

---

## Arquitectura de la Aplicación

El diseño separa los contratos de dominio en `src/core/`, los servicios de hardware, seguridad, Firebase, sincronización y persistencia en `src/infra/`, la gestión de estado reactivo en `src/hooks/` y la interfaz en `src/components/`.

### Estructura de Directorios

```text
todo-list-mobile-ipss/
├── App.tsx                                    # Orquestador principal, FlatList optimizada y modales
├── firestore.rules                            # Reglas de aislamiento estricto por request.auth.uid
├── app.json                                   # Permisos nativos Android/iOS y config plugins
├── jest.config.js                             # Configuración Jest + soporte ESM para @noble/ciphers
├── playwright.config.ts                       # Matriz multi-dispositivo (Pixel 7, iPhone 15, Tab S10 FE)
├── tsconfig.json / tsconfig.test.json         # Tipado estricto separado entre app y pruebas
├── .maestro/                                  # Flujos nativos E2E para Expo Go en Android
├── scripts/                                   # Utilidades CLI de emuladores Android y Maestro
├── e2e/                                       # Suites Playwright de periféricos, seguridad y offline
├── screenshots/
│   ├── u2/                                    # Capturas de evidencia Unidad N° 2
│   └── u3/                                    # Capturas de evidencia Unidad N° 3 (Android 16/14, Jest, Maestro)
└── src/
    ├── config/env.config.ts                   # Lectura tipada de variables EXPO_PUBLIC_*
    ├── constants/messages.constants.ts        # Mensajes centralizados de auth, periféricos, nube y CRUD
    ├── core/                                  # Contratos puros: interfaces, enums y types
    │   ├── auth/
    │   ├── device/
    │   ├── sync/                              # Contratos ICloudUser y estado de sincronización
    │   └── task/
    ├── hooks/
    │   ├── useAuthProfiles.ts                 # Ciclo de perfiles, PIN, lockout y biometría
    │   ├── useBackgroundAutoLogout.ts         # Cierre automático tras 60s en segundo plano
    │   ├── useCloudSync.ts                    # Estado de conectividad, Auth y Firestore en tiempo real
    │   └── useTasks.ts                        # CRUD reactivo, tasksRef, filtros, búsqueda y cola offline
    ├── infra/
    │   ├── debug/perf-logger.ts               # Telemetría __DEV__ con ring buffer para adb logcat
    │   ├── device/
    │   │   ├── biometric.service.ts           # Huella Digital, Face ID y Reconocimiento Facial
    │   │   ├── camera.service.ts              # Cámara, galería, JPEG 1080px y miniaturas cloud
    │   │   └── location.service.ts            # GPS GNSS (Accuracy.High) y geocodificación inversa
    │   ├── firebase/
    │   │   ├── firebase.config.ts             # Inicialización segura desde EXPO_PUBLIC_FIREBASE_*
    │   │   ├── firebase-auth.service.ts       # Auth Email/Password y mapeo de errores
    │   │   └── firestore-sync.service.ts      # CRUD y onSnapshot en users/{uid}/tasks
    │   ├── security/
    │   │   ├── crypto.service.ts              # Cifrado AES-256-GCM, SecureStore y migración legado
    │   │   └── security-validator.ts          # Sanitización de texto, HTTPS estricto y validadores
    │   ├── storage/
    │   │   ├── profile-storage.adapter.ts     # SHA-256, SecureStore, lockout persistente y cascada
    │   │   └── task-storage.adapter.ts        # Persistencia cifrada, tombstones y cola local
    │   ├── sync/
    │   │   └── task-sync.manager.ts           # Sincronización bidireccional offline-first y merges
    │   └── api/
    │       ├── adapters/task-http.adapter.ts  # Adaptador HTTP reservado con validación HTTPS
    │       └── factories/task-adapter.factory.ts
    ├── components/
    │   ├── auth/                              # ProfileAuthScreen, ProfileSettingsModal y CloudSyncModal
    │   ├── tasks/                             # TaskHeader, TaskFilterTabs, TaskItem (React.memo) y Modal
    │   └── ui/                                # AppButton, AppCard, AppInput y AppPermissionDialog
    └── __tests__/                             # 9 suites Jest (68 tests: unidad, seguridad, nube, perf)
```

### Diagrama de Capas y Periféricos

```mermaid
flowchart TD
    subgraph UI["Capa de Presentación"]
        direction LR
        UI1["ProfileAuthScreen y CloudSyncModal"]
        UI2["TaskFormModal y TaskItem memoizado"]
        UI3["AppPermissionDialog"]
    end

    subgraph APP["Capa de Estado y Dominio"]
        direction LR
        AP1["useAuthProfiles y useBackgroundAutoLogout"]
        AP2["useTasks y useCloudSync"]
        AP3["Contratos src/core y Sync"]
    end

    subgraph INFRA["Capa de Infraestructura y Seguridad"]
        direction LR
        IN1["Periféricos: Cámara, GPS GNSS y Biometría"]
        IN2["Crypto AES-256-GCM y PerfLogger"]
        IN3["Storage Local + TaskSyncManager + Firestore"]
    end

    subgraph DEVICE["APIs Nativas y Nube"]
        direction LR
        DV1["ImagePicker, Location y LocalAuth"]
        DV2["SecureStore, AsyncStorage y Network"]
        DV3["Firebase Auth y Cloud Firestore"]
    end

    UI --> APP
    APP --> INFRA
    IN1 --> DV1
    IN2 --> DV2
    IN3 --> DV2
    IN3 --> DV3
```

---

## Implementación de Periféricos

### 1. Cámara y Galería

Implementado en [`src/infra/device/camera.service.ts`](./src/infra/device/camera.service.ts) e integrado en [`src/components/tasks/TaskFormModal.tsx`](./src/components/tasks/TaskFormModal.tsx):

- **Captura nativa y galería:** Soporta toma directa con cámara mediante `captureFromCamera` y selección desde galería mediante `pickFromGallery`, conservando el nombre real del archivo o generando un identificador legible con fecha y hora como `Foto_20-11_21-40.jpg` para capturas de cámara.
- **Optimización y límite de tamaño:** Valida que el archivo de entrada no supere `15 MB` antes de decodificarlo para proteger la memoria del dispositivo; luego procesa cada fotografía con `expo-image-manipulator`, redimensionando proporcionalmente hasta un máximo de `1080px` de ancho sin alterar imágenes más pequeñas y aplicando compresión JPEG al 70% para reducir el peso en almacenamiento.
- **Persistencia y limpieza local:** En Android e iOS las imágenes se guardan en el directorio administrado `Paths.document/task-photos/` y se eliminan automáticamente al descartar la selección, reemplazar la foto, eliminar una tarea o borrar un perfil. En Web se persisten en formato `data:image/jpeg;base64`.

### 2. Geolocalización GPS

Implementado en [`src/infra/device/location.service.ts`](./src/infra/device/location.service.ts):

- **Verificación de servicio activo:** Antes de consultar coordenadas en dispositivos nativos, valida con `Location.hasServicesEnabledAsync()` que el servicio de ubicación del sistema se encuentre habilitado.
- **Obtención ágil de coordenadas:** Prioriza lecturas recientes en caché del sistema de hasta 2 minutos y precisión de hasta `200 m` para responder de forma inmediata; si no existe una fijación reciente, solicita posición activa con `Accuracy.Balanced`, límite de 5 segundos y fallback controlado, permitiendo continuar editando el formulario mientras se resuelve la ubicación.
- **Validación de precisión y soporte offline:** `isValidCoordinates()` verifica rangos geográficos válidos de `-90` a `90` en latitud y `-180` a `180` en longitud, descartando lecturas inválidas. Registra la precisión estimada en metros y resuelve una dirección legible mediante `reverseGeocodeAsync()`, conservando las coordenadas formateadas a 4 decimales cuando el dispositivo opera sin conexión.

### 3. Autenticación Biométrica

Implementado en [`src/infra/device/biometric.service.ts`](./src/infra/device/biometric.service.ts):

- **Detección multi-sensor:** Reconoce `FINGERPRINT` para Huella Digital, `FACIAL_RECOGNITION` para Face ID en iOS o Reconocimiento Facial en Android e `IRIS`, validando tanto la presencia de hardware como el enrolamiento previo en el sistema operativo.
- **Exclusividad biométrica para el perfil principal:** En un dispositivo compartido con múltiples perfiles, únicamente el perfil principal propietario puede vincular biometría para evitar que el dueño del teléfono desbloquee cuadernos de terceros con su propia huella o rostro. Los perfiles adicionales operan estrictamente con su PIN de 4 dígitos.

---

## Gestión de Permisos, Seguridad y Almacenamiento Local

### Permisos Declarativos y Solicitud Just-In-Time

- **Android en `app.json`:** `CAMERA`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `USE_BIOMETRIC` y `USE_FINGERPRINT`.
- **iOS en `app.json`:** `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSLocationWhenInUseUsageDescription` y `NSFaceIDUsageDescription`, configurados mediante los plugins oficiales `expo-image-picker`, `expo-location`, `expo-local-authentication` y `expo-secure-store`.
- **Principio de mínimo privilegio:** Los permisos se solicitan únicamente cuando el usuario activa el periférico correspondiente. Todos los servicios propagan `PermissionStatus` y la bandera nativa `canAskAgain` hacia [`AppPermissionDialog`](./src/components/ui/AppPermissionDialog.tsx):
  - **Rechazo temporal con `canAskAgain` en `true`:** muestra una explicación contextual y ofrece el botón **«Reintentar solicitud»**.
  - **Denegación permanente con `canAskAgain` en `false`:** ofrece acceso directo **«Abrir Configuración»** mediante `Linking.openSettings()`.

### Seguridad y Privacidad Multi-Perfil

| Medida de Seguridad | Implementación |
| :--- | :--- |
| **Cifrado de tareas en reposo** | `AES-256-GCM` autenticado (`@noble/ciphers`) con nonce aleatorio de 96 bits, AAD por perfil y llave maestra almacenada en `expo-secure-store`. |
| **Hashing criptográfico de PIN** | `SHA-256` con salt por perfil mediante `expo-crypto` para evitar el almacenamiento en texto plano. |
| **Protección contra fuerza bruta persistente** | Bloqueo persistente de 30 segundos en `@todo_pin_lockout_v1_<id>` tras 5 intentos fallidos consecutivos de PIN, mantenido incluso al reiniciar la aplicación. |
| **Cierre automático en segundo plano** | `useBackgroundAutoLogout` cierra la sesión activa tras `60 000 ms` en segundo plano y exige reautenticación al volver. |
| **Aislamiento cloud y reglas Firebase** | Reglas en `firestore.rules` restringen `users/{uid}/tasks/{taskId}` exclusivamente al propietario autenticado (`request.auth.uid == userId`). |
| **Auditoría de dependencias (`npm audit --omit=dev`)** | **0 vulnerabilidades altas o críticas** (3 moderadas restantes únicamente en `minimatch` dentro de `@expo/fingerprint`). |
| **Borrado en cascada** | Eliminar un perfil purga sus tareas cifradas, borra sus fotos físicas en disco, elimina su secreto en `SecureStore` y libera su caché en `TaskAdapterFactory`. |

### Almacenamiento Local Offline

- [`TaskStorageAdapter`](./src/infra/storage/task-storage.adapter.ts) almacena cada cuaderno cifrado con `AES-256-GCM` bajo la clave aislada `@todo_tasks_v2_<profileId>`, manteniendo compatibilidad y migración transparente desde registros legado junto con *tombstones* (`markDeleted`) para sincronizar eliminaciones al reconectar.
- Toda escritura confirma primero `AsyncStorage.setItem` antes de actualizar la caché en memoria y propaga posibles fallos hacia el `Snackbar` de [`App.tsx`](./App.tsx).
- [`ProfileSettingsModal`](./src/components/auth/ProfileSettingsModal.tsx) despliega en tiempo real las métricas locales del perfil activo: total de tareas, cantidad de fotos, espacio acumulado en `KB` y registros GPS.

---

## Pruebas de Funcionalidad, Fiabilidad, Rendimiento y Seguridad

| Nivel | Herramienta | Comando | Resultado Verificado |
| :--- | :--- | :--- | :---: |
| **Tipado Estático** | TypeScript en modo estricto | `npm run typecheck` | **0 errores** |
| **Pruebas Unitarias, Seguridad y Perf** | Jest y `ts-jest` | `npm run test:coverage` | **9 suites · 68/68 tests pasando (`79.81%` Stmts)** |
| **Pruebas E2E Multi-Dispositivo** | Playwright (`Pixel 7`, `iPhone 15`, `Galaxy Tab S10 FE`) | `npm run test:e2e` | **21/21 escenarios pasando (`20.0 s`)** |
| **Pruebas E2E Nativas en Emulador** | Maestro CLI (`Pixel_9_API_36` — Android 16) | `npm run test:maestro` | **3/3 flujos pasando (`2m 49s`)** |

### Cobertura Unitaria y Benchmarks con Jest

| Módulo | Sentencias | Funciones | Casos Clave Validados |
| :--- | :---: | :---: | :--- |
| `security-validator.ts` | **97.4%** | **100%** | Sanitización anti-inyección, HTTPS estricto, validación de email y fortaleza de contraseña. |
| `firebase-auth.service.ts` | **96.7%** | **100%** | Registro, inicio de sesión, escucha de sesión y mapeo seguro de códigos Firebase Auth. |
| `crypto.service.ts` | **93.9%** | **100%** | Cifrado y descifrado `AES-256-GCM`, verificación AAD, detección de manipulación y migración legado. |
| `biometric.service.ts` | **92.5%** | **100%** | Huella Digital, Face ID, ausencia de hardware, cancelación, rechazo y excepciones nativas. |
| `location.service.ts` | **90.6%** | **91.7%** | Validación geográfica, formateo, caché reciente, `Accuracy.High`, timeout de 5 s y resiliencia offline. |
| `task-storage.adapter.ts` | **89.3%** | **100%** | Cifrado transparente, aislamiento entre perfiles, *tombstones* `markDeleted` y limpieza de fotos. |
| `perf-logger.ts` | **87.1%** | **87.5%** | Medición exclusiva en `__DEV__`, ring buffer de 50 muestras y trazas estructuradas. |
| `camera.service.ts` | **84.3%** | **82.4%** | Permisos `canAskAgain`, límite de `15 MB`, compresión JPEG `1080px` y miniaturas cloud. |
| `task-sync.manager.ts` | **83.2%** | **94.4%** | Cola offline, reconciliación bidireccional, resolución por timestamp y borrado remoto. |
| `profile-storage.adapter.ts` | **75.4%** | **85.2%** | Hashing `SHA-256`, lockout persistente de 30 s tras 5 fallos y borrado en cascada. |

![Cobertura Jest 79.81% y npm audit omitiendo dev](./screenshots/u3/08-jest-cobertura-audit.png)

### Pruebas End-to-End Multi-Dispositivo (Playwright) y Nativas (Maestro)

- **Playwright (21/21 en verde across `android-pixel7`, `ios-iphone15`, `tablet-galaxy-tab-s10-fe`):** cubre ciclo completo con foto y GPS, bloqueo y reingreso de PIN, aislamiento multi-perfil, rechazo sobre `15 MB`, inspección de almacenamiento `AES-256-GCM` sin texto plano, persistencia del lockout tras recargar y pérdida/recuperación de red en `CloudSyncModal`.
- **Maestro CLI (3/3 en verde sobre `Pixel_9_API_36` Android 16):** valida flujos nativos reales en Expo Go para `01-perfil-y-crud` (`57s`), `02-sync-nube` (`33s`) y `03-seguridad-lockout` (`1m 19s`).

| Reporte Multi-Dispositivo Playwright (`21/21`) | Emuladores, Maestro (`3/3`) y Logcat `[Perf]` |
| :---: | :---: |
| ![Reporte HTML Playwright 21/21](./screenshots/u3/07-playwright-multidispositivo-reporte.png) | ![Resultado Maestro 3/3 en Android 16 y logcat](./screenshots/u3/09-maestro-emuladores-logcat.png) |

---

## Evidencia Visual

### Unidad N° 3 — Emuladores Android 16 y 14, Cloud Firestore y Seguridad

| 1. Perfil UserTest con PIN en Android 16 | 2. Firebase Auth y Cloud Firestore Activo | 3. GPS Real y Estado En la nube (Android 16) |
| :---: | :---: | :---: |
| ![Perfil UserTest en Android 16](./screenshots/u3/01-emulador-android16-perfil-pin.png) | ![Modal Cloud Firestore en Android 16](./screenshots/u3/02-emulador-android16-firebase-auth.png) | ![Tarea GPS sincronizada en Android 16](./screenshots/u3/03-emulador-android16-tarea-gps-sync.png) |

| 4. Sincronización en Tiempo Real (Android 14) | 5. Cola Offline Cifrada (`Pendiente`) | 6. Lockout Persistente tras Reinicio |
| :---: | :---: | :---: |
| ![Sync en tiempo real en Android 14](./screenshots/u3/04-emulador-android14-sync-tiempo-real.png) | ![Modo offline pendiente en Android 16](./screenshots/u3/05-emulador-android16-offline-pendiente.png) | ![Lockout persistente tras reinicio en Android 16](./screenshots/u3/06-emulador-android16-lockout-persistente.png) |

| 7. Consola Firestore: Documentos (`users/{uid}/tasks`) | 8. Consola Firestore: Reglas Publicadas | 9. Inspección Criptográfica AES-256-GCM |
| :---: | :---: | :---: |
| ![Documentos reales en Cloud Firestore](./screenshots/u3/11-firestore-consola-datos.png) | ![Reglas publicadas en Cloud Firestore](./screenshots/u3/12-firestore-consola-reglas.png) | ![Payload AES-256-GCM en localStorage sin texto plano](./screenshots/u3/10-cifrado-aes256-storage.png) |

### Unidad N° 2 — Flujo Principal y Dispositivo Físico (Referencia Previa)

| 1. Creación de Perfil con PIN | 2. Bloqueo al Reabrir y Validación de PIN | 3. Formulario con Foto Adjunta y GPS |
| :---: | :---: | :---: |
| ![Crear perfil con PIN](./screenshots/u2/01-crear-perfil-pin.png) | ![Desbloqueo PIN incorrecto](./screenshots/u2/02-desbloqueo-pin-error.png) | ![Formulario con foto y GPS](./screenshots/u2/03-formulario-foto-gps.png) |

| 4. Dashboard con Foto Adjunta y Coordenadas GPS | 5. Vista Previa Ampliada de Fotografía | 6. Administración de Perfil y Métricas Locales |
| :---: | :---: | :---: |
| ![Tarea con foto y GPS](./screenshots/u2/04-tarea-con-perifericos.png) | ![Vista previa ampliada](./screenshots/u2/05-vista-previa-foto.png) | ![Ajustes de perfil y almacenamiento](./screenshots/u2/06-ajustes-perfil-almacenamiento.png) |

### Evidencia en Dispositivo Físico

Capturas tomadas directamente en dispositivo físico Android ejecutando **Expo Go**. Por privacidad, la dirección exacta y las coordenadas fueron difuminadas en las capturas, y el diálogo biométrico nativo no admite captura de pantalla debido a la protección de seguridad `FLAG_SECURE` del sistema operativo.

| 1. Permiso Nativo de Cámara | 2. Permiso Nativo de Ubicación GPS |
| :---: | :---: |
| ![Permiso nativo de cámara](./screenshots/u2/09-nativo-permiso-camara.jpg) | ![Permiso nativo de ubicación](./screenshots/u2/10-nativo-permiso-ubicacion.jpg) |

| 3. Captura Real con Cámara y Registro GPS | 4. Tarea Guardada con Foto y Dirección GPS |
| :---: | :---: |
| ![Formulario con cámara y GPS en Android](./screenshots/u2/11-nativo-formulario-foto-gps.jpg) | ![Dashboard con foto y GPS en Android](./screenshots/u2/12-nativo-dashboard-foto-gps.jpg) |

---

## Nota sobre el proceso de desarrollo

Este proyecto fue desarrollado con el apoyo de herramientas de inteligencia artificial como el agente de programación `Antigravity` de Google DeepMind para agilizar tareas de refactorización en React Native, tipado estricto en TypeScript, generación de casos de prueba con Jest y Playwright y estructuración documental.

Su uso se enmarca en una metodología de **pair programming colaborativo**, donde la **definición de la arquitectura desacoplada por capas, las decisiones de seguridad y privacidad multi-perfil, los criterios de experiencia de usuario para cámara, GPS y biometría, las pruebas en dispositivo físico Android y la validación de cada cambio fueron dirigidas y supervisadas en todo momento por la desarrolladora Gina Norambuena Sánchez**, quien actuó como **arquitecta principal de la aplicación** antes de cada integración al repositorio.
