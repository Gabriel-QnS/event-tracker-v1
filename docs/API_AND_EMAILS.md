# API REST y sistema de correos electrónicos

El backend Express (`server.ts`) gestiona la entrega de recordatorios SMTP, la desuscripción en un clic, la mensajería al propietario y el programador automático en segundo plano.

---

## 1. Catálogo de endpoints (`/api/email/*`)

| Método | Ruta | Autenticación | Propósito |
| --- | --- | --- | --- |
| `GET` | `/api/email/status` | Firebase ID Token | Estado del servicio SMTP y del programador en segundo plano (sin exponer secretos). |
| `POST` | `/api/email/next-event` | Firebase ID Token + propietario | Envía manualmente/desde cliente el recordatorio del próximo evento a una cuenta autorizada. |
| `GET` | `/api/email/unsubscribe?token=...` | Token HMAC-SHA256 | Cancela la suscripción a recordatorios de un tablero en un clic y devuelve página HTML de confirmación. |
| `POST` | `/api/email/check-unsub` | Firebase ID Token | Permite al cliente sincronizar si el usuario se dio de baja desde el enlace del correo. |
| `POST` | `/api/email/resubscribe` | Firebase ID Token | Elimina al usuario del caché de baja del servidor al reactivar recordatorios. |
| `POST` | `/api/email/contact-owner` | Firebase ID Token + autorizado | Envía un mensaje directo al propietario principal (límite: 1 cada 12 h). |

---

## 2. Detalle de contratos

### `GET /api/email/status`
Respuesta `200 OK`:

```json
{
  "configured": true,
  "ownerEmail": "<OWNER_EMAIL>",
  "cooldownHours": 12,
  "backgroundEnabled": true,
  "intervalMinutes": 10
}
```

- Cuando `backgroundEnabled` es `true`, el frontend **omite** el auto-envío desde el navegador para evitar duplicados.

### `POST /api/email/next-event`
Body requerido:

```json
{
  "boardId": "board_abc123",
  "boardTitle": "Operación Semanal",
  "recipientEmail": "colaborador@example.com",
  "nextEvent": {
    "seriesName": "Revisión principal",
    "scheduledLabel": "21 dic, 09:00 a. m.",
    "dayNumber": 2,
    "intervalHours": 8,
    "leadMinutes": 60
  },
  "lang": "es"
}
```

Validaciones en servidor:
- El usuario llamante debe ser el `ownerId` del tablero (verificado vía Firestore REST API con su propio token).
- `recipientEmail` debe existir en `authorizedEmails` del tablero.
- El correo incluye **únicamente** la información del siguiente evento pendiente y un enlace de baja firmado con HMAC-SHA256.

### `GET /api/email/unsubscribe?token=<payload>.<sig>`
- Verifica la firma con `crypto.timingSafeEqual` y comprueba la vigencia de **90 días**.
- Marca la clave `boardId::email` en caché en memoria (`unsubscribedKeys`).
- Persiste de forma *best-effort* `subscribed: false` en `/boards/{boardId}/emailSubscriptions/{email}` mediante `adminDb`.
- Si no tiene permisos IAM en ese momento, el estado queda en caché y se sincroniza automáticamente la próxima vez que el usuario abra la app (`POST /api/email/check-unsub`).
- Devuelve HTML limpio en español con botón de regreso a `/?boardId=<id>&emailUnsub=1`.

### `POST /api/email/check-unsub` y `POST /api/email/resubscribe`
Body:

```json
{
  "boardId": "board_abc123"
}
```

Respuestas:
- `check-unsub`: `{ "unsubscribed": true | false }`
- `resubscribe`: `{ "subscribed": true }`

### `POST /api/email/contact-owner`
Body requerido:

```json
{
  "boardId": "board_abc123",
  "boardTitle": "Operación Semanal",
  "subject": "Duda sobre el turno del día 3",
  "message": "Hola, ¿podemos ajustar el horario de la tarde?"
}
```

Límites y validaciones:
- Solo cuentas aprobadas en `boards/{boardId}/authorizedEmails/{senderEmail}` pueden enviar (`403` en caso contrario).
- `subject`: `1–100` caracteres (sanitizado contra saltos de línea).
- `message`: `1–1000` caracteres.
- **Rate limit**: 1 mensaje cada 12 horas por `senderUid` (`429 Too Many Requests` incluyendo `nextAllowedAtMs` y `retryAfterMs`).
- Si SMTP está configurado, entrega correo al `OWNER_EMAIL`; guarda el registro en `ownerMessages/{senderUid}` y audita `owner_message_sent`.

---

## 3. Programador automático en segundo plano

Implementado en `runBackgroundReminderSweep()` dentro de `server.ts`, diseñado para que los recordatorios funcionen **sin que el propietario tenga la pestaña abierta en la PC**:

1. **Intervalo configurable**: `EMAIL_CHECK_INTERVAL_MINUTES` (por defecto **10 minutos**).
2. **Ahorro de cuota**:
   - No consulta Firestore si `SMTP_*` no está configurado.
   - Si recibe `PERMISSION_DENIED` (falta `roles/datastore.user`), detiene los intentos durante **15 minutos** (*backoff*) y mantiene `backgroundEnabled: false`.
   - En cada barrido solo lee ocurrencias pendientes (`completed == false`).
3. **Antelación por tablero**: respeta `emailReminderLeadMinutes` de cada tablero (`0` a `10080` min; por defecto `60` min).
4. **Deduplicación**: verifica `lastSentAtMs` en Firestore y mantiene control en memoria para enviar **exactamente un aviso por cada próximo evento** a cada usuario con `subscribed == true`.
5. **Trazabilidad**: registra `email_reminder_sent` en `/boards/{boardId}/logs` con `actorName: 'Sistema automático'`.
6. **Idioma y zona horaria**: usa `DEFAULT_EMAIL_LANG` (`es` o `en`) y `APP_TIMEZONE` (por defecto `UTC`).

---

## 4. Configuración SMTP recomendada

El servidor utiliza **Nodemailer** y soporta cualquier proveedor SMTP estándar:

- `SMTP_PORT=465` activa conexión TLS implícita (`secure: true`).
- `SMTP_PORT=587` utiliza STARTTLS (recomendado para Gmail con contraseña de aplicación, Brevo, Resend SMTP, Mailgun, etc.).
- Para desarrollo local sin envío real, es posible usar Mailpit/MailHog en `1025` o dejar `SMTP_HOST` vacío (el sistema degrada con gracia sin fallar).
