# Arquitectura del sistema

Este documento describe cómo interactúan la interfaz React, el servidor Express, Firebase Auth, Cloud Firestore y el programador automático de correos en **CadenceGrid (Rastreador de Eventos)**.

---

## 1. Visión de alto nivel

La aplicación sigue una arquitectura **Full-Stack unificada en un solo servicio Node.js** (`server.ts`):

- **Desarrollo (`npm run dev`)**: `tsx server.ts` levanta Express en el puerto `3000`, expone las rutas `/api/email/*` y monta Vite como middleware (`vite.middlewares`) para servir el frontend sin configurar un proxy adicional.
- **Producción (`npm start`)**: Express sirve el build estático generado por `vite build` en `dist/`, resuelve el fallback SPA (`* -> index.html`) y mantiene activas las rutas REST junto con el barrido automático de recordatorios.
- **Persistencia en tiempo real**: el cliente habla directamente con **Cloud Firestore** protegido por `firestore.rules` para toda lectura/escritura colaborativa, logrando sincronización instantánea sin polling HTTP.

```mermaid
flowchart TB
    subgraph Cliente["Frontend (React 19 + Vite 8 + Tailwind 4)"]
        UI[Componentes UI / 16 módulos]
        PREF[PreferencesContext: es/en, dark/light, 12h/24h]
        BS[boardService.ts: lotes y onSnapshot]
        ES[emailService.ts: fetch + Bearer Token]
        IMG[image.ts: compresión canvas]
        SCH[schedule.ts: slots, analytics, .ics, CSV]
    end

    subgraph Backend["Servidor Node.js (server.ts)"]
        API[Rutas /api/email/*]
        AUTHMW[requireFirebaseAuth]
        HMAC[Firma y verificación HMAC-SHA256]
        CRON[runBackgroundReminderSweep]
        MAIL[Nodemailer SMTP]
    end

    subgraph Firebase["Google Cloud / Firebase"]
        FA[Firebase Auth - Google Sign-In]
        FS[(Cloud Firestore Enterprise)]
        IAM[ADC + roles/datastore.user]
    end

    UI --> PREF
    UI --> BS
    UI --> ES
    UI --> IMG
    UI --> SCH
    BS <-->|onSnapshot / writeBatch| FS
    UI <-->|signInWithPopup| FA
    ES -->|HTTPS + Firebase ID Token| AUTHMW
    AUTHMW --> API
    API -->|Verifica propiedad como usuario| FS
    API --> HMAC
    API --> MAIL
    CRON -->|Lectura/escritura mínima| IAM
    IAM --> FS
    CRON --> MAIL
```

---

## 2. Capas del frontend (`src/`)

| Capa | Archivos | Responsabilidad |
| --- | --- | --- |
| **Entrada y estado global** | `src/main.tsx`, `src/App.tsx`, `src/index.css` | Inicialización de React 19, enrutamiento lógico por `?boardId=`, coordinación de sesión, vistas activas (`calendar`, `inventory`, `analytics`, `activity`) y modales. |
| **Preferencias y localización** | `src/lib/preferences.tsx` | Contexto React con persistencia en `localStorage` para idioma (**español `es` por defecto** / inglés `en`), tema (**oscuro por defecto** / claro) y reloj (**12 h por defecto** / 24 h). |
| **Acceso a datos Firebase** | `src/lib/firebase.ts`, `src/services/boardService.ts` | Configuración de `db` con `firestoreDatabaseId` explícito, `GoogleAuthProvider` con selector de cuenta, creación/edición en lotes (`writeBatch`), borrado en cascada y `onSnapshot` acotados. |
| **Cliente de correos** | `src/services/emailService.ts` | Adjunta `Authorization: Bearer <idToken>` en todas las llamadas a `/api/email/*` y tipa respuestas (`EmailStatusResponse`, `NextEventEmailResponse`, `ContactOwnerResponse`). |
| **Tipos y contratos** | `src/types/tracker.ts` | Define `SCHEMA_LIMITS` (sincronizados con `firebase-blueprint.json` y `firestore.rules`), entidades TypeScript y el helper puro `computeInventoryMissing()`. |
| **Utilidades puras** | `src/utils/schedule.ts`, `src/utils/image.ts` | Generación determinista de ocurrencias, cálculo de rachas y puntualidad, exportación CSV/`.ics`, timbre sintetizado con Web Audio API y compresión de imágenes en `<canvas>`. |

---

## 3. Estrategia de listeners en tiempo real y cuotas

