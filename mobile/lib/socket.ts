import Constants from 'expo-constants';
import { io, Socket } from 'socket.io-client';

const baseURL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ||
  'http://127.0.0.1:3000';

let socket: Socket | null = null;
let socketReady = false;
const readyListeners = new Set<() => void>();

function notifySocketReady() {
  readyListeners.forEach((listener) => listener());
}

function setSocketReady(ready: boolean) {
  socketReady = ready;
  notifySocketReady();
}

function joinPersonalRoom() {
  if (!socket) return;
  // The live API joins the room, but its authenticate ack often never returns.
  // Waiting on that ack leaves send disabled, so mark the socket ready once connected.
  socket.emit('authenticate');
  setSocketReady(true);
}

export function isSocketReady() {
  return socketReady && !!socket;
}

export function subscribeSocketReady(listener: () => void) {
  readyListeners.add(listener);
  if (socketReady) listener();
  return () => {
    readyListeners.delete(listener);
  };
}

/**
 * Connect (or reconnect) with a Supabase session JWT.
 * Mirrors the web client: token goes in handshake auth,
 * then `authenticate` joins the user's room.
 */
export function connectSocket(token: string | null): Socket {
  if (socket && socket.connected) {
    joinPersonalRoom();
    return socket;
  }
  if (socket) {
    socket.auth = token ? { token } : {};
    socketReady = false;
    socket.connect();
    return socket;
  }
  socket = io(baseURL, {
    transports: ['websocket'],
    auth: token ? { token } : undefined,
    autoConnect: true,
  });
  socket.on('connect', () => {
    joinPersonalRoom();
  });
  socket.on('disconnect', () => {
    setSocketReady(false);
  });
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  setSocketReady(false);
}
