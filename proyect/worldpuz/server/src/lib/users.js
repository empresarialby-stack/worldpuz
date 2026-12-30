const db = require('../db');
const { u2n } = require('./util');
const { ensureWallet } = require('./ledger');
const { activePlan } = require('./plans');

// Usuario tal como lo consume el frontend.
async function getUserFull(userId) {
  const u = await db.get('SELECT id, username, email, avatar_color, ref_code, referred_by, status, created_at, google_sub FROM users WHERE id = ?', [userId]);
  if (!u) return null;
  const plan = await activePlan(userId);
  return {
    id: u.id, username: u.username, email: u.email, avatarColor: u.avatar_color,
    refCode: u.ref_code, referredBy: u.referred_by, status: u.status, createdAt: u.created_at,
    googleLinked: !!u.google_sub,
    level: plan ? plan.level : 0,
    plan: plan ? { id: plan.id, name: plan.name, level: plan.level, expiresAt: plan.expires_at, puzzlesPerDay: plan.puzzles_per_day } : null
  };
}

async function getWallet(userId) {
  await ensureWallet(userId);
  const w = await db.get('SELECT * FROM wallets WHERE user_id = ?', [userId]);
  return {
    available: u2n(w.available_usdt),
    pending: u2n(w.pending_usdt),
    totalDeposited: u2n(w.total_deposited_usdt),
    totalWithdrawn: u2n(w.total_withdrawn_usdt),
    coins: u2n(w.available_coins),
    totalEarned: u2n(w.total_earned_coins),
    totalBonus: u2n(w.total_bonus_coins)
  };
}

module.exports = { getUserFull, getWallet };
