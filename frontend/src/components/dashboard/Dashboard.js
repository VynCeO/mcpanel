import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Server, Cpu, MemoryStick, HardDrive, Activity, Play, Square, RefreshCw } from 'lucide-react';
import { getServers, getProxmoxStatus, getProxmoxRRD } from '../../utils/api';
import toast from 'react-hot-toast';

function StatCard({ icon: Icon, label, value, sub, color = 'green' }) {
  const colors = {
    green: 'text-green-400 bg-green-500/10',
    blue: 'text-blue-400 bg-blue-500/10',
    yellow: 'text-yellow-400 bg-yellow-500/10',
    purple: 'text-purple-400 bg-purple-500/10'
  };
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-gray-500 text-sm">{label}</p>
          <p className="text-2xl font-bold text-white mt-1">{value}</p>
          {sub && <p className="text-xs text-gray-600 mt-0.5">{sub}</p>}
        </div>
        <div className={`p-2.5 rounded-lg ${colors[color]}`}>
          <Icon size={20} className={colors[color].split(' ')[0]} />
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }) {
  const map = {
    running: 'bg-green-500/20 text-green-400',
    stopped: 'bg-gray-700 text-gray-400',
    error: 'bg-red-500/20 text-red-400',
    unknown: 'bg-yellow-500/20 text-yellow-400'
  };
  return (
    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${map[status] || map.unknown}`}>
      {status || 'unknown'}
    </span>
  );
}

export default function Dashboard() {
  const [servers, setServers] = useState([]);
  const [nodeStatus, setNodeStatus] = useState(null);
  const [rrdData, setRrdData] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchAll = async () => {
      try {
        const [serversRes, nodeRes, rrdRes] = await Promise.allSettled([
          getServers(),
          getProxmoxStatus(),
          getProxmoxRRD('hour')
        ]);
        if (serversRes.status === 'fulfilled') setServers(serversRes.value.data);
        if (nodeRes.status === 'fulfilled') setNodeStatus(nodeRes.value.data);
        if (rrdRes.status === 'fulfilled') {
          const raw = rrdRes.value.data || [];
          setRrdData(raw.slice(-30).map((d, i) => ({
            time: i,
            cpu: ((d.cpu || 0) * 100).toFixed(1),
            mem: (((d.memused || 0) / (d.memtotal || 1)) * 100).toFixed(1)
          })));
        }
      } catch (err) {
        toast.error('Gagal memuat data');
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
    const interval = setInterval(fetchAll, 30000);
    return () => clearInterval(interval);
  }, []);

  const running = servers.filter(s => s.status === 'running').length;

  if (loading) return (
    <div className="p-8 text-gray-500 animate-pulse">Memuat dashboard...</div>
  );

  const cpuPct = nodeStatus ? ((nodeStatus.cpu || 0) * 100).toFixed(1) : '—';
  const memPct = nodeStatus ? (((nodeStatus.memory?.used || 0) / (nodeStatus.memory?.total || 1)) * 100).toFixed(1) : '—';
  const diskPct = nodeStatus ? (((nodeStatus.rootfs?.used || 0) / (nodeStatus.rootfs?.total || 1)) * 100).toFixed(1) : '—';

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-white">Dashboard</h1>
        <p className="text-gray-500 text-sm">Proxmox Node: {process.env.REACT_APP_PROXMOX_NODE || 'pve'}</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Server} label="Total Server" value={servers.length} sub={`${running} berjalan`} color="green" />
        <StatCard icon={Cpu} label="CPU Node" value={`${cpuPct}%`} sub="Penggunaan saat ini" color="blue" />
        <StatCard icon={MemoryStick} label="RAM Node" value={`${memPct}%`}
          sub={nodeStatus ? `${Math.round((nodeStatus.memory?.used || 0) / 1024 / 1024 / 1024)}GB / ${Math.round((nodeStatus.memory?.total || 0) / 1024 / 1024 / 1024)}GB` : ''}
          color="yellow" />
        <StatCard icon={HardDrive} label="Disk Node" value={`${diskPct}%`}
          sub={nodeStatus ? `${Math.round((nodeStatus.rootfs?.used || 0) / 1024 / 1024 / 1024)}GB / ${Math.round((nodeStatus.rootfs?.total || 0) / 1024 / 1024 / 1024)}GB` : ''}
          color="purple" />
      </div>

      {/* Chart */}
      {rrdData.length > 0 && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-300 mb-4 flex items-center gap-2">
            <Activity size={16} className="text-green-400" /> Resource Node (1 jam)
          </h2>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={rrdData}>
              <defs>
                <linearGradient id="cpu" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="mem" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="time" hide />
              <YAxis domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fill: '#6b7280', fontSize: 11 }} width={38} />
              <Tooltip
                contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 12 }}
                formatter={(v, n) => [`${v}%`, n === 'cpu' ? 'CPU' : 'RAM']}
                labelFormatter={() => ''}
              />
              <Area type="monotone" dataKey="cpu" stroke="#22c55e" fill="url(#cpu)" strokeWidth={2} dot={false} />
              <Area type="monotone" dataKey="mem" stroke="#3b82f6" fill="url(#mem)" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
          <div className="flex gap-4 mt-2 text-xs text-gray-500">
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-green-400 inline-block" /> CPU</span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-400 inline-block" /> RAM</span>
          </div>
        </div>
      )}

      {/* Server list */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
          <h2 className="text-sm font-semibold text-gray-300">Server Minecraft</h2>
          <button onClick={() => navigate('/servers')} className="text-xs text-green-400 hover:text-green-300">
            Lihat semua →
          </button>
        </div>
        <div className="divide-y divide-gray-800">
          {servers.length === 0 && (
            <p className="px-5 py-6 text-gray-600 text-sm text-center">Belum ada server. Tambah di menu Servers.</p>
          )}
          {servers.slice(0, 5).map(server => (
            <div
              key={server.id}
              onClick={() => navigate(`/servers/${server.id}`)}
              className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-800/50 cursor-pointer transition-colors"
            >
              <div className="w-8 h-8 rounded-lg bg-green-500/10 flex items-center justify-center flex-shrink-0">
                <Server size={16} className="text-green-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{server.name}</p>
                <p className="text-xs text-gray-500">{server.ip_address}:{server.minecraft_port}</p>
              </div>
              <StatusBadge status={server.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
