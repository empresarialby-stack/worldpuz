# Cambios de la primera versión de Worldpuzz

30 de diciembre de 2026

![Inicio, puzzles, partida y resultado](docs/screenshots/movil-1.jpg)
![Planes, ruleta, referidos y puzzles hechos hoy](docs/screenshots/movil-2.jpg)

## Registro a mano y cambio de nombre (1 de enero de 2027)

- Además del botón de Google, se puede crear la cuenta con usuario, correo de Google, contraseña y código de invitación opcional. Entra al momento, sin código por correo.
- Dentro, un aviso le pide confirmar su cuenta de Google. Hasta hacerlo puede mirar y escribir a soporte, pero no jugar, ganar, comprar ni retirar. Se cambia en Ajustes, Cuentas.
- Sigue valiendo una sola cuenta por teléfono, y un invitado solo cuenta cuando confirma su Google.
- En el perfil se puede cambiar el nombre de usuario, una vez cada 7 días.

## Diseño blanco y azul, con modo oscuro (1 de enero de 2027)

- La web y el panel pasan a blanco y azul. El modo oscuro es negro con el verde azulado del logo.
- Se empieza en claro. El modo se cambia en **Perfil, Apariencia** y, en pantallas más anchas o sin haber entrado, con el botón de sol y luna de arriba, y se recuerda en cada teléfono.
- El icono es el globo de piezas del logo y el nombre se escribe «WorldPuzz», también en las noticias y avisos ya publicados.
- El correo del código lo manda tu script de Google: para que diga «WorldPuzz» hay que volver a pegar [gmail-codigos.gs](server/tools/gmail-codigos.gs).

## Anuncios de oiii (1 de enero de 2027)

- Los anuncios y tareas son de oiii. AoyTasks se probó y se quitó. Se ven dentro de Worldpuzz, en la ventana del premio, y cada tarea confirmada desbloquea un premio. Si la red la anula después, se descuentan los CPZ que dio.
- Empiezan al poner sus claves en Render (apartado 7 de [DEPLOY.md](DEPLOY.md)). Hasta entonces sale el anuncio de prueba.
- El anuncio se abre solo, sin elegirlo de una lista, al poner también el token de la API de oiii. Se puede pasar a otro.
- Para cobrar la racha diaria también hay que completar un anuncio, con o sin plan. Se cambia en Ajustes, Anuncios y ruleta.

## Nuevo nombre: Worldpuzz (1 de enero de 2027)

- La web, el panel, las páginas legales y las noticias ya publicadas dicen «Worldpuzz», con dos zetas, como el dominio.
- El correo del código lo manda tu script de Google: para que también lo diga hay que volver a pegar [gmail-codigos.gs](server/tools/gmail-codigos.gs) y publicar una versión nueva.

## Web en Render con dominio propio (1 de enero de 2027)

- El archivo `render.yaml` prepara la web en Render para `worldpuzz.com`. No cambia nada hasta que se aplica desde Render. Los pasos están en [DEPLOY.md](DEPLOY.md), apartado 3.

## Reinicio a cero y paso a worldpuzz.com

- Borra una sola vez las cuentas de usuario y toda su actividad: saldos, planes comprados, depósitos, retiros, invitados, partidas, rankings y soporte. También los planes en venta, los eventos terminados o cancelados y el registro de auditoría.
- Los planes nuevos se crean en **Administración, Planes**. Mientras no haya ninguno, la web dice que no hay planes a la venta.
- Conserva administradores, puzzles, tareas, ruleta, noticias, ajustes y los eventos sin terminar.
- Antes guarda una copia en Supabase, en el esquema `respaldo_dominio`. Tiene datos personales: conviene borrarla cuando ya no haga falta.
- Si queda un depósito o un retiro sin resolver en **Finanzas**, no borra nada y Render mantiene la versión anterior.
- La dirección antigua, `worldpuz.vercel.app`, lleva a la misma página de `worldpuzz.com`.
- El correo de soporte de ejemplo pasa a `soporte@worldpuzz.com`, si no se había cambiado.

