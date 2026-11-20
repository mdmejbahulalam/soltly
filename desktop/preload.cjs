const { contextBridge, ipcRenderer } = require('electron');

// The settings window can only do these three things.
contextBridge.exposeInMainWorld('slotly', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  pickFolder: () => ipcRenderer.invoke('settings:pick-folder'),
  save: (input) => ipcRenderer.invoke('settings:save', input),
});
