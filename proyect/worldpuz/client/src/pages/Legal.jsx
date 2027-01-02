import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { PageHead } from '../components/UI';
import { rate, usdt } from '../format';

// Los textos describen lo que hace la web. Si cambia qué se guarda, a quién se envía o alguna
// regla de pago, hay que cambiarlos y poner la fecha nueva.
const UPDATED = '31 de diciembre de 2026';

function Contact() {
  const { config } = useApp();
  const { name, email } = config?.legal || {};
  return <p>{name && <>El responsable de WorldPuzz es <b>{name}</b>. </>}{email && <>Puedes escribir a <a href={`mailto:${email}`}>{email}</a>.</>}</p>;
}

function Part({ title, children }) {
  return <section><h2>{title}</h2>{children}</section>;
}

export function Privacy() {
  const { config } = useApp();
  return (
    <article className="legal">
      <PageHead title="Privacidad">Qué datos guarda WorldPuzz, para qué los usa y cómo pedir que se borren. Actualizado el {UPDATED}.</PageHead>
      <Part title="Quién responde"><Contact /></Part>
      <Part title="Qué datos guardamos">
        <ul>
          <li><b>Tu cuenta:</b> nombre de usuario, correo, contraseña cifrada si la usas, tu identificador de Google si entras con Google o lo confirmas y la foto de perfil si subes una.</li>
          <li><b>Tu actividad:</b> puzzles, tareas (con el usuario de la red social que escribas en ellas), racha diaria, ruleta, eventos, anuncios completados, invitados, planes y movimientos de saldo.</li>
          <li><b>Tus pagos:</b> importes, red, dirección de tu billetera, número de transacción y los comprobantes que envíes. No pedimos nunca la clave ni la frase secreta de tu billetera.</li>
          <li><b>Tu dispositivo y conexión:</b> dirección IP, un identificador guardado en el navegador y un resumen de rasgos del aparato, como la pantalla, la gráfica y la zona horaria.</li>
          <li><b>Soporte:</b> los mensajes e imágenes que nos mandas.</li>
        </ul>
      </Part>
      <Part title="Para qué los usamos">
        <p>Para que tu cuenta funcione, pagar premios y retiros, responderte y evitar trampas, por ejemplo varias cuentas en un mismo teléfono. No vendemos tus datos.</p>
      </Part>
      <Part title="Qué ven los demás">
        <p>Tu nombre de usuario, tu foto y tus resultados pueden aparecer en rankings, eventos y batallas. En la actividad de Inicio tu nombre sale recortado. Tu correo y tu saldo no se muestran a otros usuarios.</p>
        <p>Cada retiro pagado puede salir en la página pública de <Link to="/payments">pagos</Link> con tu nombre recortado, la cantidad, la fecha y un enlace a la transacción. En ese registro de la red se ve la dirección de tu billetera.</p>
      </Part>
      <Part title="Quién más los recibe">
        <ul>
          <li><b>Vercel, Render y Supabase</b> alojan la web, el servidor y la base de datos.</li>
          <li><b>Google</b> interviene cuando entras con tu cuenta de Google o la confirmas, y en el envío de códigos por correo.</li>
          {config?.telegram && <li><b>Telegram y AdsGram</b>, solo si juegas desde Telegram: Telegram nos da tu número de cuenta y tu nombre de usuario, y AdsGram muestra los videos y recibe los datos de tu conexión.</li>}
          {config?.ads?.wall && <li><b>{config.ads.wall}</b>: anuncios y tareas. Al abrirlos, la red recibe tu número de usuario en WorldPuzz y los datos de tu conexión, y nos confirma lo que completaste. Esa red y sus anunciantes aplican sus propias normas de privacidad.</li>}
          <li><b>Redes de criptomonedas:</b> los depósitos y retiros quedan en registros públicos que no podemos borrar.</li>
        </ul>
        <p>Estos servicios pueden guardar los datos fuera de tu país. También podemos entregarlos si la ley nos obliga.</p>
      </Part>
      <Part title="Qué se guarda en tu navegador">
        <p>Tu sesión, el modo claro u oscuro que elijas y el identificador del dispositivo, este último también en una cookie que dura un año. Puedes borrarlos desde tu navegador; tendrás que volver a entrar.</p>
      </Part>
      <Part title="Cuánto tiempo y cómo borrarlos">
        <p>Guardamos tus datos mientras tengas la cuenta. Puedes pedir una copia, corregirlos o eliminar tu cuenta escribiendo a soporte o al correo de esta página. Al eliminarla borramos tu nombre, correo, foto, dispositivos y mensajes, y pierdes el saldo que quede, así que retíralo antes. Conservamos los depósitos, retiros y movimientos, sin tu nombre ni tu correo, para que las cuentas cuadren.</p>
      </Part>
      <Part title="Menores"><p>WorldPuzz es solo para mayores de 18 años. Si sabes de un menor con cuenta, avísanos y la cerraremos.</p></Part>
      <p className="muted">Lee también los <Link to="/terms">términos de uso</Link>.</p>
    </article>
  );
}

