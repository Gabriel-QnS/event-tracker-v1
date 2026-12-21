# CadenceGrid — Rastreador de Eventos

![CadenceGrid — Banner de cuidado y coordinación colaborativa](./src/assets/images/cadencegrid_banner_1797824003190.jpg)

> Aplicación web full-stack colaborativa para gestionar **eventos secuenciales y repetibles**, **control de inventario con imágenes**, **analíticas de cumplimiento**, **recordatorios automáticos por correo electrónico** y **aislamiento multi-tenant estricto** con Firebase Auth, Cloud Firestore y Express.

![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-ffca28?style=flat-square&logo=firebase&logoColor=black)

---

## Contexto de creación

Esta aplicación nació de una necesidad muy real dentro de mi familia. Mi tía atraviesa una infección de partes blandas y, por la situación en Venezuela, tuvimos que organizar gran parte de su cuidado y logística directamente en casa.

Al principio intentamos coordinarnos entre sus hijos y yo por distintos chats: cada quien con horarios complicados, tratando de no perder la pista de qué dosis o paso del tratamiento ya se había cumplido, cuándo tocaba el siguiente y qué insumos o medicinas quedaban por comprar. Cuando la información se reparte en mensajes sueltos, es muy fácil equivocarse, duplicar compras o perder visibilidad de cómo va todo.

Por eso decidí construir **CadenceGrid (Rastreador de Eventos)**: un único centro de información compartido donde toda la familia pueda ver en tiempo real en qué punto está el tratamiento, confirmar cada paso completado, recibir recordatorios del próximo evento y llevar el inventario exacto de lo disponible, usado y faltante.

Hoy el proyecto sigue vivo y evolucionando a medida que aparecen nuevas necesidades en el día a día. Apoyarme en herramientas de inteligencia artificial me permite iterar muy rápido, probar mejoras reales con la familia y seguir convirtiendo un problema cotidiano difícil en una herramienta clara, segura y útil.

### Evolución técnica del proyecto

1. **Seguimiento colaborativo secuencial**: calendario por días con series repetibles independientes, marcado en tiempo real, alertas en navegador, exportación `.ics` y métricas de puntualidad/rachas.
2. **Aislamiento estricto por propietario**: consola especial de administración para el propietario principal y tableros privados independientes para cada usuario con aprobación explícita de cuentas de Google.
3. **Reprogramación retroactiva segura**: capacidad de cambiar la fecha inicial de un tablero o serie preservando las tareas ya completadas en un archivo histórico (`completedArchive`).
4. **Control de inventario integrado**: seguimiento por tablero con artículos iniciales (`ITEM 1` y `ITEM 2`), contadores de `TOTAL NECESARIO`, `EN INVENTARIO`, `USADOS`, `FALTANTE` (calculado automáticamente), `pendientes`, umbral de `stock bajo` y fotografías comprimidas en cliente.
5. **Notificaciones por correo y mensajería con límite de uso**: recordatorios únicamente del **próximo evento pendiente**, enlace firmado para desuscribirse en un clic, antelación configurable por tablero, envío automático en servidor mediante Firebase Admin SDK y canal directo de mensajes al propietario limitado a **1 mensaje cada 12 horas**.
6. **CRUD completo de tableros, eventos y colaboración enriquecida**: creación/eliminación de tableros y ocurrencias individuales, eventos repetibles con descripción/categoría/ubicación/prioridad/responsable y comentarios en hilo en tiempo real.

---

## Funcionalidades principales

| Módulo | Capacidades clave |
| --- | --- |
| **Tableros y Calendario** | Creación y eliminación de tableros aislados, vista por columnas de días (`1–31` días), barra inferior expandible con contadores, búsqueda por texto/metadatos y filtros. |
| **Eventos repetibles (`EventSeries`)** | Frecuencia en horas (`1–168 h`), color, recordatorio en navegador (`0–180 min`), prioridad (`low`, `normal`, `high`, `critical`), categoría, responsable, ubicación/enlace, descripción y comentarios colaborativos (`SeriesComment`). |
| **Ocurrencias individuales (`Occurrence`)** | Alta manual en cualquier día (`+`), eliminación puntual (`X`), marcado/desmarcado en tiempo real con autoría y marca de tiempo del servidor (`serverTimestamp()`). |
| **Inventario y Media** | Artículos iniciales por defecto (`ITEM 1`, `ITEM 2`), cálculo automático `FALTANTE = max(0, totalNeeded - (quantity + used))`, alerta de `stock bajo` (`quantity <= minStock`), compresión de fotos en `<canvas>` y subida de avatar/banner por tablero. |
| **Analíticas y Exportación** | KPIs de cumplimiento, puntualidad (ventana de `60 min`), racha actual y mejor racha, desglose diario por serie, exportación **CSV**, **iCalendar (.ics)** e impresión PDF (`window.print()`). |
| **Correos y Mensajería** | Recordatorio por SMTP (Nodemailer) solo del siguiente evento pendiente, antelación configurable por tablero (`0–10080 min`), desuscripción firmada con HMAC-SHA256, programador automático en segundo plano (`server.ts`) y mensajería al propietario limitada a 1 correo / 12 h. |
| **Auditoría y Seguridad** | Registro inmutable (`logs`), verificación de token Firebase ID en backend, reglas de seguridad declarativas (`firestore.rules`) validadas con ESLint y cero exposición de secretos en frontend. |
| **Experiencia Multi-dispositivo** | Interfaz responsiva para escritorio y Android Chrome, **español por defecto (`es`)** con cambio a inglés (`en`), **modo oscuro por defecto** con modo claro y formato de hora **12h / 24h**. |

