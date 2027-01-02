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
| `GOOGLE_CLIENT_ID` | Recomendada | Cuentas nuevas solo con Google (apartado 5). Sin ella se siguen creando con usuario y contraseña |
| `MAIL_SCRIPT_URL` | No | Código de verificación por correo desde tu Gmail (apartado 6). Sin ella no se pide código |
| `AOYTASKS_API_KEY`, `AOYTASKS_SECRET` | No | Anuncios y tareas de AoyTasks (apartado 7). Sin las dos se ve el anuncio de prueba |
| `OIII_API_KEY`, `OIII_SECRET` | No | Lo mismo con oiii |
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

Desde ese momento las cuentas nuevas solo se crean con Google y hace falta tenerlo vinculado para retirar. Las dos reglas, y la de una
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

## 7. Anuncios de AoyTasks y oiii

1. En [My Apps](https://aoytasks.com/publisher/apps) crea la app: URL `https://worldpuzz.com`, moneda `CPZ`, 4 decimales.
2. **Exchange Rate** son los CPZ que recibe el usuario por cada dólar que te pagan a ti, además del premio que desbloquea. Con 1 CPZ = 0,001 USDT,
   `1000` le daría todo, `300` el 30 % y `1` casi nada. Si cambias el valor del CPZ en Ajustes, cambia también este número.
3. **Postback URL**: `https://worldpuzz.com/api/aoytasks/postback`. AoyTasks solo admite el dominio registrado, y `render.yaml` reenvía esa dirección a la API. Si cambia la API, cámbiala también ahí.
4. Completa **Verify ownership**.
5. En Render, en la API, pon la clave de la app en `AOYTASKS_API_KEY` y la Secret Key en `AOYTASKS_SECRET`. No publiques la Secret Key: quien la tenga puede crear saldo.
6. Haz una tarea con tu cuenta y comprueba que se desbloquea el premio. Si no, en los registros de Render sale el motivo.

**oiii** ([guía](https://oiii.si/docs.php)) se conecta igual: Postback URL `https://worldpuzz.com/api/oiii/postback`, los mismos valores de moneda, y sus claves en `OIII_API_KEY` y `OIII_SECRET`.
Con las dos redes en marcha, el usuario elige en cuál hace la tarea.

Si la red anula una tarea, se descuentan sus CPZ al usuario. Para Lootably el aviso va a `/api/lootably/postback` con sus parámetros.

## Otras opciones

**Todo en un servidor propio.** `npm install && npm run build && npm start` sirve la API y la web en el mismo
puerto. Pon delante Nginx o Caddy con HTTPS y reenvía también `/ws` con las cabeceras `Upgrade` y `Connection`.

**Docker.** `docker build -t worldpuz . && docker run -p 4000:4000 -e DATABASE_URL=... -e ADMIN_PASSWORD=... worldpuz`