## Tareas en lugar de la ruleta (1 de enero de 2027)

- La sección **Ruleta** pasa a ser **Tareas**. Sale sin tareas: se crean en **Administración, Tareas**, con su premio en CPZ y una sola vez o varias al día.
- Tipos de tarea: entrar a una página, seguir un canal de Telegram, seguir un perfil de una red social y ver un anuncio.
- En las tareas de enlace la web comprueba que se abrió y que pasaron los segundos puestos. No puede ver si alguien siguió un perfil: para eso está **Revisarla yo antes de pagar**, en la que el usuario escribe su nombre en esa red y el panel aprueba o rechaza.
- **Racha diaria**: 1 CPZ el día 1, 2 el día 2… y 7 el día 7. Después, o si se salta un día, vuelve al día 1. Se cambia o se apaga en **Administración, Tareas**.
- La ruleta se apaga una sola vez al actualizar y se vuelve a abrir en **Administración, Ruleta**. Conserva sus premios y los giros gratis. Lo ganado antes y sin canjear se cobra en Tareas. Con ella apagada no se dan giros por invitados: el invitado que ya cumplió los días lo da al resolver su siguiente puzzle cuando se abra.
- Botones de **Telegram** y **WhatsApp** en el perfil. Los enlaces se escriben en **Ajustes, Grupos de Telegram y WhatsApp**; sin enlace, el botón no sale.
- Los dos rankings semanales enseñan solo los 3 primeros. El panel sigue viendo hasta 20.
- **Invitados**: uno es válido cuando tiene la cuenta verificada con Google y completa todos sus puzzles de un día, en cualquier orden. Entonces paga 1 CPZ a quien lo invitó y suma en el ranking. Los que ya contaban siguen contando.
- **Comisión de puzzles**: pasa del 10 % de todos al 1 % de los que el invitado resuelve con plan. La paga la web, no se le descuenta al invitado. Se cambia en **Ajustes, Referidos**.
- Permiso nuevo para el equipo: tareas. Lo reciben los administradores que ya podían cambiar la ruleta.
- Prueba nueva: `npm run tasks`, contra una base de pruebas.

## Privacidad y términos (31 de diciembre)

- Páginas nuevas de **Privacidad** y **Términos de uso**, enlazadas solo en **Perfil, Mi cuenta** y en la línea de aceptación al crear la cuenta. Las direcciones `/privacy` y `/terms` se abren sin iniciar sesión.
- El nombre y el correo del responsable se escriben en **Ajustes, Retiros, soporte y responsable**. No van en el código, que es público.
- Son textos de partida que describen lo que hace la web. Conviene que los revise un abogado.

## Anuncios y tareas de Lootably (31 de diciembre)

- Para canjear el premio de un puzzle o de la ruleta hay que completar un anuncio o una tarea de Lootably. Se abre en otra pestaña y el premio se desbloquea cuando Lootably lo confirma al servidor.
- Lootably paga al dueño de la web. Cada tarea confirmada desbloquea un premio. Con la parte del usuario a 0 en Lootably, solo recibe ese premio; si es mayor, también los CPZ que Lootably le enseñó. Las que sobran sirven para los siguientes premios.
- Si a alguien no le salen anuncios, a los 10 minutos puede ver el anuncio de la web. El tiempo se cambia en **Ajustes, Anuncios y ruleta**, y con 0 no se permite.
- Con plan, los puzzles siguen sin anuncio y la ruleta lo pide. Las dos reglas se cambian en el mismo sitio.
- Mientras el servidor no tenga las claves de Lootably (apartado 7 de [DEPLOY.md](DEPLOY.md)) todo sigue con el anuncio de prueba.

## Botón de Google propio y código por correo (31 de diciembre)