export function Terms() {
  const { config, coin } = useApp();
  return (
    <article className="legal">
      <PageHead title="Términos de uso">Las reglas para usar WorldPuzz. Al crear una cuenta las aceptas. Actualizado el {UPDATED}.</PageHead>
      <Part title="Quién responde"><Contact /></Part>
      <Part title="Tu cuenta">
        <ul>
          <li>Debes tener 18 años o más y poder usar este servicio según las leyes de tu país.</li>
          <li>{config?.oneAccountPerDevice === false ? 'Una cuenta por persona.' : 'Una cuenta por persona y por teléfono. Si compartes teléfono con alguien, pide una excepción en soporte.'}</li>
          <li>Eres responsable de cuidar tu acceso. No compartas tu contraseña ni tus códigos.</li>
        </ul>
      </Part>
      <Part title={`Los ${coin.name}`}>
        <p>{coin.name} ({coin.symbol}) es una moneda interna de WorldPuzz. No es una criptomoneda ni dinero, y fuera de la web no tiene valor. Ahora 1 {coin.symbol} equivale a {rate(coin.value)} USDT. Ese valor puede cambiar; se aplica el que veas al hacer el cambio.</p>
      </Part>
      <Part title="Premios y anuncios">
        <p>Los premios de puzzles, tareas, racha diaria, ruleta, eventos e invitados son los que muestra la web en cada momento. Para canjear algunos hay que completar antes un anuncio o una tarea. Puede que no haya anuncios disponibles en tu país. Los importes y límites diarios pueden cambiar.</p>
      </Part>
      <Part title="Planes">
        <p>Un plan es una compra que mejora tus premios durante un tiempo. <b>No es una inversión ni un ahorro, y puedes recibir menos de lo que pagaste.</b> Antes de comprarlo ves su precio, su duración y lo que devuelve en total si completas todos los puzzles.</p>
        <p>Solo puedes tener un plan a la vez: si compras otro, sustituye al anterior. Si tenemos que cambiar o quitar tu plan, te avisaremos antes.</p>
      </Part>
      <Part title="Depósitos y retiros">
        <ul>
          <li>Los depósitos se revisan a mano. Si envías a una dirección o red equivocada, es posible que no se pueda recuperar.</li>
          {config && <li>El retiro mínimo es de {usdt(config.minWithdrawal)} USDT y la comisión es del {rate(config.withdrawalFeePct)} %. Cada retiro se revisa antes de pagarse.</li>}
          <li>Comprueba bien tu dirección: un pago enviado no se puede deshacer.</li>
          <li>Podemos rechazar un retiro si hay señales de trampa. Si se rechaza, el importe vuelve a tu saldo y puedes pedir una explicación en soporte.</li>
          <li>Los impuestos por lo que recibas dependen de tu país y son cosa tuya.</li>
        </ul>
      </Part>
      <Part title="Lo que no se permite">
        <p>Usar programas que jueguen solos, crear varias cuentas, invitarte a ti mismo, falsear anuncios, tareas o comprobantes, ocultar tu conexión para completar tareas de otro país y molestar a otros usuarios. Podemos suspender una cuenta que lo haga. Si crees que es un error, escríbenos.</p>
      </Part>
      <Part title="El servicio">
        <p>La web puede fallar o estar parada por mantenimiento. Los anuncios y tareas son de otras empresas, que responden de su contenido. Nada de esto limita los derechos que te da la ley de tu país.</p>
      </Part>
      <Part title="Cambios"><p>Si cambian estas reglas, publicaremos aquí la nueva versión con su fecha.</p></Part>
      <p className="muted">Lee también cómo tratamos tus datos en <Link to="/privacy">privacidad</Link>.</p>
    </article>
  );
}

export const LegalLinks = () => <small className="legal-links"><Link to="/privacy">Privacidad</Link><Link to="/terms">Términos de uso</Link></small>;
