const crypto = require('crypto');
const path = require('path');
const db = require('../db');
const { UPLOADS_DIR } = require('../paths');
const { getSetting, isOn } = require('./settings');
const { checkedExt, IMAGES } = require('./files');
const { isTonAddress } = require('./util');

// Direcciones y datos de ejemplo que sembraba la versión anterior: nunca se
// enseñan, porque el dinero enviado ahí se perdería.
const isPlaceholder = (text) => !String(text || '').trim() || /WorldpuzDEMO|123456789/.test(text);

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();

// Una dirección de Tron lleva 4 bytes de control: así se detecta cualquier letra mal copiada.
function isTronAddress(text) {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(text)) return false;
  let n = 0n;
  for (const c of text) n = n * 58n + BigInt(ALPHABET.indexOf(c));
  const bytes = Buffer.from(n.toString(16).padStart(50, '0'), 'hex');
  return bytes.length === 25 && bytes[0] === 0x41 && sha256(sha256(bytes.subarray(0, 21))).subarray(0, 4).equals(bytes.subarray(21));
}

const isEvmAddress = (text) => /^0x[a-fA-F0-9]{40}$/.test(text);
const CHECKS = { TRC20: isTronAddress, BEP20: isEvmAddress, ERC20: isEvmAddress, TON: isTonAddress };

function parseList(text) {
  try { const list = JSON.parse(text); return Array.isArray(list) ? list : []; } catch { return []; }
}

// Devuelve el motivo por el que una red no se puede guardar, o null si está bien.
function networkError(n) {
  const address = String(n?.address || '').trim();
  if (!address) return null; // sin dirección, la red no se ofrece
  if (!n.key || !n.name) return 'Cada red necesita nombre y clave';
  const check = CHECKS[n.key];
  if (isPlaceholder(address) || (check && !check(address))) return `La dirección de ${n.name} no es válida. Cópiala otra vez desde tu billetera.`;
  return null;
}

// Formas de depositar que se pueden ofrecer con unos ajustes dados.
function depositOptions(settings) {
  return {
    networks: parseList(settings.deposit_networks).filter(n => !isPlaceholder(n.address) && !networkError(n)),
    paymentMethods: parseList(settings.payment_methods).filter(m => m.active && m.key && m.name && !isPlaceholder(m.details))
  };
}

async function openDepositOptions() {
  if (!(await isOn('deposits_enabled'))) return { networks: [], paymentMethods: [] };
  return depositOptions({ deposit_networks: await getSetting('deposit_networks'), payment_methods: await getSetting('payment_methods') });
}

// El TXID se guarda igual venga como venga (con espacios o dentro de un enlace del explorador).
function cleanTxid(raw) {
  const text = String(raw || '').trim();
  const hash = text.match(/(?:0x)?[a-f0-9]{64}/i);
  return hash ? hash[0].toLowerCase() : text.slice(0, 120) || null;
}

// Los comprobantes viven en la base de datos: el disco de Render se borra al reiniciar.
const PROOF_DIR = '/uploads/proofs/';
const newProofPath = (file) => PROOF_DIR + crypto.randomBytes(16).toString('hex') + checkedExt(file, [...IMAGES, 'pdf']);

async function sendProof(res, deposit) {
  if (!deposit?.proof_path) return res.status(404).json({ error: 'Archivo no encontrado' });
  const file = path.basename(deposit.proof_path);
  const saved = await db.get('SELECT data FROM deposit_proofs WHERE deposit_id = ?', [deposit.id]);
  if (saved) return res.type(path.extname(file)).send(saved.data);
  res.sendFile(path.join(UPLOADS_DIR, 'proofs', file), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Archivo no encontrado' });
  });
}

module.exports = { isPlaceholder, parseList, networkError, depositOptions, openDepositOptions, cleanTxid, PROOF_DIR, newProofPath, sendProof };
