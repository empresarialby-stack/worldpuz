const db = require('../db');
const { u2n } = require('./util');

// Ranking global: los que más monedas han ganado.
async function computeRanking(limit = 10) {
  const rows = await db.all(`
    SELECT u.id, u.username, u.avatar_color, w.total_earned_coins,
           (SELECT COUNT(*) FROM game_results r WHERE r.user_id = u.id) AS puzzles,
           COALESCE((SELECT MAX(p.level) FROM user_plans up JOIN plans p ON p.id = up.plan_id
                     WHERE up.user_id = u.id AND up.status = 'active'), 0) AS level
    FROM users u JOIN wallets w ON w.user_id = u.id
    WHERE u.status = 'active' AND w.total_earned_coins > 0
    ORDER BY w.total_earned_coins DESC, puzzles DESC, u.id
    LIMIT ?`, [limit]);
  return rows.map((r, i) => ({
    position: i + 1, userId: r.id, username: r.username, avatarColor: r.avatar_color,
    earned: u2n(r.total_earned_coins), puzzles: Number(r.puzzles), level: Number(r.level)
  }));
}

module.exports = { computeRanking };
