const db = require('../db');
const { u2n } = require('./util');

// Construye el objeto de usuario que consume el frontend.
async function getUserFull(userId) {
  const u = await db.get('SELECT id, username, email, avatar_color, ref_code, referred_by, status, created_at, google_sub FROM users WHERE id = ?', [userId]);
  if (!u) return null;
  const up = await db.get(`
    SELECT up.id, up.expires_at, p.id AS plan_id, p.level, p.name, p.puzzles_per_day
    FROM user_plans up JOIN plans p ON p.id = up.plan_id
    WHERE up.user_id = ? AND up.status = 'active'
    ORDER BY up.id DESC LIMIT 1`, [userId]);
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    avatarColor: u.avatar_color,
    refCode: u.ref_code,
    referredBy: u.referred_by,
    status: u.status,
    createdAt: u.created_at,
    googleLinked: !!u.google_sub,
    level: up ? up.level : 0,
    plan: up ? { id: up.plan_id, name: up.name, level: up.level, expiresAt: up.expires_at, puzzlesPerDay: up.puzzles_per_day } : null
  };
}

async function getWallet(userId) {
  await ensureWalletRow(userId);
  const w = await db.get('SELECT * FROM wallets WHERE user_id = ?', [userId]);
  return {
    available: u2n(w.available_usdt),
    pending: u2n(w.pending_usdt),
    totalEarned: u2n(w.total_earned_usdt),
    totalDeposited: u2n(w.total_deposited_usdt),
    totalWithdrawn: u2n(w.total_withdrawn_usdt),
    totalBonus: u2n(w.total_bonus_usdt)
  };
}

async function ensureWalletRow(userId) {
  await db.run('INSERT INTO wallets (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING', [userId]);
}

module.exports = { getUserFull, getWallet, ensureWalletRow };
