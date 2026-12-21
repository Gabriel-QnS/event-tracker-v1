# Modelo de datos (Cloud Firestore)

El esquema está definido como fuente única de verdad en `firebase-blueprint.json`, validado en cliente mediante `SCHEMA_LIMITS` (`src/types/tracker.ts`) y reforzado en servidor por `firestore.rules`.

En total, la base de datos utiliza **17 rutas** entre colecciones raíz y subcolecciones por usuario/tablero.

---

## 1. Diagrama entidad-relación

```mermaid
erDiagram
    USER ||--o{ BOARD_REF : "boardRefs"
    USER {
        string uid PK
        string displayName
        timestamp createdAt
        timestamp updatedAt
    }
    BOARD_REF {
        string boardId PK
        string title
        string role "owner | member"
        timestamp joinedAt
        timestamp updatedAt
    }

    GLOBAL_AUTHORIZED {
        string email PK
        string label
        string addedByUid
        timestamp createdAt
    }

    BOARD ||--o{ BOARD_MEDIA : "media"
    BOARD ||--o{ AUTHORIZED_EMAIL : "authorizedEmails"
    BOARD ||--o{ ACCESS_REQUEST : "accessRequests"
    BOARD ||--o{ BOARD_MEMBER : "members"
    BOARD ||--o{ EVENT_SERIES : "series"
    BOARD ||--o{ SERIES_COMMENT : "seriesComments"
    BOARD ||--o{ OCCURRENCE : "occurrences"
    BOARD ||--o{ COMPLETED_ARCHIVE : "completedArchive"
    BOARD ||--o{ INVENTORY_ITEM : "inventory"
    BOARD ||--o{ INVENTORY_IMAGE : "inventoryImages"
    BOARD ||--o{ EMAIL_SUBSCRIPTION : "emailSubscriptions"
    BOARD ||--o{ OWNER_MESSAGE : "ownerMessages"
    BOARD ||--o{ AUDIT_LOG : "logs"

    EVENT_SERIES ||--o{ OCCURRENCE : "seriesId"
    EVENT_SERIES ||--o{ SERIES_COMMENT : "seriesId"
    INVENTORY_ITEM ||--o| INVENTORY_IMAGE : "itemId"
```

---

## 2. Catálogo completo de las 17 rutas

### Nivel global y por usuario

| # | Ruta | Entidad | Propósito |
| --- | --- | --- | --- |
| 1 | `/users/{userId}` | `UserProfile` | Perfil mínimo sin PII (`uid`, `displayName`, marcas de tiempo), visible solo por su dueño. |
| 2 | `/users/{userId}/boardRefs/{boardId}` | `BoardRef` | Marcadores de tableros creados o autorizados para el usuario (`owner` / `member`). |
| 3 | `/globalAuthorized/{email}` | `GlobalAuthorizedEmail` | Lista maestra administrada por el propietario principal para pre-autorizar cuentas en tableros propiedad del admin. |

### Nivel tablero y subcolecciones

| # | Ruta | Entidad | Propósito |
| --- | --- | --- | --- |
| 4 | `/boards/{boardId}` | `Board` | Configuración del tablero (`title`, `ownerId`, `startDateIso`, `durationDays`, `shareEnabled`, `emailReminderLeadMinutes`). |
| 5 | `/boards/{boardId}/media/{slot}` | `BoardMedia` | Imagen de `profile` o `banner` comprimida en base64, separada de los metadatos del tablero. |
| 6 | `/boards/{boardId}/authorizedEmails/{email}` | `AuthorizedEmail` | Lista blanca explícita de correos Google autorizados en el tablero. |
| 7 | `/boards/{boardId}/accessRequests/{userId}` | `AccessRequest` | Solicitudes enviadas por usuarios que abren un enlace `?boardId=` sin autorización previa (`pending`, `approved`, `denied`). |
| 8 | `/boards/{boardId}/members/{userId}` | `BoardMember` | Registro de nombre visible y rol de colaboradores autorizados. |
| 9 | `/boards/{boardId}/series/{seriesId}` | `EventSeries` | Definición de eventos repetibles (intervalo, duración, color, recordatorio, descripción, categoría, ubicación, prioridad, responsable). |
| 10 | `/boards/{boardId}/seriesComments/{commentId}` | `SeriesComment` | Comentarios colaborativos asociados a una `seriesId`. |
| 11 | `/boards/{boardId}/occurrences/{occurrenceId}` | `Occurrence` | Cada celda/ocurrencia programada con estado `completed`, autoría y marcas de tiempo. |
| 12 | `/boards/{boardId}/completedArchive/{archiveId}` | `CompletedArchiveItem` | Instantáneas de ocurrencias completadas preservadas tras reprogramaciones o cambios de serie. |
| 13 | `/boards/{boardId}/inventory/{itemId}` | `InventoryItem` | Contadores y metadatos de inventario (`quantity`, `totalNeeded`, `used`, `pending`, `minStock`, `unit`, `category`, `notes`, `hasImage`). |
| 14 | `/boards/{boardId}/inventoryImages/{itemId}` | `InventoryImage` | Fotografía comprimida de cada artículo de inventario, separada de los contadores. |
| 15 | `/boards/{boardId}/emailSubscriptions/{email}` | `EmailSubscription` | Estado de suscripción (`subscribed`), última notificación enviada (`lastSentAtMs`) y fecha de actualización. |
| 16 | `/boards/{boardId}/ownerMessages/{senderUid}` | `OwnerMessage` | Último mensaje enviado por un usuario aprobado al propietario; documento por `senderUid` para reforzar cooldown de 12 h. |
| 17 | `/boards/{boardId}/logs/{logId}` | `AuditLog` | Registro inmutable de auditoría (`allow update, delete: if false`). |