- «Continuar con Google» lleva el diseño de la página al entrar, al crear cuenta y al vincular en el perfil. Si la ventana de Google no se abre en algún navegador, sale el botón original de Google.
- Para verificar la cuenta llega al correo un código de 6 números. Se pide una vez por cuenta: al crearla, al vincular Google o la próxima vez que entre con Google quien ya lo usaba. La cuenta nueva no existe hasta escribirlo.
- El código vale 10 minutos y 5 intentos. Se puede pedir otro cada minuto, con un máximo de 5 por hora a un mismo correo.
- Quien entra con usuario y contraseña en una cuenta que ya existía no tiene que escribirlo.
- Empieza a valer cuando Render tiene `MAIL_SCRIPT_URL`, con los códigos saliendo de tu Gmail ([DEPLOY.md](DEPLOY.md)). Se quita en **Ajustes, Cuentas**.

## Cuentas verificadas con Google y una por teléfono (31 de diciembre)

### Google
- Las cuentas nuevas solo se crean con «Continuar con Google», así que nadie puede registrarse con un correo inventado. Empieza a valer cuando Render tiene `GOOGLE_CLIENT_ID`; los pasos están en [DEPLOY.md](DEPLOY.md).
- Al registrarse se puede elegir el nombre de usuario. Si se deja vacío, sale del correo.
- Quien ya tenía cuenta sigue entrando con su contraseña. En su perfil puede vincular Google, y le hace falta para retirar.

### Una cuenta por teléfono
- El teléfono queda para la primera cuenta que entra en él. Otra cuenta no se puede crear ni abrir ahí. Una misma cuenta sí puede usarse en varios aparatos. En ordenadores vale la misma regla.
- Las cuentas anteriores a esta versión siguen entrando donde entraban, pero desde esos teléfonos no se crean más.
- En **Usuarios, Ver** salen las cuentas del mismo teléfono y las posibles (misma conexión y aparato igual). El botón **Dejar compartir teléfono** hace una excepción, por ejemplo para dos hermanos.
- Límite: una web no puede leer el número de serie de un teléfono. Quien borre los datos del navegador, use otro navegador o el modo incógnito puede pasar con otra cuenta de Google. Esos casos pueden aparecer como posibles en el panel, pero no se bloquean.
- Las tres reglas se quitan y se ponen en **Ajustes, Cuentas**.

## Seguridad (31 de diciembre)

### Cuentas y sesiones
- La contraseña de administrador inicial, que es pública en el repositorio, ya no sirve para entrar. Si la cuenta principal aún la usaba, toma la de `ADMIN_PASSWORD` al arrancar y se cierran sus sesiones.
- Una cuenta admite 10 intentos de contraseña cada 15 minutos desde un mismo sitio y 50 entre todos, en la web y en el panel. Los fallos en el panel quedan en Auditoría, con la dirección IP.
- Cada usuario puede cambiar su contraseña en su perfil. Al hacerlo se cierran las demás sesiones.
- Al entrar con Google por primera vez en una cuenta que ya existía, se quita la contraseña anterior y se cierran sus sesiones. Así nadie puede registrar antes el correo de otra persona para entrar después en su cuenta.
- Los nombres que parecen del equipo (admin, soporte, moderador, worldpuz…) no se pueden registrar.
- Un `JWT_SECRET` de menos de 32 caracteres no se usa: el servidor genera uno propio.

### Dinero
- Si dos administradores pulsaban a la vez «aprobar» y «revisar» en un retiro, podía quedar abierto otra vez y pagarse dos veces. Corregido.
- Los retiros demasiado pequeños o sin dirección y los ajustes de saldo de más de 1.000.000 se rechazan.
- Máximo 15 cuentas nuevas por hora desde una misma conexión, para frenar a quien las crea en masa y cobra premios e invitaciones.

