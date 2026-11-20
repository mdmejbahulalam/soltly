const { contextBridge, ipcRenderer } = require('electron');

// The settings window can only do these few things.
contextBridge.exposeInMainWorld('slotly', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  pickFolder: () => ipcRenderer.invoke('settings:pick-folder'),
  getMcp: () => ipcRenderer.invoke('settings:mcp'),
  resetMcp: () => ipcRenderer.invoke('settings:mcp-reset'),
  copy: (text) => ipcRenderer.invoke('settings:copy', text),
  save: (input) => ipcRenderer.invoke('settings:save', input),
});