---

## Arquitectura general

```mermaid
flowchart LR
    U[Usuario Web / Android Chrome] -->|Google Sign-In| FA[Firebase Auth]
    U -->|Escuchas en tiempo real / CRUD| FS[(Cloud Firestore)]
    U -->|Bearer ID Token /api/email/*| EX[Express Server - server.ts]

    EX -->|Verifica ID Token| FAA[Firebase Admin Auth]
    EX -->|Verifica permisos como usuario| FSR[Firestore REST API]
    EX -->|Programador en segundo plano| FAD[Firebase Admin Firestore - ADC]
    EX -->|SMTP / Enlaces HMAC| SMTP[Servidor SMTP / Nodemailer]
```

> El servidor (`server.ts`) funciona en un único proceso junto a Vite en desarrollo (`vite.middlewares`) y sirve los archivos estáticos compilados (`dist/`) en producción.

---

## Stack tecnológico

- **Frontend**: React 19, TypeScript 7, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React.
- **Backend**: Node.js, Express 4, Nodemailer 10, `tsx`, `dotenv`.
- **Auth & Base de datos**: Firebase JS SDK 13 (Auth + Firestore en tiempo real) y Firebase Admin SDK 14 (verificación de tokens y programador automático con ADC).
- **Calidad y seguridad**: TypeScript estricto (`tsc --noEmit`), ESLint 10 + `@firebase/eslint-plugin-security-rules`.

---

## Estructura del proyecto

```text
.
├── docs/                           # Documentación técnica modular para portafolio
│   ├── ARCHITECTURE.md
│   ├── DATA_MODEL.md
│   ├── SECURITY.md
│   ├── API_AND_EMAILS.md
│   ├── FEATURES_AND_UX.md
│   └── DEPLOYMENT_AND_SETUP.md
├── public/
│   └── favicon.ico
├── src/
│   ├── components/
│   │   ├── AccessRequestCard.tsx   # Solicitud de acceso para enlaces compartidos
│   │   ├── ActivityView.tsx        # Bitácora de auditoría inmutable
│   │   ├── AdminAccessScreen.tsx   # Consola de administración del propietario principal
│   │   ├── AnalyticsView.tsx       # Métricas, rachas, CSV e impresión PDF
│   │   ├── AuthGate.tsx            # Inicio de sesión con Google y estado de verificación
│   │   ├── BoardSettingsModal.tsx  # Configuración de tablero, media, correos y borrado
│   │   ├── BottomCounterBar.tsx    # Barra inferior móvil/escritorio de contadores
│   │   ├── CalendarGrid.tsx        # Cuadrícula por días, eventos repetibles y búsqueda
│   │   ├── ConfirmModal.tsx        # Diálogo de confirmación reutilizable
│   │   ├── ContactOwnerModal.tsx   # Mensajería al propietario con cooldown de 12 h
│   │   ├── ErrorBoundary.tsx       # Captura elegante de errores de UI
│   │   ├── InventoryItemModal.tsx  # Alta/edición de artículos y carga de imagen
│   │   ├── InventoryView.tsx       # KPIs, filtros y contadores rápidos de inventario
│   │   ├── OccurrenceModal.tsx     # Alta manual de evento puntual en un día
│   │   ├── SeriesDetailsModal.tsx  # Ficha detallada y comentarios en hilo de una serie
│   │   └── SeriesModal.tsx         # Creación/edición de evento repetible
│   ├── lib/
│   │   ├── firebase.ts             # Inicialización SDK cliente y helpers de error
│   │   └── preferences.tsx         # Contexto i18n (es/en), tema oscuro/claro y 12h/24h
│   ├── services/
│   │   ├── boardService.ts         # Operaciones Firestore, lotes y listeners
│   │   └── emailService.ts         # Cliente HTTP hacia /api/email/*
│   ├── types/
│   │   └── tracker.ts              # Tipos TypeScript y SCHEMA_LIMITS
│   ├── utils/
│   │   ├── image.ts                # Validación, recorte y compresión en canvas
│   │   └── schedule.ts             # Generación de slots, analíticas, .ics, CSV y sonido
│   ├── App.tsx                     # Orquestación principal de vistas y estado
│   ├── index.css                   # Entrada Tailwind CSS v4
│   └── main.tsx                    # Bootstrap React
├── .env.example                    # Plantilla de variables de entorno (sin secretos)
├── eslint.config.mjs               # Configuración ESLint para firestore.rules
├── firebase-applet-config.example.json # Plantilla segura de config web de Firebase
├── firebase-blueprint.json         # Esquema formal de las 17 colecciones/subcolecciones
├── firestore.rules                 # Reglas de seguridad multi-tenant en Firestore
├── index.html                      # Entrada HTML
├── metadata.json                   # Metadatos del proyecto
├── package.json                    # Scripts y dependencias
├── security_spec.md                # Invariantes de seguridad base y pruebas negativas
├── server.ts                       # API Express, SMTP, HMAC y scheduler en segundo plano
├── tsconfig.json                   # Configuración TypeScript
└── vite.config.ts                  # Configuración Vite
```