### Archivos, base de datos y navegador
- Las fotos y comprobantes se aceptan por su contenido, no por su nombre.
- Las tablas quedan cerradas en la API pública de Supabase (RLS activado). La web no usa esa API.
- La web solo carga código propio y de Google, solo habla con su API y no se puede meter dentro de otra página.
- La sesión ya no viaja en la dirección del tiempo real, donde podía quedar en los registros.

## Planes de usuarios, batallas 1 vs 1, podio y foto de perfil (31 de diciembre)

### Ajustar o quitar el plan de un usuario
- En **Usuarios, Ver, Ajustar o quitar plan** se cambia el plan, los puzzles al día, los CPZ y la fecha de fin, o se quita el plan.
- Nunca es de golpe: se elige con cuántos días se avisa (de 1 a 60, 3 si no se cambia) y el motivo. El usuario recibe el aviso en el momento, lo ve en Planes y en su perfil, y recibe otro el día antes. Hasta entonces su plan sigue igual, y el cambio se puede cancelar.
- Al quitar un plan se puede devolver USDT. El panel propone la parte del precio de los días que perdería.
- Hace falta el permiso de planes, y el de saldos para devolver dinero.

### Eventos de batallas 1 vs 1
- Se crean en **Eventos**, con la duración del evento, la de cada batalla y el premio de los 3 primeros puestos.
- El servidor empareja a dos personas que estén buscando rival con la página abierta, y prefiere rivales con los que se han enfrentado menos. Si en 30 segundos no hay nadie, sale «No se encontró ningún jugador».
- Los dos reciben los mismos puzzles y ven el marcador en vivo. Gana la batalla quien resuelve más; con los mismos, quien llegó antes; si nadie resuelve ninguno, no gana nadie.
- El evento lo ganan los 3 que más batallas ganan. En un empate, quien más puzzles resolvió en sus batallas. Sin ganar ninguna batalla no hay premio.
- Al terminar el evento, las batallas a medias no cuentan.

### Podio y foto de perfil
- Los 3 primeros de cada ranking semanal salen en círculos flotantes con corona de oro, plata y cobre.
- En el perfil se pone, cambia o quita la foto. Se guarda en la base de datos, así que no se pierde al publicar. El panel puede quitar una foto inapropiada.

## Duración de cada batalla, más clara (31 de diciembre)

- En **Administración, Eventos** hay un botón **Crear batallas 1 vs 1**. Lo primero que se elige es cuánto dura cada batalla (1, 2, 3 o 5 minutos con un toque, u otra cantidad), separado de lo que dura todo el evento. La duración de las batallas ya existía, pero solo salía después de cambiar el tipo de evento.

## Poner un plan a cualquier usuario (31 de diciembre)

- En **Administración, Usuarios** todos los usuarios tienen un botón debajo de su nombre, visible en el móvil sin desplazar la tabla: **Ajustar plan** si ya tienen uno y **Poner plan** si no.
- Un plan puesto a mano empieza al momento, no se cobra y se avisa al usuario. Hace falta permiso de planes y de saldos.

## Ranking solo con puzzles del día y pool en vivo (31 de diciembre)

- El ranking de puzzles cuenta solo los puzzles del día. Los de eventos y batallas dejan de sumar, también los ya jugados en la semana en curso.
- En el pool se ve cómo bajan los puzzles: si entre todos se resuelven 2, aparece «-2» unos segundos al lado de los que quedan, en Inicio, en Jugar y durante la partida.

## Ajustar plan a la vista en Usuarios (31 de diciembre)

- En **Administración, Usuarios** cada usuario con plan tiene el botón **Ajustar plan** en la lista. Antes solo estaba al final de su ficha.

## El servidor ya no se cierra con status 1 (31 de diciembre)

