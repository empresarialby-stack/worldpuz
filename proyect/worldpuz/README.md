# Worldpuz 🧩

**Plataforma de entretenimiento basada en puzzles de criptomonedas** — planes de membresía,
recompensas, referidos, ranking en tiempo real y gestión completa de cuentas.

Aplicación completa y funcional: **React (Vite)** en el frontend, **Node.js + Express** en el
backend, **base de datos relacional persistente** y **panel de administración independiente**.

> ⚠️ **Aviso importante** — Las ganancias mostradas son **parámetros ilustrativos** y no
> constituyen rendimientos garantizados. Antes de habilitar pagos y recompensas reales se debe
> definir un **modelo económico sostenible** y cumplir los **requisitos legales aplicables** de
> cada jurisdicción. La aplicación no simula ni procesa transacciones blockchain reales: los
> depósitos y retiros se gestionan con revisión manual administrativa.

---

## Contenido

1. [Características](#características)
2. [Requisitos](#requisitos)
3. [Instalación y ejecución](#instalación-y-ejecución)
4. [Cuentas iniciales](#cuentas-iniciales)
5. [Modo desarrollo](#modo-desarrollo)
6. [Estructura del proyecto](#estructura-del-proyecto)
7. [Arquitectura y base de datos](#arquitectura-y-base-de-datos)
8. [Seguridad implementada](#seguridad-implementada)
9. [Panel de administración](#panel-de-administración)
10. [Pruebas](#pruebas)
11. [Migración a PostgreSQL](#migración-a-postgresql)
12. [Lista de verificación para producción](#lista-de-verificación-para-producción)

---

## Características

**Aplicación de usuario (móvil primero, 5 apartados en la barra inferior)**

- **Inicio** — logotipo, saldo USDT en verde neón, botón Retirar, avatar, indicador de conexión,
  banner de presentación, **actividad de la comunidad en tiempo real** (solo movimientos reales de
  la plataforma, vía WebSocket con respaldo por sondeo), **ranking de los 10 primeros** con
  actualización automática y estadísticas personales (ganancias de hoy, puzzles completados y
  restantes, saldo, progreso hacia la meta de retiro).
- **Planes** — los **15 niveles de membresía** con precio, ganancia diaria, puzzles diarios,
  recompensa por puzzle, duración, ganancia potencial y adquisición con confirmación. Todos los
  valores son editables desde el panel administrativo.
- **Jugar** — biblioteca de puzzles **exclusivamente de criptomonedas** (Bitcoin, Ethereum,
  Tether, BNB, Solana, XRP, Dogecoin, Cardano, TRON, Litecoin, Avalanche, Polkadot, Chainlink,
  Toncoin, Stellar, Shiba Inu, Bitcoin Cash, Monero, Sui, Pepe + temáticas blockchain, minería,
  billeteras, Web3, DeFi y NFT). Niveles con desbloqueo progresivo, dificultad, recompensa, bono,
  tiempo y estado. **Todos los puzzles tienen EXACTAMENTE 4 piezas** con formas reales de
  rompecabezas (salientes/entrantes), arrastrar y soltar, temporizador regresivo, contador de
  piezas, animaciones de colocación, pantalla de victoria con confeti y pantalla de tiempo
  agotado. **Sin pistas**. La partida se **valida íntegramente en el servidor**.
- **Invitar** — enlace exclusivo con código único, copiar, compartir por WhatsApp y Web Share,
  estadísticas de invitados (total, activos, con plan), bonos acumulados y pendientes, historial
  de bonificaciones.
- **Perfil** — información personal, billetera completa (disponible, pendiente, ganancias,
  depositado, retirado, bonificaciones), **depósitos** (cantidad, red, dirección, instrucciones,
  TXID, comprobante, historial), **retiros** (cantidad, red, dirección validada, comisión,
  confirmación, estados: pendiente → en revisión → aprobado → procesando → completado /
  rechazado), **historial de acciones** con filtros, **soporte** con tickets y conversaciones con
  imágenes, y **comunidad** (noticias, anuncios, novedades, comunicados oficiales y
  clasificación).

**Panel de administración** (`/admin`, acceso independiente)

- Panel general con KPIs · Usuarios (búsqueda, detalle, saldos, movimientos, suspensión,
  reactivación, ajuste de saldo con motivo auditado) · Planes (CRUD completo) · **Biblioteca de
  puzzles** (subida de imágenes con nombre y criptomoneda, creación/edición de niveles,
  recompensas, bonos, temporizadores, requisito de plan, activar/desactivar, estadísticas de uso)
  · Finanzas (depósitos por verificar con comprobante, retiros con flujo de estados,
  movimientos) · Referidos (relaciones, liberación de bonos, **detección de fraude por IP
  coincidente**) · Estadísticas diarias con gráficos · Tickets de soporte (responder con
  imágenes, cerrar) · Ajustes (límites, comisiones, bonos, hora de reinicio diario, direcciones
  de depósito, redes, comunidad) · **Registro de auditoría** de todas las acciones
  administrativas.

---

## Requisitos

- **Node.js 18 o superior** (probado con Node 24). No se necesitan Python ni compiladores:
  ninguna dependencia tiene scripts de compilación nativos, por lo que `npm install` / `npm ci`
  funcionan en contenedores mínimos.
  Las herramientas de compilación del frontend (vite) están como dependencias normales, no
  `devDependencies`, para que el build también funcione en entornos que instalan solo
  dependencias de producción (`NODE_ENV=production` o `npm ci --omit=dev`).
- npm (incluido con Node).
- **PostgreSQL 13 o superior**: la base es PostgreSQL; define `DATABASE_URL`
  (p. ej. `postgres://usuario:clave@host:5432/worldpuz`). El esquema y las semillas se
  crean automáticamente al primer arranque.

## Instalación y ejecución

El proyecto usa **workspaces de npm**: un solo `npm install` en la raíz instala backend y
frontend. Ejecuta estos comandos **desde la raíz del proyecto** (`worldpuz/`):

```bash
npm install         # instala las dependencias de server y client
npm run build       # compila el frontend (genera client/dist)
npm start           # arranca la API + la aplicación en http://localhost:4000

# Abrir http://localhost:4000
```

Estos son también los comandos que usan las plataformas de despliegue (build: `npm install &&
npm run build`, arranque: `npm start`). Consulta **DEPLOY.md** para guías de VPS, Docker,
Railway/Render y despliegue dividido (frontend en Vercel + backend en host Node).

Al primer arranque se crean automáticamente: la base de datos (`server/data/worldpuz.db`), los
15 planes, la biblioteca de 26 puzzles con sus 26 niveles, los ajustes por defecto, 3 anuncios de
bienvenida, la cuenta de administrador y la cuenta demo.

## Cuentas iniciales

| Cuenta | Usuario | Contraseña | Uso |
|---|---|---|---|
| Administrador | `admin` | `Worldpuz2026!` | Panel en `/admin` |
| Demo (pruebas) | `demo` | `Demo1234!` | Cuenta de usuario normal |

Cámbialas con las variables de entorno del archivo `server/.env.example` (cópialo como
`server/.env`): `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `DEMO_USERNAME`, `DEMO_PASSWORD`,
`JWT_SECRET`, `PORT`. **El administrador puede suspender o ajustar la cuenta demo en cualquier
momento desde el panel.**

> La cuenta demo existe para poder probar la plataforma de inmediato y queda documentada aquí;
> **no** se generan usuarios ni transacciones ficticias para la actividad pública: el banner de
> comunidad solo muestra movimientos reales registrados en la base de datos.

## Modo desarrollo

```bash
# Terminal 1 — API con recarga automática
npm run dev:server

# Terminal 2 — Frontend con HMR (http://localhost:5173)
npm run dev:client
```

El servidor de desarrollo de Vite redirige `/api`, `/uploads` y el WebSocket `/ws` al backend en
el puerto 4000 (ver `client/vite.config.js`).

## Modo demo local (sin backend)

Si la aplicación se despliega como **sitio estático** sin servidor Node (por ejemplo, solo el
frontend en Vercel/Netlify/ZCode Sites), el cliente lo detecta automáticamente y conmuta al
**motor local** (`client/src/local/`), que replica la API completa en el navegador:

- Registro, inicio de sesión, planes, juego con validación de piezas y tiempo, cartera, depósitos,
  retiros, referidos, soporte, notificaciones y **panel administrativo** funcionan igual.
- Los datos se guardan en el `localStorage` del navegador (`worldpuz_local_db_v1`): son **por
  dispositivo** y no se comparten entre usuarios ni navegadores.
- La interfaz lo indica claramente: banner «Modo demo local» y punto de conexión en naranja.
- Credenciales sembradas en cada navegador: admin `admin / Worldpuz2026!` y demo
  `demo / Demo1234!` (los depósitos y retiros requieren aprobación del admin, igual que en
  producción).
- El backend real (`server/`) queda intacto: si `/api/config` responde, la app usa el servidor
  automáticamente y el modo local queda inactivo.

Este modo sirve para demos, pruebas y capturas; **no** sustituye al backend para operación real
con datos compartidos entre usuarios.

## Estructura del proyecto

```
worldpuz/
├── server/                  # Backend Node.js + Express
│   ├── src/
│   │   ├── index.js         # Arranque: HTTP, WebSocket, ciclos internos
│   │   ├── app.js           # Express: rutas, estáticos, errores
│   │   ├── config.js        # Configuración + variables de entorno
│   │   ├── ws.js            # Hub WebSocket (actividad, ranking, notificaciones)
│   │   ├── db/              # Conexión, esquema (20 entidades) y seed
│   │   ├── lib/             # Contabilidad, juego, referidos, ganancias, ajustes, ranking
│   │   ├── middleware/      # Autenticación JWT, admin, rate-limit, subidas
│   │   └── routes/          # API usuario + API administración
│   ├── uploads/             # Imágenes de puzzles, comprobantes, adjuntos de soporte
│   └── data/                # Base de datos (creada al arrancar)
├── client/                  # Frontend React + Vite
│   ├── public/puzzles/      # Biblioteca de arte cripto (26 SVG generados)
│   └── src/
│       ├── pages/           # Inicio, Planes, Jugar, Puzzle, Invitar, Perfil (7 secciones)
│       ├── admin/           # Panel de administración (9 secciones)
│       ├── components/      # UI reutilizable, iconos, cabecera, nav, actividad, ranking, banner de modo
│       ├── local/           # Motor local (API en navegador para despliegues estáticos)
│       ├── game/            # Geometría de piezas de rompecabezas (canvas)
│       └── styles/          # Tema global (azul marino + verde neón + naranja)
├── tools/
│   ├── generate-art.mjs     # Regenera la biblioteca de imágenes
│   └── smoke-test.mjs       # Prueba de humo end-to-end (41 comprobaciones)
├── database/
│   └── postgres-schema.sql  # Esquema equivalente para PostgreSQL
├── Dockerfile               # Despliegue en Docker (Railway/Render/Fly/VPS)
├── vercel.json              # Despliegue del frontend estático en Vercel
├── DEPLOY.md                # Guías de despliegue (VPS, Docker, Railway, Vercel)
└── docs/screenshots/        # Capturas de la aplicación
```

## Despliegue

Consulta **[DEPLOY.md](DEPLOY.md)**. Resumen: en producción el backend requiere un **servidor
Node de larga duración** (VPS con PM2, Docker, Railway o Render). El proyecto incluye Dockerfile
y configuración para servir el frontend estático en Vercel/Netlify apuntando al backend mediante
`VITE_API_URL`. Los comandos de build/arranque estándar son `npm install && npm run build` y
`npm start` desde la raíz.

## Arquitectura y base de datos

- **API REST** bajo `/api` con autenticación **JWT** (usuarios) y **JWT de rol** para
  administradores. WebSocket en `/ws` para actividad pública, ranking y notificaciones
  dirigidas, con **respaldo automático por sondeo** si la conexión cae (el indicador de conexión
  de la cabecera lo refleja: verde = tiempo real, naranja = sondeo).
- **Base de datos relacional** con 20 entidades: `users`, `plans`, `user_plans`, `puzzles`,
  `puzzle_levels`, `game_sessions`, `game_results`, `wallets`, `transactions`, `deposits`,
  `withdrawals`, `referrals`, `referral_bonuses`, `notifications`, `support_tickets`,
  `support_messages`, `announcements`, `admin_users`, `audit_logs`, `settings` (+ `activity_log`
  para el feed público).
- **Sistema contable consistente**: todo el dinero se guarda en enteros de 1e4 unidades
  (0.0001 USDT). **Nunca se modifica un saldo sin registrar la operación**: cada movimiento pasa
  por el libro mayor (`lib/ledger.js`), que actualiza la billetera, los acumuladores (ganado,
  depositado, retirado, bonos) e inserta una fila en `transactions` con el saldo resultante.
  Las operaciones compuestas (comprar plan, aprobar retiro, acreditar recompensa) se ejecutan en
  transacciones atómicas.
- **Validación de partidas en el servidor**: `POST /game/start` crea la sesión con el orden de
  piezas barajado, token y caducidad; `POST /game/finish` verifica propiedad, token, estado,
  tiempo restante con tolerancia configurable, tiempo mínimo antifraude, colocación correcta de
  las 4 piezas y **límite diario según el plan** antes de acreditar la recompensa. Una sesión no
  puede pagarse dos veces (estado + restricción única del resultado).
- **Ganancia diaria de planes**: se acredita por día transcurrido (devengo diferido al iniciar
  sesión y ciclo interno cada 10 minutos), con tope a la vigencia. El **límite diario de
  puzzles** y las **metas** se reinician según la hora configurable (`daily_reset_hour_utc`).
- **Referidos**: relación permanente por código único; bono por registro (liberación
  configurable: inmediata o al primer plan), porcentaje por primer plan y comisión por
  actividad de referidos, siempre acreditados vía libro mayor y registrados en
  `referral_bonuses`.

## Seguridad implementada

- Contraseñas con hash **bcrypt** y JWT con caducidad.
- Rutas protegidas por autenticación y rol; verificación del estado de la cuenta en cada
  petición (suspensión inmediata).
- Limitador de solicitudes por IP en los accesos públicos de autenticación.
- Validación de todas las operaciones (campos, importes, mínimos, formatos de dirección por red
  TRC-20 / EVM, archivos permitidos y tamaño máximo).
- Protección contra manipulación de recompensas: la recompensa sale de la base de datos, nunca
  del cliente; sesiones de un solo uso; tiempo mínimo de partida; límites diarios re-validados
  al cerrar la partida.
- Control antifraude de referidos (marcado por IP coincidente en el registro) y ajustes
  administrativos con motivo obligatorio.
- **Auditoría de acciones administrativas** (`audit_logs`): inicio de sesión, suspensión,
  ajustes de saldo, aprobaciones financieras, cambios de plan/nivel/ajustes y publicaciones.
- Los comprobantes y adjuntos de soporte no son públicos: se sirven solo al propietario o al
  administrador mediante rutas autenticadas.

## Panel de administración

Ruta: **`/admin`** (independiente de la aplicación de usuario, con su propia sesión).

| Sección | Capacidades |
|---|---|
| Panel | KPIs de usuarios, actividad, finanzas y pendientes |
| Usuarios | Búsqueda, detalle completo, suspender/reactivar, ajustar saldo |
| Planes | Crear/editar/activar los 15 niveles (precios, ganancias, puzzles, duración) |
| Biblioteca | Subir imágenes (SVG/PNG/JPG/WEBP), crear/editar niveles, recompensas, bonos, tiempos, requisito de plan, activar/desactivar, estadísticas de uso |
| Finanzas | Aprobar/rechazar depósitos (con comprobante), flujo completo de retiros, movimientos |
| Referidos | Relaciones, bonos pendientes (liberación manual), alertas de fraude |
| Estadísticas | Series diarias de registros, puzzles, recompensas, depósitos y retiros |
| Tickets | Responder con texto e imágenes, cerrar conversaciones |
| Ajustes | Límites, comisiones, bonos, hora de reinicio, direcciones y redes, comunidad, auditoría |

## Pruebas

```bash
# Con el servidor arrancado:
npm run smoke
```

Ejecuta **41 comprobaciones** que recorren el flujo completo: planes, compra con saldo, partida
validada (recompensa exacta 0.05 + 0.02), límites diarios, rechazo antifraude de partidas
instantáneas y con colocaciones incorrectas, referidos con liberación de bonos, depósito
aprobado por administración, retiro con comisión (solicitud → revisión → aprobación →
completado con contabilidad exacta), soporte, auditoría y estadísticas.

## Base de datos PostgreSQL

El backend usa **PostgreSQL** de forma nativa (paquete `pg`, pool de conexiones).
Conexión por la variable `DATABASE_URL` (o `POSTGRES_URL`); también acepta las
variables estándar `PGHOST`/`PGUSER`/`PGPASSWORD`/`PGDATABASE`. Si la cadena
incluye `sslmode=require` (Render, Neon, Supabase…) se activa SSL automáticamente.

- El esquema (20 tablas) y las semillas se ejecutan al arrancar: no hay que
  aplicar SQL manualmente. El DDL equivalente queda en `database/` y también
  como archivo suelto en el paquete de base de datos.
- El dinero se maneja en enteros de 1e4 unidades (1.00 USDT = 10000) en columnas
  `BIGINT`; los timestamps en TEXTO ISO-8601 UTC.
- Transacciones reales con `db.tx(async () => { … })`: las operaciones de
  contabilidad dentro del bloque comparten conexión automáticamente.
- Copias de seguridad: cualquier volcado PostgreSQL estándar
  (`pg_dump $DATABASE_URL > backup.sql`).

## Lista de verificación para producción

- [ ] Configurar `JWT_SECRET` fuerte y credenciales de administrador propias.
- [ ] Configurar las **direcciones reales de depósito** y redes en *Admin → Ajustes → Redes de pago*.
- [ ] Definir el modelo económico (precios, ganancias, comisiones) y la revisión legal/jurídica
      aplicable antes de activar pagos reales.
- [ ] Migrar a PostgreSQL (ver sección anterior) y programar copias de seguridad.
- [ ] Desplegar detrás de HTTPS con un proxy inverso (Nginx/Caddy) que enrute `/api`, `/uploads`
      y el WebSocket `/ws`.
- [ ] Revisar y purgar periódicamente `audit_logs`, `activity_log` y sesiones antiguas.
- [ ] Cambiar la contraseña del administrador y suspender/borrar la cuenta demo si no se necesita.
