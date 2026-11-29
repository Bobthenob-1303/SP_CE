// ==========================================
// VARIABLES — EDIT EVERYTHING HERE
// ==========================================
const SOCKET = { url: import.meta.env.VITE_WS_URL || 'ws://localhost:3000' };

export function connectSocket(onMessage, onStatus) {
  const socket = new WebSocket(SOCKET.url);
  socket.onopen = () => onStatus('connected');
  socket.onmessage = event => {
    try { onMessage(JSON.parse(event.data)); }
    catch { console.error('Invalid server message'); }
  };
  socket.onclose = () => onStatus('disconnected');
  socket.onerror = () => onStatus('error');
  return socket;
}
export function sendMessage(socket, type, data = {}) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify({ type, ...data }));
  return true;
}