- Causa vista en los Logs de Render: al eliminar la cuenta demo desde el panel, el siguiente arranque intentaba crearla otra vez con el mismo código de invitado, chocaba y la API se cerraba. La cuenta demo ya no existe en el código: no se crea nunca, aunque Render tenga `DEMO_USERNAME` y `DEMO_PASSWORD` (se pueden borrar).
- Cuando la base de datos cortaba una conexión en reposo, la API se cerraba entera. Ahora descarta esa conexión y abre otra.
- Si la base no contesta al arrancar, la API espera y reintenta en vez de cerrarse. Tampoco se cierra si Supabase rechaza la clave, no encuentra el proyecto (en pausa) o falta `DATABASE_URL`: abre el puerto, responde 503 y entra sola en cuanto la base la acepte.
- El motivo se ve en `/api/health` (`reason`) y, con la explicación, en los Logs de Render.
- Usa como mucho 7 conexiones, para que al publicar quepan la versión vieja y la nueva en el límite de Supabase, y al apagarse las suelta.
- Un error suelto se registra y no tumba la web.

## Nuevas reglas de invitados (31 de diciembre)

- Un usuario cuenta como invitado cuando se registra y resuelve su primer puzzle del día. Queda aprobado solo, y quien lo invitó recibe 1 CPZ.
- El giro gratis se gana cuando el invitado resuelve puzzles en 3 días distintos.
- En el ranking de invitados suma quien se registra y completa todos sus puzzles de un día. Cada invitado suma una sola vez.
- El CPZ por invitado, los días y los giros se cambian en **Ajustes, Moneda y premios**. El bono por el primer plan y las comisiones siguen igual.
- Los invitados que ya habían jugado quedan aprobados sin pago con efecto retroactivo, y los que ya sumaban en el ranking conservan su punto.

## Usuarios, pool de puzzles, rankings semanales y tiempo real (31 de diciembre)

### Usuarios, en administración
- En **Usuarios, Ver** se puede poner una contraseña nueva. Cierra las sesiones abiertas de esa persona y le deja un aviso.
- También se puede eliminar un usuario. Hay que escribir su nombre para confirmar y no se puede deshacer. Pierde el acceso, el plan y el saldo, y se borran su nombre, correo, tickets y avisos. Su nombre y correo quedan libres.
- Sus depósitos, retiros y movimientos ya hechos siguen como «eliminado#número», para que las cuentas cuadren. Con un depósito o retiro por resolver no se puede eliminar: antes hay que atenderlo.
- Hay un permiso nuevo, «Cambiar contraseñas y eliminar usuarios». Lo reciben los administradores que ya veían a los usuarios; los moderadores no.

### Pool de puzzles, en Eventos
- Al crear un evento se elige entre competición (la de los 10 puestos) y pool.
- En un pool se pone la cantidad de puzzles y la duración, y se activa, programa o desactiva como cualquier evento. La cantidad es para todos los participantes juntos.
- Cada puzzle resuelto vale 1 CPZ. Se acreditan todos al terminar: cuando se acaban los puzzles o el tiempo, o al desactivarlo pagando.
- Inicio y Jugar muestran cuántos quedan, la cuenta atrás y lo que lleva cada uno. En marcha la cantidad puede subir, pero no bajar.

### Dos rankings semanales
- «Más puzzles resueltos» (los del día y los de eventos) y «Más usuarios invitados» (invitados que se hacen válidos esa semana). Sustituyen al anterior y empiezan de cero.
- Solo ganan los 3 primeros de cada uno. En un empate va delante quien llegó antes.
- Terminan cada domingo a las 23:59, hora de La Habana, con cuenta atrás a la vista. En ese momento se acreditan los premios y empieza otra semana de cero.
- En **Administración, Rankings** se ponen los premios, el día y la hora de cierre, y se ven los ganadores anteriores. Hasta que se pongan premios, los rankings cuentan pero no pagan.

### Tiempo real
- Todas las pantallas se actualizan solas: saldo, historial, puzzles, planes, ruleta, referidos, cambio, depósitos, retiros, soporte, comunidad y ajustes, y todas las del panel.
- Al volver a la pestaña, recuperar la conexión o empezar otro día de juego, todo se pone al día.
- En Ajustes, si dos administradores cambian cosas a la vez, cada uno guarda solo lo suyo.

