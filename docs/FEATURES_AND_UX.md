# Módulos, experiencia de usuario y evolución

Este documento recorre los **16 componentes** de `src/components/`, las preferencias de interfaz y el contexto de diseño iterativo que dio forma a **CadenceGrid (Rastreador de Eventos)**.

---

## 1. Historia de evolución del producto

El proyecto creció en etapas claras orientadas a resolver flujos reales de coordinación:

1. **Base de seguimiento secuencial**: cuadrícula por días con series repetibles independientes, marcado en vivo, recordatorios locales con timbre sintetizado, exportación `.ics` y analíticas con rachas.
2. **Aislamiento, i18n y tema oscuro**: separación estricta por propietario, consola especial para el propietario principal, idioma **español por defecto (`es`)** + inglés (`en`), **modo oscuro por defecto** + modo claro y formato **12 h / 24 h**.
3. **Resiliencia y reprogramación retroactiva**: corrección del ciclo de recarga (`F5`) mediante `resolvingRef` y preservación de tareas completadas en `completedArchive` al desplazar fechas.
4. **Sistema de inventario e imágenes**: artículos iniciales `ITEM 1` y `ITEM 2`, contadores `TOTAL NECESARIO`, `EN INVENTARIO`, `USADOS`, `FALTANTE` (calculado), `pendientes`, umbral `stock bajo` y subida de fotos + avatar/banner del tablero.
5. **Correos automáticos y mensajería**: recordatorios SMTP solo del próximo evento con baja en un clic, antelación configurable por tablero (`emailReminderLeadMinutes`), mensajería directa limitada a **1 cada 12 h** y barrido automático en servidor con Firebase Admin SDK.
6. **CRUD completo de eventos y colaboración**: creación/eliminación de tableros, alta/baja de ocurrencias puntuales y eventos repetibles con metadatos enriquecidos y comentarios en hilo.

---

## 2. Mapa de componentes (`src/components/`)

### Autenticación y administración

| Componente | Función principal |
| --- | --- |
| `AuthGate.tsx` | Pantalla de acceso con Google Sign-In (`signInWithPopup`) y estados claros para correos no verificados o pendientes de autorización. |
| `AccessRequestCard.tsx` | Tarjeta que ve un visitante al abrir un enlace `?boardId=` sin autorización previa, permitiéndole enviar una solicitud de acceso al propietario. |
| `AdminAccessScreen.tsx` | Consola exclusiva del propietario principal para gestionar `globalAuthorized`, revisar accesos y crear o eliminar tableros propios. |
| `ErrorBoundary.tsx` | Contenedor de seguridad que captura excepciones inesperadas en React y ofrece recuperación limpia. |

### Calendario y eventos

| Componente | Función principal |
| --- | --- |
| `CalendarGrid.tsx` | Cuadrícula responsiva por columnas de día (`1–31` días), botón `+` para evento puntual, botón `X` para eliminar ocurrencia, botón destacado `Agregar evento repetible`, barra de búsqueda por texto/metadatos, etiquetas de prioridad/categoría/responsable y contador de comentarios. |
| `SeriesModal.tsx` | Modal con desplazamiento para crear o editar eventos repetibles (`EventSeries`): nombre, intervalo en horas (`1–168`), fecha/hora de inicio, duración, color, recordatorio local, opción de desplazar todo el tablero, descripción, categoría, ubicación/enlace, prioridad y responsable. |
| `SeriesDetailsModal.tsx` | Vista detallada de una serie con sus metadatos completos y **comentarios colaborativos en tiempo real** (`seriesComments`) con alta y eliminación controlada. |
| `OccurrenceModal.tsx` | Alta manual de una ocurrencia puntual en un día específico dentro de una serie existente. |
| `BottomCounterBar.tsx` | Barra inferior compacta y expandible pensada para móvil y escritorio que resume el progreso, próximo evento pendiente y acciones rápidas. |

