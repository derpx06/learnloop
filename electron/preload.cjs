const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
  },
  encryptSecret: (plain) => ipcRenderer.invoke('secrets:encrypt', plain),
  decryptSecret: (b64) => ipcRenderer.invoke('secrets:decrypt', b64),
});
