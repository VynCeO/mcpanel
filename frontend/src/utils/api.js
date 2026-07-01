import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || '/api';

const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Auth
export const login = (data) => api.post('/auth/login', data);
export const getMe = () => api.get('/auth/me');
export const changePassword = (data) => api.put('/auth/password', data);
export const getUsers = () => api.get('/auth/users');
export const createUser = (data) => api.post('/auth/register', data);
export const deleteUser = (id) => api.delete(`/auth/users/${id}`);

// Servers
export const getServers = () => api.get('/servers');
export const getServer = (id) => api.get(`/servers/${id}`);
export const createServer = (data) => api.post('/servers', data);
export const updateServer = (id, data) => api.put(`/servers/${id}`, data);
export const deleteServer = (id) => api.delete(`/servers/${id}`);
export const startServer = (id) => api.post(`/servers/${id}/start`);
export const stopServer = (id) => api.post(`/servers/${id}/stop`);
export const restartServer = (id) => api.post(`/servers/${id}/restart`);
export const getServerStatus = (id) => api.get(`/servers/${id}/status`);
export const getServerMetrics = (id, timeframe) => api.get(`/servers/${id}/metrics`, { params: { timeframe } });
export const getLogs = (id, lines) => api.get(`/servers/${id}/logs`, { params: { lines } });
export const sendCommand = (id, command) => api.post(`/servers/${id}/command`, { command });
export const getActivity = (id) => api.get(`/servers/${id}/activity`);

// Backups
export const getBackups = (serverId) => api.get(`/backups/${serverId}`);
export const createBackup = (serverId) => api.post(`/backups/${serverId}`);
export const deleteBackup = (serverId, backupId) => api.delete(`/backups/${serverId}/${backupId}`);
export const getBackupDownloadUrl = (serverId, backupId) =>
  `${API_URL}/backups/${serverId}/${backupId}/download`;

// Files
export const listFiles = (serverId, path) => api.get(`/files/${serverId}/list`, { params: { path } });
export const readFile = (serverId, path) => api.get(`/files/${serverId}/read`, { params: { path } });
export const writeFile = (serverId, path, content) => api.put(`/files/${serverId}/write`, { path, content });
export const uploadFile = (serverId, file, remotePath) => {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('remotePath', remotePath);
  return api.post(`/files/${serverId}/upload`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
};
export const deleteFile = (serverId, path) => api.delete(`/files/${serverId}/delete`, { data: { path } });

// Proxmox
export const getProxmoxStatus = () => api.get('/proxmox/status');
export const getProxmoxVMs = () => api.get('/proxmox/vms');
export const getProxmoxRRD = (timeframe) => api.get('/proxmox/rrd', { params: { timeframe } });

export default api;