## Eventos de puzzles con premios (31 de diciembre)

### Para los usuarios
- Mientras hay un evento, Inicio lo muestra arriba del todo con la cuenta atrás, los premios y quién va primero.
- Se juega en **Jugar**, sin límite de puzzles. Los del evento no pagan CPZ por separado ni gastan los del día.
- Gana quien más puzzles resuelve. En un empate va delante quien llegó antes a esa cantidad. La clasificación se actualiza sola.
- Al terminar, los puestos con premio lo reciben en su saldo, sin anuncio, con un aviso y su línea en Historial. Los ganadores se ven durante 24 horas.
- Un puzzle que se acaba después del final no cuenta.

### En administración, Eventos
- Se crea con nombre, duración (24 horas de salida) y el premio de cada uno de los 10 puestos. Se ve cuánto suma en CPZ y en USDT.
- Se activa al momento o a una fecha y hora, y termina solo. Todos los usuarios reciben un aviso al empezar. Solo hay un evento en marcha a la vez.
- Al desactivarlo antes de tiempo se elige entre pagar a los 10 primeros o cancelar sin premios.
- En marcha se puede cambiar la duración y subir premios, pero no bajarlos.
- La clasificación enseña el tiempo medio por puzzle de cada jugador, para detectar programas automáticos. Una cuenta suspendida no cobra.
- Hay un permiso nuevo, «Eventos». Las cuentas de administrador que ya existían lo reciben; a los moderadores se les da desde Equipo.

## Panel en tiempo real y equipo para todos los administradores (30 de diciembre)

### Avisos al momento
- El panel se entera sin recargar de lo que hacen los usuarios: depósitos, retiros, compras de planes, tickets y sus mensajes, y bonos de referidos por liberar.
- Sale un aviso que lleva a la solicitud al pulsarlo. Finanzas y Tickets muestran cuántas cosas hay por atender, y también el título de la pestaña del navegador.
- Las listas abiertas se ponen al día solas, también cuando otro administrador atiende algo.
- Si se corta la conexión, el panel lo dice, vuelve a conectarse y recupera lo que faltaba.
- Cada cuenta recibe solo los avisos de sus permisos.

### Equipo
- Todos los administradores pueden crear, cambiar y quitar cuentas de administrador y moderador. Los moderadores no.
- Nadie puede quitar, desactivar, limitar ni cambiar la contraseña de la cuenta principal desde Equipo.
- Un administrador solo da permisos que él tiene, y no puede tocar cuentas con más permisos que la suya ni la suya propia.

## Puzzles al azar, invitados válidos, equipo y planes (30 de diciembre)

### Jugar
- Ya no se ve la lista completa. A cada usuario le tocan puzzles al azar, distintos cada día. Recargar la página no cambia el que toca, y no se repite ninguno hasta hacerlos todos.
- Al terminar los del día salen los puzzles hechos hoy, con su premio, y una cuenta atrás hasta los próximos.

### Un giro gratis por invitado válido
- Un invitado es válido cuando resuelve puzzles en 3 días distintos. Quien lo invitó recibe un giro gratis y un aviso.
- Los giros gratis no caducan y se gastan después de las tiradas del día.
- En Referidos se ve cuántos días lleva cada invitado. Los días y los giros se cambian en **Ajustes, Moneda y premios**.

### Equipo de administración
- En **Administración, Equipo** se crean cuentas de administrador y moderador y se elige qué puede hacer cada una, entre 12 permisos.
- Cada cuenta ve solo sus apartados, y el servidor comprueba el permiso en cada petición. Un cambio de permisos vale al momento.
- Se puede desactivar, quitar o cambiar la contraseña de una cuenta. Sus sesiones abiertas se cierran.
- La cuenta principal es la de administrador más antigua. No se puede quitar ni limitar.

