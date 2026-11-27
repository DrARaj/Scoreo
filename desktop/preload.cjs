'use strict';
// The start screen's only door to the app: a fixed list of actions (main.cjs, ipcMain.handle).
const { contextBridge, ipcRenderer } = require('electron');
const CALLS = ['state', 'save-settings', 'check-update', 'install-update', 'start-online', 'start-offline',
  'switch-to-laptop', 'stop-event', 'show-windows', 'phone-link', 'health', 'check-step', 'open-archive-folder', 'open-link', 'send-now'];
const EVENTS = ['status', 'log', 'ask-password', 'notice', 'update'];
contextBridge.exposeInMainWorld('pp', {
  call: (name, ...args) => (CALLS.includes(name) ? ipcRenderer.invoke(name, ...args) : Promise.reject(new Error('unknown call'))),
  on: (name, fn) => { if (EVENTS.includes(name)) ipcRenderer.on(name, (_e, v) => fn(v)); },
});
