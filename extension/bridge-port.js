import { BRIDGE_URL, BRIDGE_TOKEN } from './bridge-config.js';

let current = null;
let state = { connected: false, phase: 'disconnected', message: '' };
function status(phase, message) {
  state = { connected: phase === 'connected', phase, message, updatedAt: Date.now() };
  chrome.storage.session.set({ bridge_status: state }).catch(() => {});
}
export function bridgeStatus() { return { ...state, extensionId: chrome.runtime.id }; }
export function reconnectBridge() { current?.disconnect(); }
export function connectBridge() {
  const messages = new Set();
  const disconnected = new Set();
  if (!BRIDGE_TOKEN) {
    status('unconfigured', 'Not set up yet. Run setup.mjs, then reload the extension.');
    return {
      onMessage: { addListener: fn => messages.add(fn) },
      onDisconnect: { addListener: fn => disconnected.add(fn) },
      postMessage() { throw new Error('mlabesss Browser Use is not set up yet.'); },
      disconnect() { for (const fn of disconnected) fn(); }
    };
  }
  const socket = new WebSocket(BRIDGE_URL);
  let ready = false;
  let ended = false;
  let deadline = setTimeout(() => socket.close(), 8000);
  status('connecting', 'Connecting to the local service');
  const port = {
    onMessage: { addListener: fn => messages.add(fn) },
    onDisconnect: { addListener: fn => disconnected.add(fn) },
    postMessage(msg) {
      if (!ready) { if (msg.type === 'heartbeat') return; throw new Error('mlabesss Browser Use is not connected yet.'); }
      socket.send(JSON.stringify(msg));
    },
    disconnect() { socket.close(); }
  };
  current = port;
  socket.addEventListener('open', () => {
    status('authenticating', 'Checking the local service');
    socket.send(JSON.stringify({ type: 'bridge_auth', token: BRIDGE_TOKEN }));
  });
  socket.addEventListener('message', event => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.type === 'bridge_ready') {
      clearTimeout(deadline); ready = true;
      status('connected', 'Connected');
      socket.send(JSON.stringify({ type: 'heartbeat' }));
      return;
    }
    if (ready) for (const fn of messages) fn(msg);
  });
  socket.addEventListener('error', () => status('disconnected', 'Local service not reachable'));
  socket.addEventListener('close', event => {
    if (ended) return; ended = true; clearTimeout(deadline);
    if (current === port) current = null;
    status('disconnected', event.reason || 'No connection; trying again');
    for (const fn of disconnected) fn();
  });
  return port;
}