---

## Inicio rápido

### 1. Instalar dependencias

```bash
npm install
```

### 2. Configurar variables de entorno

Copia `.env.example` a `.env` y completa los valores de tu entorno:

```bash
cp .env.example .env
```

Variables principales (ver detalles en [Despliegue y configuración](docs/DEPLOYMENT_AND_SETUP.md)):

| Variable | Uso |
| --- | --- |
| `APP_URL` | URL pública de la aplicación (enlaces de retorno y desuscripción). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Credenciales del servidor SMTP (solo en servidor). |
| `OWNER_EMAIL` | Correo del propietario principal que recibe mensajes directos. |
| `UNSUBSCRIBE_SECRET` | Secreto HMAC-SHA256 (>= 16 caracteres) para firmar enlaces de baja. |
| `EMAIL_CHECK_INTERVAL_MINUTES` | Frecuencia del barrido automático en segundo plano (por defecto `10`). |
| `APP_TIMEZONE` | Zona horaria para formatear fechas en correos automáticos (por defecto `UTC`). |
| `DEFAULT_EMAIL_LANG` | Idioma por defecto de los correos automáticos (`es` o `en`). |

### 3. Configurar Firebase

Copia la plantilla `firebase-applet-config.example.json` a `firebase-applet-config.json` (ignorado por Git) y completa tus valores de Firebase, habilita **Google Sign-In** en Firebase Authentication y despliega `firestore.rules`.

### 4. Ejecutar en desarrollo o producción

```bash
# Desarrollo (Express + Vite middlewares en puerto 3000)
npm run dev

# Validación de tipos TypeScript
npm run lint

# Validar reglas de seguridad de Firestore con ESLint
npx eslint firestore.rules

# Compilar frontend para producción
npm run build

# Servir en producción
NODE_ENV=production npm start
```

---

## Compatibilidad móvil y escritorio

- **Android Chrome y navegadores de escritorio**: diseño totalmente responsivo, controles táctiles amplios en inventario/calendario y barra inferior expandible.
- **Consideraciones conocidas**: la app es una SPA responsiva (aún sin *manifest* PWA ni *service worker*). Las notificaciones nativas del navegador solo se disparan con la pestaña abierta en móvil; para avisos con el equipo apagado se utiliza el **programador de correos en servidor**. Además, `signInWithPopup` funciona correctamente en Chrome/Safari/Edge, pero puede verse bloqueado dentro de navegadores integrados (como Instagram o WhatsApp).

---

## Documentación técnica

Explora la documentación detallada organizada por dominio:

- **[Arquitectura del sistema](docs/ARCHITECTURE.md)** — Frontend, Express, Vite, listeners en tiempo real, patrón anti-bloqueo al recargar (`F5`), preferencias y optimización de cuotas.
- **[Modelo de datos](docs/DATA_MODEL.md)** — Diagrama ER, las 17 rutas de Firestore (`firebase-blueprint.json`), límites de esquema, separación de binarios y archivo histórico.
- **[Seguridad y aislamiento multi-tenant](docs/SECURITY.md)** — Reglas `firestore.rules`, verificación JWT, IAM mínimo (`roles/datastore.user`), tokens HMAC-SHA256 y límite de 12 h.
- **[API REST y sistema de correos](docs/API_AND_EMAILS.md)** — Contratos de `/api/email/*`, programador automático en segundo plano, deduplicación, desuscripción en un clic y mensajería.
- **[Módulos, UX y evolución](docs/FEATURES_AND_UX.md)** — Recorrido por los 16 componentes React, flujos de usuario, contexto de creación e historial de funcionalidades.
- **[Despliegue, configuración y costos](docs/DEPLOYMENT_AND_SETUP.md)** — Puesta en marcha paso a paso, variables de entorno, IAM para segundo plano y estimación de cuota gratuita.

---

## Notas de seguridad para portafolio público

Antes de publicar un fork en GitHub, verifica:
- **Nunca** subir archivos `.env`, contraseñas SMTP ni llaves de cuentas de servicio JSON.
- Rotar `OWNER_EMAIL` / `ADMIN_EMAIL` (en `.env`, `src/types/tracker.ts`, `firestore.rules` y `server.ts`) si adaptas el proyecto a otra cuenta.
- Configurar `UNSUBSCRIBE_SECRET` con un valor aleatorio persistente en producción para que los enlaces de desuscripción sigan siendo válidos tras reinicios del servidor.