### Inventario

| Componente | Función principal |
| --- | --- |
| `InventoryView.tsx` | Panel con 6 KPIs (`Artículos`, `Total Necesario`, `En Inventario`, `Faltante`, `Usados`, `Stock Bajo`), filtros (`all`, `missing`, `low`, `pending`), buscador, estado vacío con botón para inicializar `ITEM 1` / `ITEM 2` y tarjetas con controles rápidos `− / +`. |
| `InventoryItemModal.tsx` | Formulario completo para crear/editar un artículo, configurar `minStock`, unidad, categoría, notas y subir o reemplazar la foto (comprimida en cliente antes de guardar). |

### Analíticas, auditoría y configuración

| Componente | Función principal |
| --- | --- |
| `AnalyticsView.tsx` | 4 KPIs globales (cumplimiento, puntualidad dentro de ventana de `60 min`, mejor racha y pendientes), desglose diario con barras de progreso por serie, exportación **CSV** e impresión **PDF** (`window.print()`). |
| `ActivityView.tsx` | Historial cronológico e inmutable (`logs`) con iconos y etiquetas traducidas para las 20 acciones de auditoría del sistema (incluyendo `email_reminder_sent` por `Sistema automático`). |
| `BoardSettingsModal.tsx` | Configuración del tablero: título, fecha inicial, duración, enlace compartido (`?boardId=`), carga de foto de perfil y banner, gestión de correos autorizados/solicitudes, antelación de recordatorios por correo (`emailReminderLeadMinutes`), suscripción personal y eliminación del tablero. |
| `ContactOwnerModal.tsx` | Formulario de mensajería para que usuarios aprobados escriban al propietario principal, mostrando claramente el estado del enfriamiento de **12 horas**. |
| `ConfirmModal.tsx` | Diálogo modal reutilizable para confirmar acciones destructivas (sin usar `window.alert` ni `window.confirm`). |

---

## 3. Explicación de KPIs de inventario

- **`TOTAL NECESARIO`**: suma de las metas requeridas (`totalNeeded`) de todos los artículos.
- **`EN INVENTARIO`**: suma de unidades actualmente disponibles (`quantity`).
- **`USADOS`**: suma de unidades ya consumidas (`used`).
- **`FALTANTE`**: cálculo automático `max(0, totalNeeded - (quantity + used))`; se resalta en ámbar cuando es mayor a `0` y en verde cuando la meta está cubierta.
- **`Stock Bajo`**: cuenta cuántos artículos tienen definido un umbral mínimo (`minStock`) y cumplen `quantity <= minStock` (es independiente de `FALTANTE`: un artículo puede no tener `totalNeeded` configurado y aun así avisar por stock bajo).

---

## 4. Preferencias y accesibilidad (`src/lib/preferences.tsx`)

| Preferencia | Valor por defecto | Opciones | Persistencia |
| --- | --- | --- | --- |
| Idioma | Español (`es`) | `es` / `en` | `localStorage` |
| Tema visual | Oscuro (`dark`) | `dark` / `light` | `localStorage` |
| Formato de hora | 12 horas (`12h`) | `12h` / `24h` | `localStorage` |

---

## 5. Uso en Android y computadora

- **Diseño responsivo**: todas las vistas, rejillas de días, tarjetas de inventario y modales se adaptan a pantallas móviles y de escritorio con botones táctiles cómodos.
- **Autenticación en móvil**: Google Sign-In funciona bien en Android Chrome, Safari y navegadores de escritorio. Si se abre el enlace dentro del navegador integrado de una app (WhatsApp, Instagram, etc.), conviene abrirlo en Chrome/Safari para evitar bloqueos de ventana emergente (`signInWithPopup`).
- **Recordatorios**: las notificaciones nativas del navegador solo se muestran con la pestaña activa en Android; para avisos confiables sin abrir la app se recomienda mantener activo el **programador de correos en servidor**.
