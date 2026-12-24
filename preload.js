'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Only these channels may be used by the renderer.
const SEND_CHANNELS = new Set([
  'mode-changed',
  'pet-drag-move',
  'state-snapshot',
  'window-minimize',
  'window-close',
]);
const COMMAND_CHANNEL = 'desktop-command';

contextBridge.exposeInMainWorld('zanzhongDesktop', {
  send(channel, payload) {
    if (SEND_CHANNELS.has(channel)) {
      ipcRenderer.send(channel, payload);
    }
  },
  onCommand(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, command) => callback(command);
    ipcRenderer.on(COMMAND_CHANNEL, listener);
    return () => ipcRenderer.removeListener(COMMAND_CHANNEL, listener);
  },
});
