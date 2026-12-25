import Constants from 'expo-constants';
import { io, Socket } from 'socket.io-client';

const baseURL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ||
  'http://127.0.0.1:3000';

let socket: Socket | null = null;
const readyListeners = new Set<() => void>();

function notifySocketReady() {
  readyListeners.forEach((listener) => listener());
}

export function subscribeSocketReady(listener: () => void) {
  readyListeners.add(listener);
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
    notifySocketReady();
    return socket;
  }
  if (socket) {
    socket.auth = token ? { token } : {};
    socket.connect();
    notifySocketReady();
    return socket;
  }
  socket = io(baseURL, {
    transports: ['websocket'],
    auth: token ? { token } : undefined,
    autoConnect: true,
  });
  socket.on('connect', () => {
    socket?.emit('authenticate');
    notifySocketReady();
  });
  notifySocketReady();
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  notifySocketReady();
}
