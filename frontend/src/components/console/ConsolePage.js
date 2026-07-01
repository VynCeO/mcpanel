import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Send, Terminal, Wifi, WifiOff } from 'lucide-react';
import { getServer, getLogs } from '../../utils/api';
import { useWebSocket } from '../../hooks/useWebSocket';
import toast from 'react-hot-toast';

const LOG_COLORS = {
  'INFO': 'text-gray-300',
  'WARN': 'text-yellow-400',
  'ERROR': 'text-red-400',
  'FATAL': 'text-red-600 font-bold',
  'DEBUG': 'text-gray-500',
  'Server': 'text-green-400',
  'joined': 'text-blue-400',
  'left': 'text-orange-400',
  'Done': 'text-green-300 font-semibold',
};

function colorLine(line) {
  for (const [key, cls] of Object.entries(LOG_COLORS)) {
    if (line.includes(key)) return cls;
  }
  return 'text-gray-400';
}

export default function ConsolePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [server, setServer] = useState(null);
  const [logs, setLogs] = useState([]);
  const [command, setCommand] = useState('');
  const [wsConnected, setWsConnected] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  // Fetch server info
  useEffect(() => {
    getServer(id).then(res => setServer(res.data)).catch(() => toast.error('Server tidak ditemukan'));
    getLogs(id, 100).then(res => {
      const lines = res.data.logs.split('\n').filter(Boolean);
      setLogs(lines.map(l => ({ text: l, ts: Date.now() })));
    }).catch(() => {});
  }, [id]);

  // WS handler
  const handleWsMessage = useCallback((msg) => {
    switch (msg.type) {
      case 'auth_ok':
        setWsConnected(true);
        break;
      case 'console_history':
        if (msg.serverId === id) {
          const lines = (msg.data || '').split('\n').filter(Boolean);
          setLogs(lines.map(l => ({ text: l, ts: Date.now() })));
        }
        break;
      case 'console_line':
        if (msg.serverId === id && msg.data) {
          setLogs(prev => [...prev.slice(-500), { text: msg.data.trim(), ts: Date.now() }]);
        }
        break;
      case 'console_error':
        if (msg.serverId === id) {
          toast.error('Console error: ' + msg.message);
        }
        break;
    }
  }, [id]);

  const { subscribeConsole, sendCommand: wsSend } = useWebSocket(handleWsMessage);

  useEffect(() => {
    if (wsConnected) {
      subscribeConsole(id);
    }
  }, [wsConnected, id, subscribeConsole]);

  // Auto scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const handleSend = () => {
    if (!command.trim()) return;
    wsSend(id, command.trim());
    setHistory(p => [command.trim(), ...p.slice(0, 49)]);
    setHistoryIdx(-1);
    setCommand('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') { handleSend(); return; }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(idx);
      setCommand(history[idx] || '');
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const idx = Math.max(historyIdx - 1, -1);
      setHistoryIdx(idx);
      setCommand(idx === -1 ? '' : history[idx]);
    }
  };

  return (
    <div className="flex flex-col h-full bg-gray-950">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-gray-800 bg-gray-900 flex-shrink-0">
        <button onClick={() => navigate(`/servers`)} className="text-gray-500 hover:text-gray-300 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <Terminal size={18} className="text-green-400" />
        <div className="flex-1">
          <span className="text-sm font-semibold text-white">{server?.name}</span>
          <span className="text-xs text-gray-500 ml-2">Console</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          {wsConnected
            ? <><Wifi size={13} className="text-green-400" /><span className="text-green-400">Live</span></>
            : <><WifiOff size={13} className="text-gray-500" /><span className="text-gray-500">Offline</span></>
          }
        </div>
      </div>

      {/* Log output */}
      <div
        className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-0.5 bg-gray-950"
        onClick={() => inputRef.current?.focus()}
      >
        {logs.length === 0 && (
          <p className="text-gray-700 select-none">Menunggu log server...</p>
        )}
        {logs.map((log, i) => (
          <div key={i} className={`leading-5 whitespace-pre-wrap break-all ${colorLine(log.text)}`}>
            {log.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex items-center gap-2 px-4 py-3 border-t border-gray-800 bg-gray-900 flex-shrink-0">
        <span className="text-green-500 font-mono text-sm select-none">{'>'}</span>
        <input
          ref={inputRef}
          type="text"
          value={command}
          onChange={e => setCommand(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ketik command Minecraft (e.g. say Hello, list, time set day)"
          className="flex-1 bg-transparent text-sm text-green-300 placeholder-gray-700 focus:outline-none font-mono"
          autoFocus
        />
        <button
          onClick={handleSend}
          disabled={!command.trim() || !wsConnected}
          className="p-1.5 text-green-400 hover:text-green-300 disabled:text-gray-700 transition-colors"
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  );
}
