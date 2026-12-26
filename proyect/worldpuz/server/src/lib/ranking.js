const db = require('../db');

// Ranking global: los 10 primeros por ganancias acumuladas.
async function computeRanking(limit = 10) {
  const rows = await db.all(`
    SELECT u.id AS userId, u.username, u.avatar_color AS avatarColor,
           w.total_earned_usdt AS earnedU,
           (SELECT COUNT(*) FROM game_results r WHERE r.user_id = u.id) AS puzzles,
           COALESCE((SELECT p.level FROM user_plans up JOIN plans p ON p.id = up.plan_id
                     WHERE up.user_id = u.id AND up.status = 'active'), 0) AS level
    FROM users u
    JOIN wallets w ON w.user_id = u.id
    WHERE u.status = 'active' AND w.total_earned_usdt > 0
    ORDER BY w.total_earned_usdt DESC, puzzles DESC
    LIMIT ?`, [limit]);
  return rows.map((r, i) => ({
    position: i + 1,
    userId: r.userid,
    username: r.username,
    avatarColor: r.avatarcolor,
    earned: Number(r.earnedu) / 10000,
    puzzles: Number(r.puzzles),
    level: Number(r.level)
  }));
}

module.exports = { computeRanking };
