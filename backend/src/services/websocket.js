const jwt = require('jsonwebtoken');
const db = require('../utils/database');
const sshManager = require('./ssh');
const proxmox = require('./proxmox');

class WebSocketManager {
  constructor(wss) {
    this.wss = wss;
    this.clients = new Map(); // clientId -> { ws, userId, subscriptions }
    this.logStreams = new Map(); // serverId -> Set of clientIds

    wss.on('connection', (ws, req) => this.handleConnection(ws, req));
    
    // Broadcast resource updates setiap 5 detik
    setInterval(() => this.broadcastResourceUpdates(), 5000);
  }

  handleConnection(ws, req) {
    const clientId = Math.random().toString(36).substr(2, 9);
    this.clients.set(clientId, { ws, userId: null, subscriptions: new Set() });

    ws.on('message', async (data) => {
      try {
        const msg = JSON.parse(data.toString());
        await this.handleMessage(clientId, ws, msg);
      } catch (err) {
        this.send(ws, { type: 'error', message: err.message });
      }
    });

    ws.on('close', () => {
      this.handleDisconnect(clientId);
    });

    this.send(ws, { type: 'connected', clientId });
  }

  async handleMessage(clientId, ws, msg) {
    const client = this.clients.get(clientId);

    switch (msg.type) {
      case 'auth': {
        const payload = jwt.verify(msg.token, process.env.JWT_SECRET);
        client.userId = payload.userId;
        this.send(ws, { type: 'auth_ok', userId: payload.userId });
        break;
      }

      case 'subscribe_console': {
        if (!client.userId) { this.send(ws, { type: 'error', message: 'Belum auth' }); return; }
        const { serverId } = msg;
        client.subscriptions.add(`console:${serverId}`);

        const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId);
        if (!server) { this.send(ws, { type: 'error', message: 'Server tidak ditemukan' }); return; }

        // Kirim log awal
        try {
          const recentLogs = await sshManager.getRecentLogs(server, 50);
          this.send(ws, { type: 'console_history', serverId, data: recentLogs });
          
          // Stream log live
          await sshManager.streamLogs(server, (logData) => {
            if (logData.error) return;
            this.broadcastToSubscribers(`console:${serverId}`, {
              type: 'console_line',
              serverId,
              ...logData
            });
          });
        } catch (err) {
          this.send(ws, { type: 'console_error', serverId, message: err.message });
        }
        break;
      }

      case 'console_command': {
        if (!client.userId) return;
        const { serverId, command } = msg;
        const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId);
        if (!server) return;
        
        await sshManager.sendConsoleCommand(server, command);
        
        // Log activity
        db.prepare(`INSERT INTO activity_log (id, user_id, server_id, action, details) VALUES (?, ?, ?, ?, ?)`)
          .run(require('uuid').v4(), client.userId, serverId, 'console_command', command);
        break;
      }

      case 'subscribe_resources': {
        if (!client.userId) return;
        const { serverId } = msg;
        client.subscriptions.add(`resources:${serverId}`);
        break;
      }

      case 'unsubscribe': {
        client.subscriptions.delete(msg.channel);
        break;
      }
    }
  }

  handleDisconnect(clientId) {
    this.clients.delete(clientId);
  }

  send(ws, data) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(data));
    }
  }

  broadcastToSubscribers(channel, data) {
    for (const [, client] of this.clients) {
      if (client.subscriptions.has(channel)) {
        this.send(client.ws, data);
      }
    }
  }

  broadcastToAll(data) {
    for (const [, client] of this.clients) {
      this.send(client.ws, data);
    }
  }

  async broadcastResourceUpdates() {
    const subscriptions = new Set();
    for (const [, client] of this.clients) {
      for (const sub of client.subscriptions) {
        if (sub.startsWith('resources:')) subscriptions.add(sub);
      }
    }

    for (const sub of subscriptions) {
      const serverId = sub.replace('resources:', '');
      try {
        const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId);
        if (!server) continue;

        // Proxmox resource stats
        const vmStats = await proxmox.getVMStatus(server.vmid, server.vm_type, server.node)
          .catch(() => null);

        if (vmStats) {
          this.broadcastToSubscribers(sub, {
            type: 'resource_update',
            serverId,
            data: {
              cpu: ((vmStats.cpu || 0) * 100).toFixed(1),
              ram: {
                used: Math.round((vmStats.mem || 0) / 1024 / 1024),
                total: Math.round((vmStats.maxmem || 0) / 1024 / 1024)
              },
              disk: {
                used: Math.round((vmStats.disk || 0) / 1024 / 1024 / 1024),
                total: Math.round((vmStats.maxdisk || 0) / 1024 / 1024 / 1024)
              },
              status: vmStats.status,
              uptime: vmStats.uptime
            }
          });
        }
      } catch (err) {
        // Silently skip jika server tidak bisa diakses
      }
    }
  }
}

module.exports = { WebSocketManager };
