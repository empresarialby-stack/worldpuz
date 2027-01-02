# Publicar Worldpuzz

La web tiene tres partes: el **frontend** (Render o Vercel), la **API** (Render u otro servidor Node que esté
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
| `GOOGLE_CLIENT_ID` | Recomendada | Entrar con Google y confirmar las cuentas creadas a mano (apartado 5). Sin ella no se confirma ninguna |
| `MAIL_SCRIPT_URL` | No | Código de verificación por correo desde tu Gmail (apartado 6). Sin ella no se pide código |
| `OIII_API_KEY`, `OIII_SECRET` | No | Anuncios y tareas de oiii (apartado 7). Sin las dos se ve el anuncio de prueba |
| `OIII_API_TOKEN` | No | Abre un anuncio de oiii directamente, sin elegirlo de una lista |
| `LOOTABLY_WALL_URL`, `LOOTABLY_SECRET` | No | Lo mismo con Lootably, si algún día aceptan la web |

`PORT` lo pone la plataforma.

**Archivos subidos.** Los comprobantes de depósito se guardan en la base de datos. Sin un disco persistente,
Render borra en cada publicación las imágenes de soporte y los puzzles nuevos subidos desde el panel. Para conservarlos añade un
disco (requiere un plan de pago) y apunta `UPLOADS_DIR` a su ruta. Las 26 ilustraciones incluidas no se ven afectadas.

**Arranque lento.** En el plan gratuito la API se duerme sin visitas y tarda cerca de un minuto en
despertar. La web muestra un aviso mientras tanto y conecta sola.

## 3. Frontend

### En Render, con el dominio worldpuzz.com

El archivo [render.yaml](../../render.yaml) crea la web con sus cabeceras, sus rutas y el dominio. La API no está en él y no cambia.

1. Abre <https://render.com/deploy?repo=https://github.com/empresarialby-stack/worldpuz> y pulsa **Deploy Blueprint**. Crea `worldpuzz-web`, un sitio estático gratuito.
2. En Porkbun, **DNS** del dominio: borra los registros de tipo ALIAS, CNAME, A y AAAA de la raíz, `www` y `*`. Añade un **ALIAS** con el host vacío y un
   **CNAME** con el host `www`, los dos hacia la dirección `.onrender.com` de `worldpuzz-web`. No toques los MX ni los TXT: son del correo.
3. En Render, `worldpuzz-web`, **Settings, Custom Domains**, pulsa **Verify**. El certificado se crea solo.
4. Añade `https://worldpuzz.com` a los orígenes de Google (apartado 5). Sin eso nadie puede entrar con Google en el dominio.

Si cambia la dirección de la API, cámbiala en `VITE_API_URL` y en `Content-Security-Policy`, las dos en `render.yaml`.
Las cabeceras de `render.yaml` y `vercel.json` tienen que ser iguales.

### En Vercel

- Root Directory: `proyect/worldpuz`. El resto está en `vercel.json`.
- Variable `VITE_API_URL` con la dirección de la API, por ejemplo `https://tu-api.onrender.com`, sin barra final.
  Hay que volver a publicar cada vez que cambie, y poner la misma dirección en `Content-Security-Policy`, dentro de `vercel.json`:
  el navegador bloquea cualquier otra.
- Para usar aquí el dominio, añádelo en **Settings, Domains** y copia en Porkbun los registros que enseñe Vercel.

Las dos publican al unir cambios en `main`. La web nueva necesita la API nueva, así que puede fallar unos minutos mientras termina la API.

## 4. Comprobación

1. `https://TU-API/api/health` responde.
2. En `/admin`, cambia la contraseña en **Ajustes, Seguridad**.
3. En **Ajustes**, revisa el valor de CoinsPuzz. En **Finanzas, Configurar depósitos**, escribe tus direcciones y
   abre los depósitos cuando quieras recibirlos.
4. Crea una cuenta, completa un puzzle, mira el anuncio y recibe la racha en Tareas.

No ejecutes `npm run smoke` contra la base de producción: crea usuarios y cambia ajustes.

## 5. Google

1. En [Google Auth Platform](https://console.cloud.google.com/auth/overview) crea un proyecto y rellena la marca: nombre, correo de
   soporte y público **Externo**.
2. En **Audience / Público**, pulsa **Publicar app**. En modo de prueba solo entran las personas que añadas a mano.
3. En **Clients / Clientes**, crea uno de tipo **Aplicación web**. En **Orígenes autorizados de JavaScript** escribe la dirección de la web,
   `https://worldpuzz.com`, sin barra final, y deja también `https://worldpuz.vercel.app` mientras se use. No hacen falta URI de redirección.
4. Copia el ID de cliente (termina en `.apps.googleusercontent.com`) en la variable `GOOGLE_CLIENT_ID` de Render y guarda. El secreto no se usa.
5. Google puede tardar desde 5 minutos hasta unas horas en aplicar el origen. Después prueba a crear una cuenta desde un móvil.

Desde ese momento se puede entrar con Google, y quien crea su cuenta a mano tiene que confirmarla para jugar y retirar. Estas reglas, y la de una
cuenta por teléfono, se quitan en **Ajustes, Cuentas**.

## 6. Código de verificación por correo

Los códigos salen de tu Gmail con un script tuyo de Google. No se usa una contraseña de aplicación porque Render cierra los
puertos de correo en su plan gratuito.

1. Entra en [script.google.com](https://script.google.com/home/projects/create) con el Gmail que enviará los códigos.
2. Borra lo que haya, pega [gmail-codigos.gs](server/tools/gmail-codigos.gs) y guarda.
3. **Implementar, Nueva implementación**, tipo **Aplicación web**. Ejecutar como **Yo**. Acceso: **Cualquier persona**, no la opción que añade «con una cuenta de Google».
4. Da permiso. Google avisa de que la aplicación no está verificada porque el script es tuyo: **Configuración avanzada, Ir a…**
5. Copia la dirección que termina en `/exec` en la variable `MAIL_SCRIPT_URL` de Render. No la publiques.

Un Gmail normal manda hasta 100 códigos al día. Si los correos fallan, el motivo sale en los registros de Render, y el código se
quita en **Ajustes, Cuentas**.

## 7. Anuncios de oiii

1. En [oiii](https://oiii.si/) crea la app: URL `https://worldpuzz.com`, moneda `CPZ`, 4 decimales.
2. Las **unidades por dólar** son los CPZ que recibe el usuario por cada dólar que te pagan a ti, además del premio que desbloquea. Con 1 CPZ = 0,001 USDT,
   `1000` le daría todo, `300` el 30 % y `1` casi nada. Si cambias el valor del CPZ en Ajustes, cambia también este número.
3. **Postback URL**: `https://worldpuzz.com/api/oiii/postback`. `render.yaml` la reenvía a la API. Si cambia la API, cámbiala también ahí.
4. En Render, en la API, pon la clave de la app en `OIII_API_KEY` y la Secret Key en `OIII_SECRET`. No publiques la Secret Key: quien la tenga puede crear saldo.
5. Para que el anuncio se abra solo, sin elegirlo de una lista, activa **Allow API** en la app de oiii y pon su Bearer token en `OIII_API_TOKEN`. Sin él sale la lista.
6. Envía un postback de prueba desde oiii: debe responder `ok`. Después haz una tarea con tu cuenta y comprueba que se desbloquea el premio.

Si la red anula una tarea, se descuentan sus CPZ al usuario. Para Lootably el aviso va a `/api/lootably/postback` con sus parámetros.
AoyTasks se retiró: sus claves (`AOYTASKS_API_KEY`, `AOYTASKS_SECRET`) solo sirven para avisos de tareas ya hechas y se pueden borrar de Render pasado un mes.

## Otras opciones

**Todo en un servidor propio.** `npm install && npm run build && npm start` sirve la API y la web en el mismo
puerto. Pon delante Nginx o Caddy con HTTPS y reenvía también `/ws` con las cabeceras `Upgrade` y `Connection`.

**Docker.** `docker build -t worldpuz . && docker run -p 4000:4000 -e DATABASE_URL=... -e ADMIN_PASSWORD=... worldpuz`