### Planes
- Los planes que siguen en el panel devuelven el 80 % de su precio, contando los pagos diarios, los puzzles y las tiradas extra de ruleta (a su premio medio). El ajuste se hace una sola vez; después mandan los cambios del panel. Los planes quitados no vuelven.
- Cada plan muestra su precio y el total que devuelve.
- Quien ya compró un plan conserva sus condiciones hasta que venza. También si se edita el plan más adelante.
- Se quitaron las frases finales de Inicio y Planes sobre premios y ganancias.

## Depósitos y notificaciones (30 de diciembre)

### Depósitos desde administración
- En **Finanzas, Configurar depósitos** están tus direcciones, el depósito mínimo y el botón para abrir o cerrar los depósitos.
- Salen cerrados. No se pueden abrir sin una dirección, y las direcciones mal copiadas se rechazan (en Tron se comprueba cada letra).
- Antes de abrir se pide confirmar las direcciones, y se avisa si algún plan devuelve más de lo que cuesta.
- También se puede pagar con los métodos propios (Binance Pay, transferencia...) de **Ajustes, Métodos de pago**.
- Al aprobar se escribe la cantidad que llegó de verdad, y esa es la que se acredita.
- Un mismo TXID no se puede registrar dos veces. Cada depósito lleva TXID o comprobante, con un máximo de 5 por revisar por usuario.
- Los comprobantes se guardan en la base de datos, así que no se pierden cuando Render se reinicia.

### Campana de notificaciones
- Está arriba, junto al perfil, con el número de avisos sin leer. Los avisos llegan al momento.
- Avisa de depósitos acreditados o rechazados, retiros aprobados, completados o rechazados, el pago diario del plan, su próximo pago, el fin del plan (3 días antes y al terminar), premios, respuestas de soporte y novedades de la web.
- Lo que publiques en **Ajustes, Comunidad** avisa a todos los usuarios. Hay un tipo nuevo, «Día de pago», y se puede publicar sin avisar.

## Reinicio para el lanzamiento

- Al arrancar esta versión por primera vez, la API borra usuarios, saldos, partidas, ranking, banner, depósitos, retiros, referidos y tickets. Ocurre una sola vez por base de datos.
- Se conservan los administradores, planes, puzzles, premios de la ruleta, anuncios y ajustes.
- Antes de borrar guarda una copia en la misma base, en el esquema `respaldo_lanzamiento`. Contiene datos personales: bórralo con `DROP SCHEMA respaldo_lanzamiento CASCADE` cuando ya no haga falta.

## Lo nuevo

### CoinsPuzz (CPZ)
- La web tiene su propia moneda. Todo lo que se gana (puzzles, ruleta, planes y referidos) se paga en CPZ.
- Su valor se cambia en **Administración, Ajustes**. Sale con 1 CPZ = 0,01 USDT.
- Cada usuario tiene dos saldos: CPZ para lo ganado y USDT para depósitos, planes y retiros.

### 1. Inicio
- Explica cómo funciona la web y cómo ganar CPZ.
- Banner en vivo con los usuarios que se unen, los que completan puzzles con plan y los resultados de la ruleta. Los nombres salen recortados (`mar***`) por privacidad.
- Ranking de los que más ganan y resumen del día de cada usuario.

### 2. Planes
- Solo se puede tener un plan. Al comprar uno superior se pierde el anterior, y la web lo avisa antes de confirmar.
- No se puede comprar el mismo plan otra vez ni uno inferior mientras el actual siga activo.
- En administración se pueden crear, editar, ocultar y quitar. También se ve cuánto devuelve cada plan respecto a su precio.

