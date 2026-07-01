import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Archive, Plus, Download, Trash2, RefreshCw, Clock, CheckCircle, XCircle, Loader } from 'lucide-react';
import { getServer, getBackups, createBackup, deleteBackup, getBackupDownloadUrl } from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';

const formatSize = (bytes) => {
  if (!bytes) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

const formatDate = (dt) => {
  if (!dt) return '—';
  return new Date(dt).toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
};

const StatusIcon = ({ status }) => {
  switch (status) {
    case 'completed': return <CheckCircle size={15} className="text-green-400" />;
    case 'failed': return <XCircle size={15} className="text-red-400" />;
    case 'pending': return <Loader size={15} className="text-yellow-400 animate-spin" />;
    default: return <Clock size={15} className="text-gray-500" />;
  }
};

export default function BackupsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [server, setServer] = useState(null);
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    getServer(id).then(res => setServer(res.data)).catch(() => {});
    fetchBackups();
  }, [id]);

  const fetchBackups = async () => {
    setLoading(true);
    try {
      const res = await getBackups(id);
      setBackups(res.data);
    } catch (err) {
      toast.error('Gagal memuat backup');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    setCreating(true);
    try {
      await createBackup(id);
      toast.success('Backup dimulai! Proses berjalan di background.');
      setTimeout(fetchBackups, 3000);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Gagal membuat backup');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (backupId, filename) => {
    if (!window.confirm(`Hapus backup "${filename}"?`)) return;
    try {
      await deleteBackup(id, backupId);
      toast.success('Backup dihapus');
      fetchBackups();
    } catch (err) {
      toast.error('Gagal menghapus backup');
    }
  };

  const totalSize = backups.filter(b => b.status === 'completed').reduce((s, b) => s + (b.size_bytes || 0), 0);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-gray-800 bg-gray-900 flex-shrink-0">
        <button onClick={() => navigate('/servers')} className="text-gray-500 hover:text-gray-300 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <Archive size={18} className="text-purple-400" />
        <div className="flex-1">
          <span className="text-sm font-semibold text-white">{server?.name}</span>
          <span className="text-gray-500 text-sm ml-2">/ Backup</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchBackups} className="text-gray-500 hover:text-gray-300 p-1.5 rounded-lg hover:bg-gray-800 transition-colors">
            <RefreshCw size={15} />
          </button>
          <button
            onClick={handleCreate}
            disabled={creating}
            className="flex items-center gap-1.5 text-sm bg-purple-500/20 text-purple-400 hover:bg-purple-500/30 disabled:opacity-50 px-3 py-1.5 rounded-lg transition-colors"
          >
            <Plus size={14} />
            {creating ? 'Memproses...' : 'Backup Sekarang'}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 p-5 border-b border-gray-800">
        <div className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <p className="text-xs text-gray-500">Total Backup</p>
          <p className="text-2xl font-bold text-white mt-1">{backups.length}</p>
        </div>
        <div className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <p className="text-xs text-gray-500">Berhasil</p>
          <p className="text-2xl font-bold text-green-400 mt-1">
            {backups.filter(b => b.status === 'completed').length}
          </p>
        </div>
        <div className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <p className="text-xs text-gray-500">Total Ukuran</p>
          <p className="text-2xl font-bold text-purple-400 mt-1">{formatSize(totalSize)}</p>
        </div>
      </div>

      {/* Auto backup info */}
      <div className="mx-5 mt-4 px-4 py-3 bg-purple-500/10 border border-purple-500/20 rounded-xl text-xs text-purple-300 flex items-center gap-2">
        <Clock size={13} />
        Auto backup aktif setiap hari pukul 03:00 WIB • Maksimal {process.env.REACT_APP_BACKUP_MAX_KEEP || 10} backup disimpan
      </div>

      {/* Backup list */}
      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <p className="text-gray-600 text-sm animate-pulse">Memuat backup...</p>
        ) : backups.length === 0 ? (
          <div className="text-center py-12 text-gray-600">
            <Archive size={36} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">Belum ada backup. Buat backup pertama!</p>
          </div>
        ) : (
          <div className="space-y-2">
            {backups.map(backup => (
              <div
                key={backup.id}
                className="flex items-center gap-4 bg-gray-900 border border-gray-800 rounded-xl px-5 py-3.5 hover:border-gray-700 transition-colors"
              >
                <StatusIcon status={backup.status} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white truncate">{backup.filename}</p>
                  <div className="flex items-center gap-3 text-xs text-gray-500 mt-0.5">
                    <span>{formatDate(backup.created_at)}</span>
                    <span>•</span>
                    <span className={`capitalize px-1.5 py-0.5 rounded text-xs ${
                      backup.type === 'auto' ? 'bg-blue-500/10 text-blue-400' : 'bg-gray-700 text-gray-400'
                    }`}>{backup.type}</span>
                    {backup.size_bytes > 0 && <><span>•</span><span>{formatSize(backup.size_bytes)}</span></>}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {backup.status === 'completed' && (
                    <a
                      href={getBackupDownloadUrl(id, backup.id)}
                      download
                      className="p-1.5 text-gray-500 hover:text-green-400 hover:bg-green-500/10 rounded-lg transition-colors"
                      title="Download"
                    >
                      <Download size={15} />
                    </a>
                  )}
                  {user?.role === 'admin' && (
                    <button
                      onClick={() => handleDelete(backup.id, backup.filename)}
                      className="p-1.5 text-gray-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                      title="Hapus"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
