import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Server, Plus, Play, Square, RefreshCw, Trash2, Terminal, FolderOpen, Archive, Settings } from 'lucide-react';
import { getServers, createServer, deleteServer, startServer, stopServer, restartServer } from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';

function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={onClose}>
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg p-6 mx-4" onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-white mb-5">{title}</h2>
        {children}
      </div>
    </div>
  );
}

const statusColors = {
  running: 'text-green-400',
  stopped: 'text-gray-500',
  error: 'text-red-400',
  unknown: 'text-yellow-400'
};

const StatusDot = ({ status }) => (
  <span className={`inline-block w-2 h-2 rounded-full mr-2 ${
    status === 'running' ? 'bg-green-400 animate-pulse' :
    status === 'stopped' ? 'bg-gray-600' :
    status === 'error' ? 'bg-red-400' : 'bg-yellow-400'
  }`} />
);

export default function ServersPage() {
  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [actionLoading, setActionLoading] = useState({});
  const [form, setForm] = useState({
    name: '', description: '', vmid: '', node: 'pve', vm_type: 'lxc',
    ip_address: '', ssh_port: 22, ssh_user: 'root', ssh_key_path: '',
    minecraft_port: 25565, minecraft_dir: '/opt/minecraft',
    max_ram: '2G', max_cpu: 2
  });
  const { user } = useAuth();
  const navigate = useNavigate();

  const fetchServers = async () => {
    try {
      const res = await getServers();
      setServers(res.data);
    } catch (err) {
      toast.error('Gagal memuat servers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchServers(); }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await createServer({ ...form, vmid: parseInt(form.vmid), ssh_port: parseInt(form.ssh_port) });
      toast.success('Server berhasil ditambahkan!');
      setShowAdd(false);
      setForm({ name: '', description: '', vmid: '', node: 'pve', vm_type: 'lxc', ip_address: '', ssh_port: 22, ssh_user: 'root', ssh_key_path: '', minecraft_port: 25565, minecraft_dir: '/opt/minecraft', max_ram: '2G', max_cpu: 2 });
      fetchServers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Gagal menambah server');
    }
  };

  const handleAction = async (id, action, fn) => {
    setActionLoading(p => ({ ...p, [`${id}-${action}`]: true }));
    try {
      await fn(id);
      toast.success(`${action} berhasil`);
      fetchServers();
    } catch (err) {
      toast.error(err.response?.data?.error || `${action} gagal`);
    } finally {
      setActionLoading(p => ({ ...p, [`${id}-${action}`]: false }));
    }
  };

  const handleDelete = async (server) => {
    if (!window.confirm(`Hapus server "${server.name}"? Data di Proxmox tidak akan dihapus.`)) return;
    try {
      await deleteServer(server.id);
      toast.success('Server dihapus');
      fetchServers();
    } catch (err) {
      toast.error('Gagal menghapus');
    }
  };

  const inputClass = "w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500 transition-colors";
  const labelClass = "block text-xs font-medium text-gray-400 mb-1";

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-white">Servers</h1>
          <p className="text-gray-500 text-sm">{servers.length} server terdaftar</p>
        </div>
        {user?.role === 'admin' && (
          <button
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-2 bg-green-500 hover:bg-green-400 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} /> Tambah Server
          </button>
        )}
      </div>

      {/* Server grid */}
      {loading ? (
        <p className="text-gray-600 animate-pulse">Memuat...</p>
      ) : servers.length === 0 ? (
        <div className="text-center py-16 text-gray-600">
          <Server size={40} className="mx-auto mb-3 opacity-30" />
          <p>Belum ada server. Tambah server pertamamu!</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {servers.map(server => (
            <div key={server.id} className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden hover:border-gray-700 transition-colors">
              {/* Card header */}
              <div className="px-5 py-4 border-b border-gray-800">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-white">{server.name}</h3>
                    <p className="text-xs text-gray-500 mt-0.5">{server.description || 'Tidak ada deskripsi'}</p>
                  </div>
                  <div className="flex items-center gap-1 text-xs">
                    <StatusDot status={server.status} />
                    <span className={statusColors[server.status] || 'text-gray-400'}>{server.status}</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-500">
                  <span>VMID: {server.vmid}</span>
                  <span>•</span>
                  <span>{server.ip_address}:{server.minecraft_port}</span>
                  <span>•</span>
                  <span className="uppercase">{server.vm_type}</span>
                </div>
              </div>

              {/* Actions */}
              <div className="px-5 py-3 flex flex-wrap gap-2">
                <button
                  onClick={() => handleAction(server.id, 'start', startServer)}
                  disabled={actionLoading[`${server.id}-start`]}
                  className="flex items-center gap-1 text-xs bg-green-500/10 text-green-400 hover:bg-green-500/20 px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                >
                  <Play size={12} /> Start
                </button>
                <button
                  onClick={() => handleAction(server.id, 'stop', stopServer)}
                  disabled={actionLoading[`${server.id}-stop`]}
                  className="flex items-center gap-1 text-xs bg-red-500/10 text-red-400 hover:bg-red-500/20 px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                >
                  <Square size={12} /> Stop
                </button>
                <button
                  onClick={() => handleAction(server.id, 'restart', restartServer)}
                  disabled={actionLoading[`${server.id}-restart`]}
                  className="flex items-center gap-1 text-xs bg-yellow-500/10 text-yellow-400 hover:bg-yellow-500/20 px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                >
                  <RefreshCw size={12} /> Restart
                </button>
              </div>

              {/* Nav links */}
              <div className="px-5 py-3 border-t border-gray-800 flex gap-3">
                <button onClick={() => navigate(`/servers/${server.id}/console`)} className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-green-400 transition-colors">
                  <Terminal size={13} /> Console
                </button>
                <button onClick={() => navigate(`/servers/${server.id}/files`)} className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-blue-400 transition-colors">
                  <FolderOpen size={13} /> Files
                </button>
                <button onClick={() => navigate(`/servers/${server.id}/backups`)} className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-purple-400 transition-colors">
                  <Archive size={13} /> Backup
                </button>
                {user?.role === 'admin' && (
                  <button onClick={() => handleDelete(server)} className="ml-auto flex items-center gap-1.5 text-xs text-gray-600 hover:text-red-400 transition-colors">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Server Modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Tambah Server Minecraft">
        <form onSubmit={handleAdd} className="space-y-3 max-h-[70vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className={labelClass}>Nama Server *</label>
              <input className={inputClass} placeholder="Survival SMP" required
                value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div className="col-span-2">
              <label className={labelClass}>Deskripsi</label>
              <input className={inputClass} placeholder="Server survival utama"
                value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
            </div>
            <div>
              <label className={labelClass}>VMID Proxmox *</label>
              <input className={inputClass} type="number" placeholder="100" required
                value={form.vmid} onChange={e => setForm(p => ({ ...p, vmid: e.target.value }))} />
            </div>
            <div>
              <label className={labelClass}>Tipe VM</label>
              <select className={inputClass} value={form.vm_type} onChange={e => setForm(p => ({ ...p, vm_type: e.target.value }))}>
                <option value="lxc">LXC Container</option>
                <option value="qemu">QEMU/KVM</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Node Proxmox *</label>
              <input className={inputClass} placeholder="pve" value={form.node}
                onChange={e => setForm(p => ({ ...p, node: e.target.value }))} />
            </div>
            <div>
              <label className={labelClass}>IP Address *</label>
              <input className={inputClass} placeholder="192.168.1.101" required
                value={form.ip_address} onChange={e => setForm(p => ({ ...p, ip_address: e.target.value }))} />
            </div>
            <div>
              <label className={labelClass}>SSH Port</label>
              <input className={inputClass} type="number" value={form.ssh_port}
                onChange={e => setForm(p => ({ ...p, ssh_port: e.target.value }))} />
            </div>
            <div>
              <label className={labelClass}>SSH User</label>
              <input className={inputClass} value={form.ssh_user}
                onChange={e => setForm(p => ({ ...p, ssh_user: e.target.value }))} />
            </div>
            <div className="col-span-2">
              <label className={labelClass}>SSH Key Path (opsional)</label>
              <input className={inputClass} placeholder="/root/.ssh/id_rsa"
                value={form.ssh_key_path} onChange={e => setForm(p => ({ ...p, ssh_key_path: e.target.value }))} />
            </div>
            <div>
              <label className={labelClass}>Minecraft Port</label>
              <input className={inputClass} type="number" value={form.minecraft_port}
                onChange={e => setForm(p => ({ ...p, minecraft_port: e.target.value }))} />
            </div>
            <div>
              <label className={labelClass}>Max RAM</label>
              <input className={inputClass} placeholder="2G" value={form.max_ram}
                onChange={e => setForm(p => ({ ...p, max_ram: e.target.value }))} />
            </div>
            <div className="col-span-2">
              <label className={labelClass}>Direktori Minecraft</label>
              <input className={inputClass} placeholder="/opt/minecraft" value={form.minecraft_dir}
                onChange={e => setForm(p => ({ ...p, minecraft_dir: e.target.value }))} />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowAdd(false)}
              className="flex-1 py-2 rounded-lg border border-gray-700 text-gray-400 hover:text-white text-sm transition-colors">
              Batal
            </button>
            <button type="submit"
              className="flex-1 py-2 rounded-lg bg-green-500 hover:bg-green-400 text-white text-sm font-medium transition-colors">
              Tambah
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
