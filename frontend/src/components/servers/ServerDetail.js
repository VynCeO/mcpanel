import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Server, Play, Square, RefreshCw,
  Terminal, FolderOpen, Archive, Cpu, MemoryStick,
  HardDrive, Activity, Users, Wifi
} from 'lucide-react';
import { getServer, getServerStatus, getServerMetrics, startServer, stopServer, restartServer } from '../../utils/api';
import { useWebSocket } from '../../hooks/useWebSocket';

export default function ServerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [server, setServer] = useState(null);
  const [status, setStatus] = useState(null);
  const [metrics, setMetrics] = useState([]);
  const [liveResources, setLiveResources] = useState(null);
  const [actionLoading, setActionLoading] = useState('');
  const [timeframe, setTimeframe] = useState('hour');

  useEffect(() => {
    getServer(id).then(res => setServer(res.data)).catch(() => toast.error('Server tidak ditemukan'));
    getServerStatus(id).then(res => setStatus(res.data)).catch(() => {});
    loadMetrics();
  }, [id]);

  useEffect(() => { loadMetrics(); }, [timeframe]);

  const loadMetrics = async () => {
    try {
      const res = await getServerMetrics(id, timeframe);
      const raw = res.data || [];
      setMetrics(raw.slice(-40).map((d, i) => ({
        i,
        cpu: ((d.cpu || 0) * 100).toFixed(1),
        mem: (((d.mem || 0) / (d.maxmem || 1)) * 100).toFixed(1),
        disk: (((d.disk || 0) / (d.maxdisk || 1)) * 100).toFixed(1),
      })));
    } catch {}
  };

  const handleWsMessage = useCallback((msg) => {
    if (msg.type === 'resource_update' && msg.serverId === id) {
      setLiveResources(msg.data);
    }
  }, [id]);

  const { subscribeResources } = useWebSocket(handleWsMessage);
  useEffect(() => { subscribeResources(id); }, [id, subscribeResources]);

  const handleAction = async (action, fn) => {
    setActionLoading(action);
    try {
      await fn(id);
      toast.success(`${action} berhasil dikirim`);
      setTimeout(() => getServerStatus(id).then(r => setStatus(r.data)).catch(() => {}), 2000);
    } catch (err) {
      toast.error(err.response?.data?.error || `${action} gagal`);
    } finally {
      setActionLoading('');
    }
  };

  const vmStatus = status?.vm?.status || liveResources?.status || 'unknown';
  const mcRunning = status?.minecraft === 'running';

  const cpu = liveResources?.cpu ?? (metrics.slice(-1)[0]?.cpu ?? '—');
  const ramUsed = liveResources?.ram?.used ?? '—';
  const ramTotal = liveResources?.ram?.total ?? '—';
  const diskUsed = liveResources?.disk?.used ?? '—';
  const diskTotal = liveResources?.disk?.total ?? '—';

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/servers')} className="text-gray-500 hover:text-gray-300 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div className="w-9 h-9 rounded-xl bg-green-500/15 flex items-center justify-center">
          <Server size={18} className="text-green-400" />
        </div>
        <div className="flex-1">
          <h1 className="text-lg font-bold text-white">{server?.name || '...'}</h1>
          <p className="text-xs text-gray-500">{server?.ip_address}:{server?.minecraft_port} · VMID {server?.vmid}</p>
        </div>
        {/* Status badges */}
        <div className="flex items-center gap-2 text-xs">
          <span className={`px-2.5 py-1 rounded-full font-medium ${vmStatus === 'running' ? 'bg-green-500/15 text-green-400' : 'bg-gray-800 text-gray-500'}`}>
            VM: {vmStatus}
          </span>
          <span className={`px-2.5 py-1 rounded-full font-medium ${mcRunning ? 'bg-emerald-500/15 text-emerald-400' : 'bg-gray-800 text-gray-500'}`}>
            MC: {mcRunning ? 'running' : 'stopped'}
          </span>
        </div>
      </div>

      {/* Power controls */}
      <div className="flex flex-wrap gap-2">
        {[
          { label: 'Start', action: 'start', fn: startServer, icon: Play, cls: 'bg-green-500/15 text-green-400 hover:bg-green-500/25' },
          { label: 'Stop', action: 'stop', fn: stopServer, icon: Square, cls: 'bg-red-500/15 text-red-400 hover:bg-red-500/25' },
          { label: 'Restart MC', action: 'restart', fn: restartServer, icon: RefreshCw, cls: 'bg-yellow-500/15 text-yellow-400 hover:bg-yellow-500/25' },
        ].map(({ label, action, fn, icon: Icon, cls }) => (
          <button
            key={action}
            onClick={() => handleAction(label, fn)}
            disabled={!!actionLoading}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-40 ${cls}`}
          >
            <Icon size={15} className={actionLoading === label ? 'animate-spin' : ''} />
            {actionLoading === label ? '...' : label}
          </button>
        ))}
        <div className="flex-1" />
        {[
          { label: 'Console', path: 'console', icon: Terminal, cls: 'text-green-400 border-green-500/30 hover:bg-green-500/10' },
          { label: 'Files', path: 'files', icon: FolderOpen, cls: 'text-blue-400 border-blue-500/30 hover:bg-blue-500/10' },
          { label: 'Backup', path: 'backups', icon: Archive, cls: 'text-purple-400 border-purple-500/30 hover:bg-purple-500/10' },
        ].map(({ label, path, icon: Icon, cls }) => (
          <button
            key={path}
            onClick={() => navigate(`/servers/${id}/${path}`)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${cls}`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {/* Live resource cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { icon: Cpu, label: 'CPU', value: `${cpu}%`, color: 'green' },
          { icon: MemoryStick, label: 'RAM', value: ramUsed !== '—' ? `${ramUsed}/${ramTotal} MB` : '—', color: 'blue' },
          { icon: HardDrive, label: 'Disk', value: diskUsed !== '—' ? `${diskUsed}/${diskTotal} GB` : '—', color: 'yellow' },
          { icon: Wifi, label: 'Uptime', value: status?.vm?.uptime ? `${Math.floor((status.vm.uptime || 0) / 3600)}h` : '—', color: 'purple' },
        ].map(({ icon: Icon, label, value, color }) => {
          const clr = { green: 'text-green-400 bg-green-500/10', blue: 'text-blue-400 bg-blue-500/10', yellow: 'text-yellow-400 bg-yellow-500/10', purple: 'text-purple-400 bg-purple-500/10' }[color];
          return (
            <div key={label} className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-gray-500">{label}</span>
                <div className={`p-1.5 rounded-lg ${clr}`}>
                  <Icon size={12} className={clr.split(' ')[0]} />
                </div>
              </div>
              <p className="text-xl font-bold text-white">{value}</p>
            </div>
          );
        })}
      </div>

      {/* Metrics chart */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
            <Activity size={15} className="text-green-400" /> Resource History
          </h2>
          <div className="flex gap-1">
            {['hour', 'day', 'week'].map(tf => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded text-xs transition-colors ${timeframe === tf ? 'bg-green-500/20 text-green-400' : 'text-gray-500 hover:text-gray-300'}`}
              >
                {tf === 'hour' ? '1J' : tf === 'day' ? '1H' : '1M'}
              </button>
            ))}
          </div>
        </div>
        {metrics.length > 0 ? (
          <ResponsiveContainer width="100%" height={160}>
            <AreaChart data={metrics}>
              <defs>
                <linearGradient id="vcpu" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22c55e" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="vmem" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="i" hide />
              <YAxis domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fill: '#4b5563', fontSize: 11 }} width={36} />
              <Tooltip
                contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 12 }}
                formatter={(v, n) => [`${v}%`, n === 'cpu' ? 'CPU' : 'RAM']}
                labelFormatter={() => ''}
              />
              <Area type="monotone" dataKey="cpu" stroke="#22c55e" fill="url(#vcpu)" strokeWidth={2} dot={false} />
              <Area type="monotone" dataKey="mem" stroke="#3b82f6" fill="url(#vmem)" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-40 flex items-center justify-center text-gray-700 text-sm">
            Tidak ada data metrik — pastikan VM berjalan
          </div>
        )}
        <div className="flex gap-4 mt-2 text-xs text-gray-600">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-green-400" /> CPU</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-400" /> RAM</span>
        </div>
      </div>

      {/* Server info */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-gray-300 mb-3">Informasi Server</h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
          {[
            ['Node Proxmox', server?.node],
            ['Tipe VM', server?.vm_type?.toUpperCase()],
            ['VMID', server?.vmid],
            ['IP Address', server?.ip_address],
            ['Port Minecraft', server?.minecraft_port],
            ['SSH Port', server?.ssh_port],
            ['SSH User', server?.ssh_user],
            ['Max RAM', server?.max_ram],
            ['Max CPU', `${server?.max_cpu} core`],
            ['Direktori MC', server?.minecraft_dir],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 border-b border-gray-800/50 pb-2">
              <dt className="text-gray-500">{k}</dt>
              <dd className="text-gray-300 font-mono text-xs text-right">{v || '—'}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
