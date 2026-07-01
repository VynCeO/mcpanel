const cron = require('node-cron');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const db = require('../utils/database');
const sshManager = require('./ssh');

const BACKUP_DIR = process.env.BACKUP_DIR || './backups';
const MAX_KEEP = parseInt(process.env.BACKUP_MAX_KEEP || '10');

class CronManager {
  constructor() {
    this.tasks = [];
  }

  start() {
    // Auto backup setiap hari jam 3 pagi
    const backupTask = cron.schedule('0 3 * * *', () => {
      this.runAutoBackups();
    }, { timezone: 'Asia/Jakarta' });

    // Cleanup backup lama setiap minggu
    const cleanupTask = cron.schedule('0 4 * * 0', () => {
      this.cleanupOldBackups();
    }, { timezone: 'Asia/Jakarta' });

    this.tasks.push(backupTask, cleanupTask);
    console.log('⏰ Cron jobs aktif: auto-backup 03:00, cleanup Minggu 04:00 WIB');
  }

  async runAutoBackups() {
    console.log('🔄 Menjalankan auto backup...');
    const servers = db.prepare('SELECT * FROM servers WHERE status != ?').all('error');

    for (const server of servers) {
      try {
        await this.backupServer(server, 'auto');
        console.log(`✅ Backup berhasil: ${server.name}`);
      } catch (err) {
        console.error(`❌ Backup gagal untuk ${server.name}:`, err.message);
      }
    }
  }

  async backupServer(server, type = 'manual') {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }

    const backupId = uuidv4();
    const serverBackupDir = path.join(BACKUP_DIR, server.id);
    if (!fs.existsSync(serverBackupDir)) {
      fs.mkdirSync(serverBackupDir, { recursive: true });
    }

    // Catat backup pending
    db.prepare(`
      INSERT INTO backups (id, server_id, filename, type, status)
      VALUES (?, ?, ?, ?, 'pending')
    `).run(backupId, server.id, 'pending', type);

    try {
      const result = await sshManager.createBackupSSH(server, '/tmp/mcpanel_backups');
      const localPath = path.join(serverBackupDir, result.filename);
      
      await sshManager.downloadBackup(server, result.remotePath, localPath);
      
      // Hapus file backup dari remote
      await sshManager.execCommand(server, `rm -f "${result.remotePath}"`);
      
      const stats = fs.statSync(localPath);
      
      db.prepare(`
        UPDATE backups SET filename = ?, size_bytes = ?, status = 'completed', completed_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(result.filename, stats.size, backupId);

      return { id: backupId, filename: result.filename, size: stats.size };
    } catch (err) {
      db.prepare(`UPDATE backups SET status = 'failed' WHERE id = ?`).run(backupId);
      throw err;
    }
  }

  cleanupOldBackups() {
    const servers = db.prepare('SELECT id, name FROM servers').all();
    
    for (const server of servers) {
      const serverBackupDir = path.join(BACKUP_DIR, server.id);
      if (!fs.existsSync(serverBackupDir)) continue;

      const backups = db.prepare(`
        SELECT * FROM backups WHERE server_id = ? AND status = 'completed'
        ORDER BY created_at DESC
      `).all(server.id);

      if (backups.length > MAX_KEEP) {
        const toDelete = backups.slice(MAX_KEEP);
        for (const backup of toDelete) {
          const filePath = path.join(serverBackupDir, backup.filename);
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
          db.prepare('DELETE FROM backups WHERE id = ?').run(backup.id);
          console.log(`🗑️ Backup lama dihapus: ${backup.filename}`);
        }
      }
    }
  }

  stop() {
    this.tasks.forEach(t => t.destroy());
  }
}

module.exports = { CronManager };
