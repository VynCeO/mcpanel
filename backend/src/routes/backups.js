const express = require('express');
const path = require('path');
const fs = require('fs');
const db = require('../utils/database');
const { authenticate } = require('../middleware/auth');
const { CronManager } = require('../services/cron');

const router = express.Router();
router.use(authenticate);

const BACKUP_DIR = process.env.BACKUP_DIR || './backups';
const cronManager = new CronManager();

// GET /api/backups/:serverId
router.get('/:serverId', (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.serverId);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  const backups = db.prepare(`
    SELECT * FROM backups WHERE server_id = ? ORDER BY created_at DESC
  `).all(req.params.serverId);

  res.json(backups);
});

// POST /api/backups/:serverId (buat backup manual)
router.post('/:serverId', async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.serverId);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  try {
    res.json({ message: 'Backup dimulai...' });
    // Jalankan async
    cronManager.backupServer(server, 'manual').then(result => {
      console.log(`✅ Backup manual selesai: ${result.filename}`);
    }).catch(err => {
      console.error(`❌ Backup gagal:`, err.message);
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/backups/:serverId/:backupId/download
router.get('/:serverId/:backupId/download', (req, res) => {
  const backup = db.prepare('SELECT * FROM backups WHERE id = ? AND server_id = ?')
    .get(req.params.backupId, req.params.serverId);
  if (!backup) return res.status(404).json({ error: 'Backup tidak ditemukan' });

  const filePath = path.join(BACKUP_DIR, req.params.serverId, backup.filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File backup tidak ada' });

  res.download(filePath, backup.filename);
});

// DELETE /api/backups/:serverId/:backupId
router.delete('/:serverId/:backupId', (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Hanya admin' });

  const backup = db.prepare('SELECT * FROM backups WHERE id = ? AND server_id = ?')
    .get(req.params.backupId, req.params.serverId);
  if (!backup) return res.status(404).json({ error: 'Backup tidak ditemukan' });

  const filePath = path.join(BACKUP_DIR, req.params.serverId, backup.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  db.prepare('DELETE FROM backups WHERE id = ?').run(req.params.backupId);

  res.json({ message: 'Backup dihapus' });
});

module.exports = router;
