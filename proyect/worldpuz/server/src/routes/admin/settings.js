const express = require('express');
const db = require('../../db');
const { getSettings, setSetting, DEFAULTS, NUMERIC } = require('../../lib/settings');
const { badRequest } = require('../../lib/util');
const { audit } = require('../../lib/activity');
const lootably = require('../../lib/lootably');
const { readLink, TELEGRAM, WHATSAPP } = require('../../lib/links');
const { networkError, depositOptions } = require('../../lib/deposits');

const router = express.Router();

const LISTS = ['deposit_networks', 'withdraw_networks', 'payment_methods'];

router.get('/', async (req, res) => {
  res.json(await getSettings());
});

router.get('/lootably', async (req, res) => res.json(await lootably.summary()));

router.put('/', async (req, res) => {
  const current = await getSettings();
  const changes = {};
  // Primero se valida todo y después se guarda: nunca queda a medias.
  for (const [key, raw] of Object.entries(req.body || {})) {
    if (!(key in DEFAULTS)) continue;
    const value = String(raw).trim();
    if (value === current[key]) continue;
    if (LISTS.includes(key)) {
      let parsed = null;
      try { parsed = JSON.parse(value); } catch { /* se rechaza abajo */ }
      if (!Array.isArray(parsed)) throw badRequest(`${key} debe ser una lista`);
    }
    if (NUMERIC[key]) {
      const [min, max] = NUMERIC[key];
      const n = Number(value);
      if (value === '' || !Number.isFinite(n) || n < min || n > max) throw badRequest(`Valor no válido en ${key}: usa un número entre ${min} y ${max}`);
    }
    changes[key] = value;
  }
  if (changes.deposit_networks) {
    const list = JSON.parse(changes.deposit_networks).map(n => ({ ...n, address: String(n?.address || '').trim() }));
    const problem = list.map(networkError).find(Boolean);
    if (problem) throw badRequest(problem, 'BAD_ADDRESS');
    if (new Set(list.map(n => n.key)).size !== list.length) throw badRequest('Hay dos redes con la misma clave');
    changes.deposit_networks = JSON.stringify(list);
  }
  if (changes.telegram_url) changes.telegram_url = readLink(changes.telegram_url, 'Telegram', TELEGRAM);
  if (changes.whatsapp_url) changes.whatsapp_url = readLink(changes.whatsapp_url, 'WhatsApp', WHATSAPP);
  const next = { ...current, ...changes };
  if ('deposits_enabled' in changes && !['0', '1'].includes(next.deposits_enabled)) throw badRequest('Valor no válido en deposits_enabled');
  if (next.deposits_enabled === '1' && ['deposits_enabled', 'deposit_networks', 'payment_methods'].some(k => k in changes)) {
    const { networks, paymentMethods } = depositOptions(next);
    if (!networks.length && !paymentMethods.length) throw badRequest('Escribe al menos una dirección para tener los depósitos abiertos', 'NO_DEPOSIT_OPTION');
  }
  if (Object.keys(changes).length === 0) return res.json(current);
  await db.tx(async () => {
    for (const [key, value] of Object.entries(changes)) await setSetting(key, value);
  });
  await audit(req.adminId, req.adminName, 'update_settings', 'settings', null, changes);
  res.json(await getSettings());
});

module.exports = router;