---

## 3. Límites de validación (`SCHEMA_LIMITS`)

Sincronizados entre `src/types/tracker.ts`, `firebase-blueprint.json` y `firestore.rules`:

| Constante | Valor | Uso |
| --- | --- | --- |
| `ID_PATTERN` / `ID_MAX` | `^[a-zA-Z0-9_-]+$` / `128` | Todos los IDs de documentos y rutas. |
| `EMAIL_MAX` | `128` | Correos normalizados en minúsculas. |
| `DISPLAY_NAME_MAX` / `BOARD_TITLE_MAX` | `80` | Nombres visibles y títulos de tablero. |
| `SERIES_NAME_MAX` | `60` | Nombre de evento repetible. |
| `SERIES_DESCRIPTION_MAX` | `500` | Notas o instrucciones de la serie. |
| `SERIES_CATEGORY_MAX` | `40` | Etiqueta o categoría de la serie. |
| `SERIES_LOCATION_MAX` | `120` | Lugar, sala o enlace de la serie. |
| `SERIES_RESPONSIBLE_MAX` | `80` | Persona o equipo responsable. |
| `SERIES_COMMENT_MAX` | `500` | Texto de cada comentario en `seriesComments`. |
| `LOG_SUMMARY_MAX` | `240` | Resumen en bitácora de auditoría. |
| `INTERVAL_MIN` .. `INTERVAL_MAX` | `1` .. `168` h | Frecuencia de repetición (hasta 1 semana). |
| `DURATION_MIN` .. `DURATION_MAX` | `1` .. `31` días | Ventana temporal del tablero o serie. |
| `REMINDER_OFFSET_MIN` .. `MAX` | `0` .. `180` min | Alerta local en navegador antes de la hora. |
| `EMAIL_LEAD_MIN` .. `EMAIL_LEAD_MAX` | `0` .. `10080` min | Antelación del correo por tablero (default `60`, hasta 7 días). |
| `MAX_OCCURRENCES_PER_SERIES` | `250` | Límite de celdas generadas por serie. |
| `INVENTORY_NAME_MAX` | `80` | Nombre del artículo. |
| `INVENTORY_UNIT_MAX` / `CATEGORY_MAX` | `30` / `40` | Unidad de medida y categoría. |
| `INVENTORY_NOTES_MAX` | `300` | Observaciones del artículo. |
| `INVENTORY_QTY_MAX` | `999999` | Tope numérico para `quantity`, `totalNeeded`, `used`, `pending` y `minStock`. |
| `ITEM_IMAGE_MAX_LEN` | `180000` chars | Longitud máxima del `dataUrl` de foto de inventario. |
| `BOARD_MEDIA_MAX_LEN` | `240000` chars | Longitud máxima del `dataUrl` de avatar o banner. |

---

## 4. Decisiones de diseño destacadas

### Cálculo derivado de `FALTANTE` en inventario
En lugar de almacenar `missing` como un campo editable (lo que podría desincronizarse en ediciones concurrentes), `computeInventoryMissing()` lo calcula siempre de forma pura:

```ts
missing = Math.max(0, totalNeeded - (quantity + used));
```

- `TOTAL NECESARIO` (`totalNeeded`): meta total de unidades.
- `EN INVENTARIO` (`quantity`): unidades disponibles actualmente.
- `USADOS` (`used`): unidades ya consumidas.
- `stock bajo`: alerta independiente que se activa cuando `minStock` está definido y `quantity <= minStock`.

### Acciones soportadas en auditoría (`AuditAction`)
El registro `/boards/{boardId}/logs/{logId}` admite 20 acciones tipadas:

- **Tableros y series**: `board_created`, `board_updated`, `series_created`, `series_renamed`, `series_updated`, `series_deleted`, `series_comment_added`, `series_comment_deleted`.
- **Ocurrencias**: `occurrence_completed`, `occurrence_unchecked`, `occurrence_created`, `occurrence_deleted`.
- **Acceso**: `member_authorized`, `member_revoked`, `access_denied`.
- **Inventario**: `inventory_created`, `inventory_updated`, `inventory_deleted`.
- **Comunicaciones**: `email_reminder_sent`, `owner_message_sent`.

### Prioridades en `EventSeries`
`priority` utiliza el enum cerrado `low | normal | high | critical`.

### Eliminación en cascada segura de comentarios
Cuando un usuario autorizado borra una serie repetible, `firestore.rules` permite borrar también los comentarios asociados mediante la verificación `!existsAfter(.../series/$(existing().seriesId))`, garantizando que ningún colaborador pueda borrar comentarios ajenos de forma aislada pero sí limpiar completamente la serie eliminada.