Para minimizar lecturas en Firestore (objetivo de operación con muy bajo tráfico diario dentro del nivel gratuito):

1. **Suscripciones acotadas al tablero activo**: solo se abren listeners para el `boardId` seleccionado; al cambiar de tablero o cerrar sesión se ejecuta la limpieza (`unsubscribe`).
2. **Separación de archivos multimedia**: las imágenes de perfil/banner (`media`) y las fotos de inventario (`inventoryImages`) viven en subcolecciones independientes para no inflar las lecturas de contadores (`inventory`) ni los metadatos del tablero (`boards/{boardId}`).
3. **Límite en colecciones crecientes**: los comentarios de eventos repetibles (`seriesComments`) usan una única suscripción acotada por tablero (`limit(200)`) en lugar de un listener por cada tarjeta de serie.
4. **Barrido eficiente del scheduler**: `runBackgroundReminderSweep()` consulta únicamente ocurrencias pendientes (`completed == false`) y evita consultas innecesarias cuando SMTP no está configurado o cuando recibe `PERMISSION_DENIED` (aplica espera de 15 minutos antes de reintentar).

---

## 4. Resiliencia en sesión y recarga (`F5`)

Un problema clásico en SPAs con Firebase Auth y resoluciones asincrónicas de tableros es quedarse atrapado en una pantalla de carga infinita al recargar (`F5`) cuando un efecto depende del propio estado de carga.

En `src/App.tsx`, la resolución inicial del tablero activo se coordina mediante una referencia mutable (`resolvingRef`) en lugar de bloquear con estado reactivo, evitando condiciones de carrera entre `onAuthStateChanged`, lectura de `?boardId=` y creación/recuperación de referencias en `users/{uid}/boardRefs`.

---

## 5. Reprogramación retroactiva y archivo histórico

Al modificar la fecha de inicio de un tablero o de una serie repetible (`shiftEntireBoard` en `SeriesFormInput` o ajustes en `BoardSettingsModal`), `boardService.ts`:

1. Detecta ocurrencias ya marcadas como completadas que se verían afectadas por el desplazamiento de fechas.
2. Preserva una instantánea inmutable de cada una en `/boards/{boardId}/completedArchive/{archiveId}` con fecha original, usuario que completó, motivo y marca de tiempo.
3. Recalcula y reemplaza las ocurrencias activas en lotes consistentes para mantener la coherencia visual y de analíticas.

---

## 6. Deduplicación cliente vs. servidor para correos

Los recordatorios de próximo evento pueden enviarse desde dos rutas coordinadas:

1. **Ruta preferida — Programador en servidor (`server.ts`)**: se activa cuando SMTP está configurado **y** el entorno tiene permisos IAM (`backgroundIamReady`). El endpoint `GET /api/email/status` devuelve `backgroundEnabled: true`.
2. **Ruta de respaldo — Cliente autenticado (`App.tsx`)**: si `backgroundEnabled` es `false`, el navegador del propietario puede disparar `POST /api/email/next-event` mientras mantiene la pestaña abierta.

En ambos casos se evita el envío duplicado comparando `lastSentAtMs` en `emailSubscriptions/{email}` frente al instante de disparo (`triggerMs = scheduledMs - leadMinutes * 60_000`) y manteniendo deduplicación adicional en memoria dentro del proceso Express.

---

## 7. Procesamiento de imágenes en cliente

El archivo `src/utils/image.ts` procesa las imágenes localmente antes de tocar Firestore:

- Formatos permitidos: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`.
- Peso máximo de entrada: **12 MB**.
- Redibujado en `<canvas>` HTML5 que **redimensiona, recorta opcionalmente a cuadrado y elimina metadatos EXIF**.
- Compresión progresiva (pasos de escala `[1, 0.8, 0.65, 0.5]` y calidad `[0.8, 0.68, 0.56, 0.44]`) intentando `image/webp` y cayendo a `image/jpeg` si el navegador no soporta codificación WebP.

| Uso | Dimensión máx. | Recorte cuadrado | Tope de Data URL en cliente | Tope en `firestore.rules` |
| --- | --- | --- | --- | --- |
| Avatar de tablero (`profile`) | `256 × 256 px` | Sí | `100,000` chars | `240,000` chars |
| Banner de tablero (`banner`) | `1280 × 420 px` | No | `228,000` chars | `240,000` chars |
| Foto de inventario | `512 × 512 px` | No | `170,000` chars | `180,000` chars |
