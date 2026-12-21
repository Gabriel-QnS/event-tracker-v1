# Seguridad y aislamiento multi-tenant

La seguridad de **CadenceGrid (Rastreador de Eventos)** se aplica en defensa en profundidad: reglas declarativas en **Cloud Firestore**, validación de tokens **Firebase ID** en Express, firmas **HMAC-SHA256**, límites estrictos de tasa y principios de mínimo privilegio en **Google Cloud IAM**.

---

## 1. Modelo de aislamiento multi-tenant

El sistema garantiza **aislamiento total entre propietarios**:

1. **Denegación por defecto**: la primera regla de `firestore.rules` bloquea todo acceso (`match /{document=**} { allow read, write: if false; }`).
2. **Propietario de tablero (`isBoardOwner`)**: solo quien coincide con `boards/{boardId}.ownerId` puede modificar ajustes del tablero, cambiar imágenes (`media`), aprobar o revocar correos en `authorizedEmails` o eliminar el tablero.
3. **Acceso por lista blanca explícita (`isAuthorizedByEmail`)**: ni siquiera conocer un enlace `?boardId=` otorga lectura ni escritura. El usuario debe iniciar sesión con Google con correo verificado (`email_verified == true`) y figurar en `/boards/{boardId}/authorizedEmails/{email}`.
4. **Rol de administrador principal (`isAdmin`)**: gestiona el directorio global `/globalAuthorized/{email}` y los tableros de su propiedad. No tiene privilegios de lectura ni administración sobre los tableros privados de otros usuarios.

> **Nota sobre evolución respecto a `security_spec.md` inicial**: la especificación base nació antes de añadir colaboración por lista blanca de correo, inventario y correos automáticos. El archivo `firestore.rules` vigente incorpora esas ampliaciones manteniendo todas las invariantes de denegación por defecto, validación de esquema, autoría e inmutabilidad de logs.

---

## 2. Reglas clave en `firestore.rules`

- **Autenticación y correo verificado**: todas las operaciones requieren `request.auth != null` y las escrituras sensibles exigen `request.auth.token.email_verified == true`.
- **Validación estricta de claves (`hasAll` + `hasOnly`)**: impide inyectar campos ocultos o inesperados (*shadow fields*) como `isAdmin: true`.
- **Validación de IDs y formatos**: todos los identificadores cumplen `^[a-zA-Z0-9_-]+$` (`<= 128`), los colores cumplen `^#[0-9a-fA-F]{6}$`, las fechas cumplen formato ISO local y las imágenes solo aceptan `^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$`.
- **Inmutabilidad de propiedad y creación**: `ownerId` y `createdAt` en `boards/{boardId}` no pueden alterarse tras la creación.
- **Bitácora estrictamente append-only**: `/boards/{boardId}/logs/{logId}` prohíbe `update` y `delete` (`if false`) y exige `actorUid == request.auth.uid`.
- **Límite de mensajería reforzado en base de datos**: `/boards/{boardId}/ownerMessages/{senderUid}` obliga a que cada nuevo mensaje cumpla:

  ```cel
  request.time >= existing().sentAt + duration.value(12, 'h')
  ```

- **Eliminación en cascada segura para comentarios**: los colaboradores solo pueden borrar un comentario ajeno si la serie padre deja de existir en la misma operación (`!existsAfter(.../series/$(existing().seriesId))`).
- **Validación estática con ESLint**: las reglas se auditan con `@firebase/eslint-plugin-security-rules` ejecutando:

  ```bash
  npx eslint firestore.rules
  ```

---

## 3. Seguridad del servidor Express (`server.ts`)

### Autenticación de peticiones (`requireFirebaseAuth`)
Todas las rutas protegidas de `/api/email/*` (excepto el enlace público firmado `/api/email/unsubscribe`) exigen la cabecera:

```http
Authorization: Bearer <Firebase_ID_Token>
```

El servidor verifica el token mediante `firebase-admin/auth` (`adminAuth.verifyIdToken`).

### Verificación de permisos como el usuario llamante
Antes de ejecutar acciones como enviar un recordatorio o permitir un mensaje al propietario, `server.ts` consulta Firestore mediante la **REST API usando el ID Token del propio usuario** (`fetchFirestoreDocAsUser`). De este modo, **Firestore Rules sigue siendo el árbitro final** de autorización incluso en el backend.

### Enlaces de desuscripción firmados (HMAC-SHA256)
- Cada correo de recordatorio incluye un enlace con token `base64url(payload).hmac_sha256_sig`.
- El payload contiene `b` (`boardId`), `e` (`email` normalizado) y `x` (expiración a **90 días**).
- La verificación usa **`crypto.timingSafeEqual`** para prevenir ataques de temporización (*timing attacks*).
- La clave `UNSUBSCRIBE_SECRET` se lee desde variables de entorno (mínimo 16 caracteres). Si no se define, el servidor genera un valor aleatorio en memoria al iniciar (recomendado definir una clave persistente en producción para no invalidar enlaces tras reinicios).

### Sanitización y prevención de XSS / Header Injection
- `sanitizeHeader()`: elimina saltos de línea `\r` / `\n` y recorta longitudes en asuntos y nombres de correo para bloquear inyección de cabeceras SMTP.
- `escapeHtml()`: escapa `&`, `<`, `>`, `"` y `'` antes de renderizar datos en correos HTML o en la página de confirmación de desuscripción.
- `express.json({ limit: '64kb' })`: protege las rutas API frente a payloads excesivos.
- Las credenciales SMTP y el estado de secretos **nunca** se devuelven al frontend (solo el booleano `configured`).

### Límite de tasa doble (1 mensaje cada 12 horas)
Para `/api/email/contact-owner`, el límite se aplica en **tres capas**:
1. Caché en memoria en `server.ts` (`ownerMessageLastSentByUid`) para bloqueo inmediato (`HTTP 429`).
2. Comprobación contra el timestamp `sentAt` persistido en Firestore (`boards/{boardId}/ownerMessages/{senderUid}`), haciendo que el límite **sobreviva a reinicios del servidor**.
3. Regla de seguridad nativa en `firestore.rules` (`request.time >= existing().sentAt + duration.value(12, 'h')`).

---

## 4. Mínimo privilegio en IAM (programador automático)

El programador de correos en segundo plano (`runBackgroundReminderSweep`) utiliza **Application Default Credentials (ADC)** a través de `firebase-admin/firestore` sin archivos JSON de llaves privadas:

- Solo requiere el rol **`roles/datastore.user`** asignado a la cuenta de servicio que ejecuta el servidor (`<YOUR_SERVICE_ACCOUNT_EMAIL>`).
- Si el entorno aún no tiene ese permiso, el servidor **no se bloquea**: captura `PERMISSION_DENIED`, reporta `backgroundEnabled: false` en `/api/email/status` y aplica un *backoff* de 15 minutos antes de volver a comprobar.

---

## 5. Buenas prácticas aplicadas al repositorio

- Cero secretos o contraseñas en código fuente (`.env.example` solo documenta claves vacías/placeholder).
- Manejo explícito de errores de Firestore en cliente (`handleFirestoreError`) sin ocultar fallos de permisos.
- Revisión recomendada antes de publicar un fork en GitHub: verificar que `OWNER_EMAIL` / `ADMIN_EMAIL` apunte a tu cuenta y que no se versionen `.env` ni credenciales SMTP.
