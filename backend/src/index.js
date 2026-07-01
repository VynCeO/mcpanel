require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

const db = require('./utils/database');
const { setupRoutes } = require('./routes');
const { WebSocketManager } = require('./services/websocket');
const { CronManager } = require('./services/cron');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });

// Middleware
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));
app.use(morgan('combined'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Static files (uploads)
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Routes
setupRoutes(app);

// WebSocket
const wsManager = new WebSocketManager(wss);
app.set('wsManager', wsManager);

// Cron jobs (backup otomatis dll)
const cronManager = new CronManager();
cronManager.start();

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', version: '1.0.0', time: new Date().toISOString() });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error'
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🚀 MCPanel Backend berjalan di port ${PORT}`);
  console.log(`📊 Database: ${process.env.DB_PATH || './data/mcpanel.db'}`);
  console.log(`🌐 WebSocket aktif di ws://localhost:${PORT}/ws`);
});

module.exports = { app, server };
