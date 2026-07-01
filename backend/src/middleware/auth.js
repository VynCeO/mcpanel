const jwt = require('jsonwebtoken');
const db = require('../utils/database');

const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token diperlukan' });
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = db.prepare('SELECT id, username, email, role FROM users WHERE id = ?').get(payload.userId);
    if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
    req.user = user;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Token tidak valid atau kadaluarsa' });
  }
};

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Akses admin diperlukan' });
  }
  next();
};

const logActivity = (action) => (req, res, next) => {
  const { v4: uuidv4 } = require('uuid');
  const serverId = req.params.serverId || req.body?.serverId || null;
  db.prepare(`
    INSERT INTO activity_log (id, user_id, server_id, action, details, ip_address)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    uuidv4(),
    req.user?.id,
    serverId,
    action,
    JSON.stringify(req.body),
    req.ip
  );
  next();
};

module.exports = { authenticate, requireAdmin, logActivity };
