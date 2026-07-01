const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const db = require('../utils/database');
const { authenticate, requireAdmin, logActivity } = require('../middleware/auth');
const proxmox = require('../services/proxmox');
const sshManager = require('../services/ssh');

const router = express.Router();
router.use(authenticate);

// GET /api/servers
router.get('/', (req, res) => {
  const servers = req.user.role === 'admin'
    ? db.prepare('SELECT s.*, u.username as owner_name FROM servers s LEFT JOIN users u ON s.owner_id = u.id').all()
    : db.prepare('SELECT s.*, u.username as owner_name FROM servers s LEFT JOIN users u ON s.owner_id = u.id WHERE s.owner_id = ?').all(req.user.id);
  res.json(servers);
});

// GET /api/servers/:id
router.get('/:id', (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });
  if (req.user.role !== 'admin' && server.owner_id !== req.user.id)
    return res.status(403).json({ error: 'Akses ditolak' });
  res.json(server);
});

// POST /api/servers (admin)
router.post('/', requireAdmin, [
  body('name').notEmpty().trim(),
  body('vmid').isInt({ min: 100 }),
  body('node').notEmpty(),
  body('ip_address').isIP()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const id = uuidv4();
  const {
    name, description, vmid, vm_type = 'lxc', node,
    ip_address, ssh_port = 22, ssh_user = 'root', ssh_key_path,
    minecraft_port = 25565, minecraft_dir = '/opt/minecraft',
    max_ram = '2G', max_cpu = 2, owner_id
  } = req.body;

  db.prepare(`
    INSERT INTO servers (id, name, description, vmid, vm_type, node, ip_address,
      ssh_port, ssh_user, ssh_key_path, minecraft_port, minecraft_dir,
      max_ram, max_cpu, owner_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, description, vmid, vm_type, node, ip_address,
    ssh_port, ssh_user, ssh_key_path, minecraft_port, minecraft_dir,
    max_ram, max_cpu, owner_id || req.user.id);

  res.status(201).json(db.prepare('SELECT * FROM servers WHERE id = ?').get(id));
});

// PUT /api/servers/:id (admin)
router.put('/:id', requireAdmin, (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  const fields = ['name', 'description', 'ip_address', 'ssh_port', 'ssh_user',
    'ssh_key_path', 'minecraft_port', 'minecraft_dir', 'max_ram', 'max_cpu', 'owner_id'];
  const updates = {};
  fields.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Tidak ada data untuk diupdate' });

  const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  db.prepare(`UPDATE servers SET ${setClauses}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .run(...Object.values(updates), req.params.id);

  res.json(db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id));
});

// DELETE /api/servers/:id (admin)
router.delete('/:id', requireAdmin, (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });
  sshManager.disconnect(req.params.id);
  db.prepare('DELETE FROM servers WHERE id = ?').run(req.params.id);
  res.json({ message: 'Server dihapus' });
});

// --- Power Control ---

// POST /api/servers/:id/start
router.post('/:id/start', logActivity('server_start'), async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  try {
    // Start VM via Proxmox API
    const task = await proxmox.startVM(server.vmid, server.vm_type, server.node);
    db.prepare('UPDATE servers SET status = ? WHERE id = ?').run('running', server.id);

    // Tunggu VM ready lalu start Minecraft via SSH
    setTimeout(async () => {
      try {
        await sshManager.startMinecraft(server);
      } catch (e) {
        console.error('Gagal start Minecraft:', e.message);
      }
    }, 10000);

    res.json({ message: 'VM sedang dinyalakan...', task });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/servers/:id/stop
router.post('/:id/stop', logActivity('server_stop'), async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  try {
    // Stop Minecraft dulu, baru stop VM
    await sshManager.stopMinecraft(server).catch(() => {});
    await new Promise(r => setTimeout(r, 3000));
    const task = await proxmox.stopVM(server.vmid, server.vm_type, server.node);
    db.prepare('UPDATE servers SET status = ? WHERE id = ?').run('stopped', server.id);
    res.json({ message: 'Server sedang dimatikan...', task });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/servers/:id/restart
router.post('/:id/restart', logActivity('server_restart'), async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  try {
    await sshManager.restartMinecraft(server);
    res.json({ message: 'Server Minecraft sedang direstart...' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/servers/:id/status
router.get('/:id/status', async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  try {
    const [vmStatus, mcStatus] = await Promise.allSettled([
      proxmox.getVMStatus(server.vmid, server.vm_type, server.node),
      sshManager.getMinecraftStatus(server)
    ]);

    res.json({
      vm: vmStatus.status === 'fulfilled' ? vmStatus.value : { error: vmStatus.reason?.message },
      minecraft: mcStatus.status === 'fulfilled' ? mcStatus.value : 'unknown'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/servers/:id/metrics
router.get('/:id/metrics', async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  try {
    const { timeframe = 'hour' } = req.query;
    const rrd = await proxmox.getVMRRD(server.vmid, server.vm_type, server.node, timeframe);
    res.json(rrd);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/servers/:id/logs
router.get('/:id/logs', async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  try {
    const lines = parseInt(req.query.lines || '100');
    const logs = await sshManager.getRecentLogs(server, lines);
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/servers/:id/command
router.post('/:id/command', logActivity('mc_command'), async (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server tidak ditemukan' });

  const { command } = req.body;
  if (!command) return res.status(400).json({ error: 'Command diperlukan' });

  try {
    await sshManager.sendConsoleCommand(server, command);
    res.json({ message: 'Command terkirim' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/servers/:id/activity
router.get('/:id/activity', (req, res) => {
  const logs = db.prepare(`
    SELECT al.*, u.username FROM activity_log al
    LEFT JOIN users u ON al.user_id = u.id
    WHERE al.server_id = ? ORDER BY al.created_at DESC LIMIT 50
  `).all(req.params.id);
  res.json(logs);
});

module.exports = router;
