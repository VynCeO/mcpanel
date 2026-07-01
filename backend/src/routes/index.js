const authRoutes = require('./auth');
const serverRoutes = require('./servers');
const backupRoutes = require('./backups');
const fileRoutes = require('./files');
const proxmoxRoutes = require('./proxmox');

const setupRoutes = (app) => {
  app.use('/api/auth', authRoutes);
  app.use('/api/servers', serverRoutes);
  app.use('/api/backups', backupRoutes);
  app.use('/api/files', fileRoutes);
  app.use('/api/proxmox', proxmoxRoutes);
};

module.exports = { setupRoutes };
