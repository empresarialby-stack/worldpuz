# Despliegue de Worldpuz

Worldpuz es una **aplicación de pila completa**: React (frontend) + Node.js/Express (backend) +
base de datos relacional con **datos persistentes** y **WebSockets**. Esto determina qué
plataformas son compatibles:

> ⚠️ **Importante sobre Vercel / Netlify / funciones serverless**
> Estas plataformas ejecutan "builds" estáticos o funciones efímeras. Son perfectas para el
> **frontend**, pero **no pueden alojar el backend** de Worldpuz tal cual: una base de datos
> **PostgreSQL obligatorio**: define `DATABASE_URL` (Render ofrece bases gestionadas;
> el Blueprint `render.yaml` crea una y la conecta sola). Con base gestionada los datos
> persisten entre despliegues; el disco solo hace falta para las imágenes subidas
> (`UPLOADS_DIR`).

---

## Opción A — Servidor propio (VPS) · recomendada para producción

```bash
# En el servidor (Ubuntu/Debian con Node 20+):
unzip worldpuz.zip && cd worldpuz
npm install          # instala server y client (workspaces)
npm run build        # compila el frontend
npm start            # API + aplicación en http://0.0.0.0:4000

# Proceso persistente con PM2:
npm install -g pm2
pm2 start npm --name worldpuz -- start
pm2 save && pm2 startup
```

Nginx como proxy inverso (incluye WebSocket):

```nginx
server {
  listen 80;
  server_name worldpuz.com;
  client_max_body_size 5m;

  location /ws {                       # WebSocket
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
  }
  location / {
    proxy_pass http://127.0.0.1:4000;  # API + frontend compilado
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Termina HTTPS con certbot (`certbot --nginx`) y configura `server/.env` (JWT_SECRET,
ADMIN_PASSWORD, etc.).

## Opción B — Docker (Railway, Render, Fly.io, VPS, Cloud Run)

El proyecto incluye `Dockerfile` listo para usar:

```bash
docker build -t worldpuz .
docker run -p 4000:4000 -e JWT_SECRET=cambia-esto -e ADMIN_PASSWORD=TuClaveSegura worldpuz
```

En Railway/Render/Fly basta con conectar el repositorio: detectan el Dockerfile automáticamente.
Monta un volumen para `server/data/` si la plataforma lo permite (persistencia de la base de datos).

## Opción C — Railway / Render sin Docker (Node de larga duración)

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- Variable `PORT` la inyecta la plataforma (el servidor la usa automáticamente).

## Opción D — Frontend estático (Vercel / Netlify) + backend aparte

El archivo `vercel.json` incluido configura Vercel para compilar y servir **solo el frontend**
(`client/dist`). En este escenario la aplicación funciona en **modo demo local**: al detectar que
no hay backend (`/api/config` sin respuesta), el cliente conmuta a un motor local en el navegador
(`client/src/local/`) que replica toda la API — registro, login, juego, cartera, depósitos,
retiros, referidos, soporte y panel admin. Los datos viven en el `localStorage` de cada
visitante (no se comparten entre dispositivos) y la interfaz muestra un banner «Modo demo local».
Credenciales sembradas: admin `admin / Worldpuz2026!`, demo `demo / Demo1234!`.

> **Nota sobre contextos HTTP**: el motor local usaba `crypto.subtle` para el hash de
> contraseñas, una API que solo existe en contextos seguros (HTTPS o localhost); en previews
> servidos por HTTP el arranque fallaba y la pantalla quedaba en blanco. Ahora usa `js-sha256`
> (SHA-256 estándar en JavaScript puro, mismo digest), por lo que funciona en cualquier origen.
> Los assets se generan con rutas relativas (`base: './'`), lo que también permite servir la
> app desde una subruta.

Para que un despliegue así sea la **aplicación real multiusuario**, aloja además el backend en un
host Node (opciones A/B/C) y compila el frontend apuntando a ese dominio:

1. Despliega el backend (opciones A/B/C) — p. ej. `https://api.worldpuz.com`.
2. Compila el frontend con la variable de entorno:
   ```
   VITE_API_URL=https://api.worldpuz.com
   ```
   (En Vercel: *Project Settings → Environment Variables*. El cliente y el WebSocket usarán ese
   dominio automáticamente; el backend ya tiene CORS habilitado.)
3. En el backend, configura `site_url` (Admin → Ajustes) con el dominio público del frontend para
   que los enlaces de invitación apunten al frontend.

Sin `VITE_API_URL`, el frontend asume que el backend sirve en el mismo dominio (producción
recomendada: un solo origen, sin CORS).

## Variables de entorno del servidor (`server/.env`)

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `4000` | Puerto de escucha (las plataformas suelen inyectarlo) |
| `JWT_SECRET` | valor de desarrollo | **Cámbialo** por un secreto aleatorio largo |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / `Worldpuz2026!` | Credenciales del panel `/admin` |
| `DEMO_USERNAME` / `DEMO_PASSWORD` | `demo` / `Demo1234!` | Cuenta demo inicial |

## Comprobación post-despliegue

```bash
curl https://TU-DOMINIO/api/plans            # debe devolver los 15 planes
node tools/smoke-test.mjs https://TU-DOMINIO # 41 comprobaciones end-to-end (opcional)
```

Recuerda la lista completa de puesta en producción en el README (direcciones de depósito reales,
modelo económico y revisión legal antes de habilitar pagos).
