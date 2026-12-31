# Publicar Worldpuz

La web tiene tres partes: el **frontend** (Vercel), la **API** (Render u otro servidor Node que esté
siempre encendido) y la **base de datos** (Supabase). La API usa WebSocket, así que no puede ir en las
funciones de Vercel.

## 1. Copia de seguridad

Si ya hay datos en Supabase, haz una copia antes de publicar. Con el plan gratuito no hay copias
automáticas; se puede hacer con `pg_dump "$DATABASE_URL" > copia.sql`. En el primer arranque la API
actualiza las tablas y pasa las recompensas a CoinsPuzz, y la versión anterior ya no debe usarse con esa base.

## 2. API en Render

Crea o actualiza un *Web Service* conectado al repositorio:

| Campo | Valor |
|---|---|
| Root Directory | `proyect/worldpuz` |
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |

Variables de entorno:

| Variable | Obligatoria | Para qué |
|---|---|---|
| `DATABASE_URL` | Sí | En Supabase, *Connect, Session pooler*. La conexión cifrada se activa sola |
| `JWT_SECRET` | Recomendada | Texto aleatorio de 32 caracteres o más que firma las sesiones. Si falta o es más corto, se genera uno y se guarda en la base |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | La primera vez | Cuenta del panel, con una contraseña de 10 caracteres o más. Se usan al crearla, o si la cuenta aún tiene la contraseña inicial pública. Sin contraseña válida se genera una y sale en los registros |
| `UPLOADS_DIR` | Si hay disco | Carpeta de imágenes subidas |
| `GOOGLE_CLIENT_ID` | Recomendada | Cuentas nuevas solo con Google (apartado 5). Sin ella se siguen creando con usuario y contraseña |
| `BREVO_API_KEY`, `MAIL_FROM` | No | Código de verificación por correo (apartado 6). Sin las dos no se pide código |

`PORT` lo pone la plataforma.

**Archivos subidos.** Los comprobantes de depósito se guardan en la base de datos. Sin un disco persistente,
Render borra en cada publicación las imágenes de soporte y los puzzles nuevos subidos desde el panel. Para conservarlos añade un
disco (requiere un plan de pago) y apunta `UPLOADS_DIR` a su ruta. Las 26 ilustraciones incluidas no se ven afectadas.

**Arranque lento.** En el plan gratuito la API se duerme sin visitas y tarda cerca de un minuto en
despertar. La web muestra un aviso mientras tanto y conecta sola.

## 3. Frontend en Vercel

- Root Directory: `proyect/worldpuz`. El resto está en `vercel.json`.
- Variable `VITE_API_URL` con la dirección de la API, por ejemplo `https://tu-api.onrender.com`, sin barra final.
  Hay que volver a publicar cada vez que cambie, y poner la misma dirección en `Content-Security-Policy`, dentro de `vercel.json`:
  el navegador bloquea cualquier otra.

Vercel publica al unir cambios en `main`. Publica primero la API y después la web, porque la web nueva
necesita la API nueva.

## 4. Comprobación

1. `https://TU-API/api/health` responde.
2. En `/admin`, cambia la contraseña en **Ajustes, Seguridad**.
3. En **Ajustes**, revisa el valor de CoinsPuzz. En **Finanzas, Configurar depósitos**, escribe tus direcciones y
   abre los depósitos cuando quieras recibirlos.
4. Crea una cuenta, completa un puzzle, mira el anuncio y gira la ruleta.

No ejecutes `npm run smoke` contra la base de producción: crea usuarios y cambia ajustes.

## 5. Google

1. En [Google Auth Platform](https://console.cloud.google.com/auth/overview) crea un proyecto y rellena la marca: nombre, correo de
   soporte y público **Externo**.
2. En **Audience / Público**, pulsa **Publicar app**. En modo de prueba solo entran las personas que añadas a mano.
3. En **Clients / Clientes**, crea uno de tipo **Aplicación web**. En **Orígenes autorizados de JavaScript** escribe la dirección de la web,
   `https://worldpuz.vercel.app`, sin barra final. No hacen falta URI de redirección.
4. Copia el ID de cliente (termina en `.apps.googleusercontent.com`) en la variable `GOOGLE_CLIENT_ID` de Render y guarda. El secreto no se usa.
5. Google puede tardar desde 5 minutos hasta unas horas en aplicar el origen. Después prueba a crear una cuenta desde un móvil.

Desde ese momento las cuentas nuevas solo se crean con Google y hace falta tenerlo vinculado para retirar. Las dos reglas, y la de una
cuenta por teléfono, se quitan en **Ajustes, Cuentas**.

## 6. Código de verificación por correo

Los correos salen por [Brevo](https://www.brevo.com), que se usa por HTTPS: Render cierra los puertos de correo normales en su plan gratuito.

1. Crea una cuenta gratuita (300 correos al día).
2. En **Settings, Senders, Domains, IPs, Senders** añade el correo que enviará los códigos y confírmalo con el código que recibe.
3. Crea una clave en [SMTP & API, API keys](https://account.brevo.com/advanced/api).
4. En **Security, Authorised IPs**, desactiva el bloqueo de direcciones desconocidas para la API si está activo: la dirección de Render puede cambiar.
5. En Render pon `BREVO_API_KEY` con la clave y `MAIL_FROM` con el correo confirmado. La clave es secreta: no la pongas en el repositorio ni en Vercel.

Con un correo de Gmail, Brevo cambia la dirección del remitente por una suya y algunos códigos pueden caer en spam. Con un dominio propio
verificado en Brevo llegan mejor. Si los correos fallan, el código se quita en **Ajustes, Cuentas**.

## Otras opciones

**Todo en un servidor propio.** `npm install && npm run build && npm start` sirve la API y la web en el mismo
puerto. Pon delante Nginx o Caddy con HTTPS y reenvía también `/ws` con las cabeceras `Upgrade` y `Connection`.

**Docker.** `docker build -t worldpuz . && docker run -p 4000:4000 -e DATABASE_URL=... -e ADMIN_PASSWORD=... worldpuz`
