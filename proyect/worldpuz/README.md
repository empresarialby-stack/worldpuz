# Worldpuzz

Plataforma de puzzles de criptomonedas con su propia moneda, **CoinsPuzz (CPZ)**: planes, ruleta,
referidos, ranking en tiempo real, cambio de CPZ a USDT y panel de administración.

Frontend en **React 18 + Vite**, API en **Node.js + Express**, base de datos **PostgreSQL**
(funciona con Supabase).

> **Antes de aceptar dinero real.** Los planes devuelven cerca del 80 % de su precio en 30 días, pero
> los puzzles gratis, la ruleta y los referidos también pagan y el proyecto no define de dónde sale ese
> dinero. Hace falta un modelo económico con ingresos propios y una revisión legal. Los depósitos y retiros se revisan a mano: la aplicación
> no mueve fondos en ninguna blockchain.

La lista de novedades de esta versión está en [CAMBIOS.md](CAMBIOS.md) y las guías de publicación en
[DEPLOY.md](DEPLOY.md).

## Qué incluye

| Sección | Contenido |
|---|---|
| Inicio | Cómo funciona, banner en vivo (nuevos usuarios, puzzles con plan, tareas), cómo ganar CPZ y ranking |
| Planes | 15 planes editables. Un solo plan activo: al comprar uno superior se pierde el anterior |
| Jugar | 26 puzzles ilustrados de 9 posiciones con 3 piezas por colocar, contra el reloj |
| Eventos | Puzzles sin límite durante un tiempo, con premios en CPZ para los puestos del 1 al 10 |
| Tareas | Racha diaria y tareas que pone la administración, con su premio en CPZ |
| Ruleta | Apagada de salida; se abre en el panel. Premios y probabilidades editables, sorteo en el servidor |
| Referidos | Código y enlace propios para cada cuenta, con bonos y comisiones |
| Perfil | Billetera, cambio de CPZ a USDT, depósitos, retiros, historial, soporte y comunidad |
| `/admin` | Panel, usuarios, planes, tareas, ruleta, puzzles, eventos, finanzas, referidos, estadísticas, tickets y ajustes |

## Requisitos

- Node.js 20 o superior.
- PostgreSQL 13 o superior y su cadena de conexión en `DATABASE_URL`.

## Puesta en marcha

Desde esta carpeta (`proyect/worldpuz`):

```bash
npm install
cp server/.env.example server/.env   # pon DATABASE_URL y ADMIN_PASSWORD
npm run build
npm start                            # http://localhost:4000
```

Las tablas, los planes, los puzzles y los premios de la ruleta se crean solos en el primer arranque.
Si la base viene de la versión anterior, se actualiza sola (haz antes una copia de seguridad).

Para desarrollar, `npm run dev:server` y `npm run dev:client` en dos terminales
(la web queda en http://localhost:5173).

## Administrador

Entra en `/admin` con el usuario de `ADMIN_USERNAME` (por defecto `admin`). `ADMIN_PASSWORD` solo se usa
la primera vez, al crear la cuenta. Si no la defines se usa una contraseña de ejemplo que es pública: el
panel lo avisa hasta que la cambies en **Ajustes, Seguridad**.

## Estructura

```
worldpuz/
├── server/
│   ├── src/db/          conexión, esquema, migraciones y datos iniciales
│   ├── src/lib/         libro mayor, juego, recompensas, planes, referidos, ajustes
│   ├── src/routes/      API de usuario y de administración
│   └── tools/           prueba automática de la API
├── client/
│   ├── public/puzzles/  26 ilustraciones SVG
│   └── src/             pages, components, game, admin, styles
└── tools/               generador de las ilustraciones
```

## Cómo funciona por dentro

- **Dos saldos.** CPZ (todo lo que se gana) y USDT (depósitos, compra de planes y retiros). El cambio es
  de CPZ a USDT, al valor que fija administración. Se guardan como enteros de 0,0001 para no perder
  decimales.
- **Libro mayor.** Ningún saldo cambia sin su fila en `transactions`, dentro de una transacción de base de datos.
- **Partidas validadas en el servidor.** El cliente nunca decide la recompensa. Una partida se cobra una sola vez
  y el límite diario se comprueba también al terminar.
- **Anuncios.** Sin plan, el premio queda pendiente hasta ver el anuncio. El tiempo lo mide el servidor. Ahora es
  un anuncio simulado (`client/src/components/AdClaim.jsx`), preparado para sustituirlo por una red real.
- **Un plan activo.** Lo garantiza un índice único en la base de datos, además del código.
- **Eventos.** Sus partidas van en `event_results`, aparte de las diarias. El servidor los empieza y los cierra a su hora
  (`lib/events.js`), y cada premio se paga una sola vez aunque se reinicie a medias.
- **Retiros.** El importe se reserva al solicitarlo y vuelve al saldo si se rechaza.
- **Rankings.** Cada semana es una fila de `ranking_rounds` y se calcula por fechas, sin contadores que poner a cero (`lib/ranking.js`).
- **Tiempo real.** WebSocket en `/ws`, con consulta periódica de respaldo. El servidor solo dice qué cambió
  (`lib/live.js` para la web, `lib/admin-events.js` para el panel) y cada pantalla vuelve a pedir sus datos
  (`useChanges` en `client/src/live.js`, `useLive` en `client/src/admin/live.js`).

## Pruebas

```bash
npm run smoke -- http://localhost:4000
```

Recorre toda la web contra un servidor en marcha, arrancado con `RATE_LIMIT_SCALE=100`. **Usa una base de datos de pruebas**: crea
usuarios y cambia ajustes. Necesita la contraseña de administrador en `ADMIN_PASSWORD`.

`npm run security` comprueba las sesiones, los archivos, los retiros y los límites contra una API recién arrancada, sin `RATE_LIMIT_SCALE`.

## Ilustraciones

`npm run tasks` comprueba las tareas, la racha y la ruleta apagada con una base recién creada; necesita también `DATABASE_URL`.

`npm run art` vuelve a generar los 26 SVG. Los logotipos de las monedas vienen de
[cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) (CC0). Las marcas pertenecen a sus dueños.