### 3. Puzzles y diseño
- 26 ilustraciones nuevas, cada una con su moneda y su escena.
- Piezas con forma real de rompecabezas. Se arrastran, se tocan o se mueven con el teclado. Solo encajan en su sitio, y si te equivocas la pieza vuelve a la bandeja.
- Web en negro y amarillo, con una textura suave de líneas de puzzle, para móvil y escritorio.
- **Anuncio simulado.** Sin plan hay que verlo para canjear cada premio. Con plan el premio se suma al momento. Si se cierra la web, el premio queda guardado para canjearlo después.

### 4. Referidos
- Cada cuenta recibe un código y un enlace. Quien se registra con cualquiera de los dos queda como invitado.
- Bonos editables: 50 CPZ y el 5 % cuando el invitado compra su primer plan, y el 10 % de lo que gana con puzzles.

### 5. Ruleta
- El servidor sortea el premio y la rueda se detiene en él. Las probabilidades están a la vista.
- Los administradores editan premios, monedas, probabilidad, tiradas por día y si quienes tienen plan ven anuncio. De salida lo ven todos, con 1 tirada diaria sin plan y 2 con plan.

### 6. Perfil
- **Cambiar monedas**: de CPZ a USDT al valor que fija administración, con mínimo y comisión editables.
- Depósitos, retiros, historial, soporte y comunidad se mantienen, con el diseño nuevo.
- Al pedir un retiro el dinero queda reservado, y vuelve al saldo si se rechaza.

### 7. Administración
- Sección nueva de ruleta, ajustes de la moneda y de los anuncios, lista de cambios de moneda y formulario para cambiar la contraseña.

## Errores corregidos
- Subir de plan no cerraba el anterior y podía cerrar el de otro usuario.
- Con dos planes activos fallaba el ranking y completar un puzzle tumbaba el servidor.
- No se podía entrar en `/admin` si la web se compilaba sin la dirección de la API.
- La conexión en tiempo real fallaba con la web y la API en dominios distintos.
- Si la API tardaba en despertar, la web pasaba a un modo de prueba con datos falsos. Ahora avisa, espera y conserva la sesión.
- No se veían las imágenes de los comprobantes ni las de soporte.
- La conexión cifrada con Supabase podía fallar según cómo se escribiera la dirección de la base.

## Lo que se quitó
- El modo de demostración del navegador, que mostraba datos y saldos inventados.
- La creación automática de la cuenta `demo`, cuya contraseña era pública.
- Las direcciones de depósito de ejemplo. Los depósitos aparecen desactivados hasta poner las reales.
- Archivos y dependencias sin uso (`js-sha256`, pruebas y esquema antiguos).

## Dependencias
- React Router pasa a la versión 7 y Vite a la 6 para cerrar avisos de seguridad. `npm audit` queda en 0 avisos.
- Requiere Node.js 20 o superior.

## Pruebas
- 76 comprobaciones de la API, sin errores, con una base nueva y con una base de la versión anterior.
- Recorrido completo en navegador, en móvil y escritorio, incluida la administración.
- Web y API en direcciones distintas, con cortes de conexión y servidor lento.
- No se ha probado en Vercel, Render ni Supabase reales.

## Antes de publicar
1. Hacer una copia de la base de Supabase. La actualización es automática en el primer arranque.
2. Comprobar que Vercel tiene `VITE_API_URL` y Render tiene `DATABASE_URL`. Los pasos están en [DEPLOY.md](DEPLOY.md).
3. Cambiar la contraseña de administrador en **Ajustes, Seguridad**. La de ejemplo es pública.
4. Si la base ya tenía la cuenta `demo`, suspenderla desde **Usuarios**. Actualizar no la borra.
5. Escribir las direcciones de depósito en **Finanzas, Configurar depósitos** y abrirlos.
6. En Render, añadir un disco si se quieren conservar las imágenes subidas.

**Importante:** los planes de ejemplo devuelven cerca del 120 % de su precio en 30 días. Sin ingresos propios, ese
dinero solo puede salir de nuevos depósitos. Conviene no aceptar dinero real hasta cambiarlo y consultarlo con un abogado.
