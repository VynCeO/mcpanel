import { useEffect, useRef, useCallback } from 'react';

const WS_URL = process.env.REACT_APP_WS_URL || 'ws://localhost:3001/ws';

export const useWebSocket = (onMessage) => {
  const wsRef = useRef(null);
  const reconnectRef = useRef(null);
  const handlersRef = useRef(onMessage);
  handlersRef.current = onMessage;

  const connect = useCallback(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
    };

    ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        handlersRef.current?.(data);
      } catch {}
    };

    ws.onclose = () => {
      // Auto reconnect setelah 3 detik
      reconnectRef.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => ws.close();
  }, []);

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(reconnectRef.current);
      wsRef.current?.close();
    };
  }, [connect]);

  const send = useCallback((data) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  const subscribeConsole = useCallback((serverId) => {
    send({ type: 'subscribe_console', serverId });
  }, [send]);

  const subscribeResources = useCallback((serverId) => {
    send({ type: 'subscribe_resources', serverId });
  }, [send]);

  const unsubscribe = useCallback((channel) => {
    send({ type: 'unsubscribe', channel });
  }, [send]);

  const sendCommand = useCallback((serverId, command) => {
    send({ type: 'console_command', serverId, command });
  }, [send]);

  return { send, subscribeConsole, subscribeResources, unsubscribe, sendCommand };
};
