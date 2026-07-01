const express = require('express');
const { authenticate, requireAdmin } = require('../middleware/auth');
const proxmox = require('../services/proxmox');

const router = express.Router();
router.use(authenticate);

// GET /api/proxmox/status - Status node Proxmox
router.get('/status', async (req, res) => {
  try {
    const status = await proxmox.getNodeStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: 'Tidak bisa terhubung ke Proxmox: ' + err.message });
  }
});

// GET /api/proxmox/vms - List semua VM/LXC
router.get('/vms', requireAdmin, async (req, res) => {
  try {
    const vms = await proxmox.listVMs();
    res.json(vms);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/proxmox/rrd - Node resource history chart
router.get('/rrd', async (req, res) => {
  try {
    const { timeframe = 'hour' } = req.query;
    const data = await proxmox.getNodeRRD(undefined, timeframe);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
