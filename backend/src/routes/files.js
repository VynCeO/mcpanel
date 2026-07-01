const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../utils/database');
const { authenticate } = require('../middleware/auth');
const sshManager = require('../services/ssh');

const router = express.Router();
router.use(authenticate);

const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: (parseInt(process.env.UPLOAD_MAX_SIZE_MB || '100')) * 1024 * 1024 }
});

function getServer(id, userId, role) {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(id);
  if (!server) return null;
  if (role !== 'admin' && server.owner_id !== userId) return null;
  return server;
}

// GET /api/files/:serverId/list?path=/opt/minecraft
router.get('/:serverId/list', async (req, res) => {
  const server = getServer(req.params.serverId, req.user.id, req.user.role);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan atau akses ditolak' });

  const dirPath = req.query.path || server.minecraft_dir || '/opt/minecraft';

  try {
    const output = await sshManager.listFiles(server, dirPath);
    // Parse ls -la output
    const files = output.split('\n').filter(l => l.trim()).map(line => {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 9) return null;
      const perms = parts[0];
      const size = parseInt(parts[4]) || 0;
      const date = `${parts[5]} ${parts[6]}`;
      const name = parts.slice(7).join(' ');
      return {
        name,
        type: perms.startsWith('d') ? 'directory' : perms.startsWith('l') ? 'symlink' : 'file',
        size,
        date,
        permissions: perms
      };
    }).filter(f => f && f.name !== '.' && f.name !== '..');

    res.json({ path: dirPath, files });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/files/:serverId/read?path=/opt/minecraft/server.properties
router.get('/:serverId/read', async (req, res) => {
  const server = getServer(req.params.serverId, req.user.id, req.user.role);
  if (!server) return res.status(404).json({ error: 'Akses ditolak' });

  const { path: filePath } = req.query;
  if (!filePath) return res.status(400).json({ error: 'Path file diperlukan' });

  try {
    const content = await sshManager.readFile(server, filePath);
    res.json({ path: filePath, content });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/files/:serverId/write
router.put('/:serverId/write', async (req, res) => {
  const server = getServer(req.params.serverId, req.user.id, req.user.role);
  if (!server) return res.status(404).json({ error: 'Akses ditolak' });

  const { path: filePath, content } = req.body;
  if (!filePath || content === undefined) return res.status(400).json({ error: 'Path dan content diperlukan' });

  // Blokir path berbahaya
  const dangerous = ['etc/passwd', 'etc/shadow', 'etc/ssh', '.ssh/authorized_keys'];
  if (dangerous.some(d => filePath.includes(d))) {
    return res.status(403).json({ error: 'Path tidak diizinkan' });
  }

  try {
    await sshManager.writeFile(server, filePath, content);
    res.json({ message: 'File berhasil disimpan' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/files/:serverId/upload
router.post('/:serverId/upload', upload.single('file'), async (req, res) => {
  const server = getServer(req.params.serverId, req.user.id, req.user.role);
  if (!server) return res.status(404).json({ error: 'Akses ditolak' });

  if (!req.file) return res.status(400).json({ error: 'File diperlukan' });

  const remotePath = req.body.remotePath || `${server.minecraft_dir}/${req.file.originalname}`;

  try {
    await sshManager.uploadFile(server, req.file.path, remotePath);
    fs.unlinkSync(req.file.path); // Hapus file temp
    res.json({ message: `File berhasil diupload ke ${remotePath}` });
  } catch (err) {
    if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/files/:serverId/delete
router.delete('/:serverId/delete', async (req, res) => {
  const server = getServer(req.params.serverId, req.user.id, req.user.role);
  if (!server) return res.status(404).json({ error: 'Akses ditolak' });

  const { path: filePath } = req.body;
  if (!filePath) return res.status(400).json({ error: 'Path diperlukan' });

  // Jangan sampai hapus root atau mc dir
  if (filePath === '/' || filePath === server.minecraft_dir) {
    return res.status(403).json({ error: 'Tidak bisa menghapus direktori root atau Minecraft' });
  }

  try {
    await sshManager.deleteFile(server, filePath);
    res.json({ message: 'File dihapus' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
