# Despliegue, configuración y costos

Guía paso a paso para levantar **CadenceGrid (Rastreador de Eventos)** desde un repositorio de GitHub en desarrollo local o producción, con recomendaciones para operar dentro de la cuota gratuita de Firebase.

---

## 1. Requisitos previos

- **Node.js** 20+ (o 22 LTS recomendado) y `npm`.
- Proyecto en **Firebase / Google Cloud** con:
  - **Firebase Authentication** -> proveedor **Google** habilitado.
  - **Cloud Firestore** (base de datos creada).
- Opcional para correos: una cuenta **SMTP** (Gmail con *App Password*, Brevo, Mailgun, Resend SMTP, etc.).

---

## 2. Instalación local

```bash
git clone <URL_DE_TU_REPOSITORIO>
cd <CARPETA_DEL_PROYECTO>
npm install
cp .env.example .env
```

### Configuración web de Firebase (`firebase-applet-config.json`)
`firebase-applet-config.json` está excluido en `.gitignore` para evitar subir la configuración de tu proyecto a GitHub. Copia la plantilla y rellena tus valores reales:

```bash
cp firebase-applet-config.example.json firebase-applet-config.json
```

> El servidor (`server.ts`) y el cliente (`src/lib/firebase.ts`) leen `projectId` y `firestoreDatabaseId` de este archivo.

### Adaptar el correo propietario / administrador
Si despliegas el proyecto para tu propia cuenta, actualiza el correo propietario en:
1. Variable `OWNER_EMAIL` en `.env`.
2. Constante `ADMIN_EMAIL` en `src/types/tracker.ts`.
3. Función `isAdmin()` en `firestore.rules`.
4. Valor por defecto `DEFAULT_OWNER_EMAIL` en `server.ts`.

---

## 3. Variables de entorno (`.env`)

| Variable | Requerida | Por defecto | Descripción |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | Puerto HTTP de Express. |
| `APP_URL` | Recomendada | Host del request | URL base pública para enlaces de retorno y desuscripción. |
| `OWNER_EMAIL` | Recomendada | `DEFAULT_OWNER_EMAIL` | Buzón que recibe los mensajes de `/api/email/contact-owner`. |
| `SMTP_HOST` | Para correos | — | Host SMTP (ej. `smtp.gmail.com`). |
| `SMTP_PORT` | Para correos | `587` | `587` (STARTTLS) o `465` (TLS). |
| `SMTP_USER` | Para correos | — | Usuario SMTP. |
| `SMTP_PASS` | Para correos | — | Contraseña o *App Password* SMTP (solo servidor). |
| `SMTP_FROM` | Para correos | `SMTP_USER` | Dirección remitente (`Nombre <correo@dominio>`). |
| `UNSUBSCRIBE_SECRET` | Recomendada en prod | Aleatorio por arranque | Clave HMAC-SHA256 (>= 16 chars) para enlaces de baja persistentes tras reinicios. |
| `EMAIL_CHECK_INTERVAL_MINUTES` | No | `10` | Frecuencia del barrido automático en minutos. |
| `APP_TIMEZONE` | No | `UTC` | Zona horaria usada al formatear fechas en correos automáticos (ej. `America/Caracas`, `America/Bogota`, `America/Madrid`). |
| `DEFAULT_EMAIL_LANG` | No | `es` | Idioma por defecto de los recordatorios automáticos (`es` o `en`). |

> No almacenes valores reales de `SMTP_PASS` ni `UNSUBSCRIBE_SECRET` dentro del repositorio Git.

---

## 4. Validar y desplegar `firestore.rules`

Antes de desplegar reglas en Firebase:

```bash
# 1. Validación estática de seguridad con ESLint
npx eslint firestore.rules

# 2. Despliegue (usando Firebase CLI)
firebase deploy --only firestore:rules
```

---

## 5. Habilitar el programador automático de correos en producción

Para que `server.ts` envíe recordatorios automáticos sin tener el navegador abierto:

1. Configura las variables `SMTP_*`, `APP_URL` y `UNSUBSCRIBE_SECRET` en el entorno del servidor.
2. Verifica que el entorno tenga **Application Default Credentials (ADC)** y asigna el rol mínimo **`roles/datastore.user`** a la cuenta de servicio que ejecuta la aplicación:

   ```bash
   gcloud projects add-iam-policy-binding <YOUR_PROJECT_ID> \
     --member="serviceAccount:<YOUR_SERVICE_ACCOUNT_EMAIL>" \
     --role="roles/datastore.user"
   ```

3. Reinicia el servidor y comprueba `GET /api/email/status`: debe responder con `"configured": true` y `"backgroundEnabled": true`.

---

## 6. Scripts y verificación

| Comando | Acción |
| --- | --- |
| `npm run dev` | Levanta Express + Vite middlewares en `http://localhost:3000`. |
| `npm run lint` | Ejecuta `tsc --noEmit` para validar tipos en todo el proyecto. |
| `npx eslint firestore.rules` | Audita las reglas de seguridad de Firestore. |
| `npm run build` | Compila el frontend de producción hacia `dist/`. |
| `NODE_ENV=production npm start` | Inicia Express sirviendo `dist/`, API `/api/email/*` y scheduler. |
| `npm run clean` | Elimina artefactos de build (`dist`, `server.js`). |

---

## 7. Control de costos y cuotas gratuitas

El diseño prioriza mantenerse cómodamente dentro de las capas gratuitas para uso personal o equipos pequeños:

- **Firestore**: con tráfico bajo (decenas de lecturas/escrituras al día) y usando listeners acotados + filtro `completed == false` en el programador, el consumo queda muy por debajo del límite gratuito estándar de Cloud Firestore (`50,000` lecturas y `20,000` escrituras diarias en el tier Spark / cuota gratuita base).
- **Recomendación en Google Cloud**: si el proyecto tiene facturación vinculada (necesaria en algunas configuraciones Enterprise/Cloud Run), configura una **alerta de presupuesto** (*Budget Alert*) de `$1 USD` en Google Cloud Console y revisa el uso mensual desde la consola de Firebase.
- **Alojamiento continuo vs. bajo demanda**: el programador automático con `setInterval` dentro de `server.ts` requiere un proceso activo; en servicios *serverless* que escalan a cero (como Cloud Run sin *always-on CPU*), conviene configurar un disparador externo (ej. Cloud Scheduler) o usar un host siempre encendido si necesitas puntualidad exacta en cada ventana de 10 minutos.
- **SMTP gratuito**: proveedores como Gmail (con *App Password* para uso personal), Brevo o Resend ofrecen cuotas gratuitas suficientes para recordatorios periódicos a equipos pequeños.
