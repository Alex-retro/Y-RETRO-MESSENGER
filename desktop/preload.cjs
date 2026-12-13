const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yretroDesktop', {
  isDesktop: true,
  platform: process.platform,
  buzzWindow: () => ipcRenderer.send('yretro:buzz'),
  flashWindow: (title, body) => ipcRenderer.send('yretro:flash', { title, body }),
  updatePresence: (statusLabel) => ipcRenderer.send('yretro:presence', statusLabel),
  onAppExit: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('yretro:app-exit', handler);
    return () => ipcRenderer.removeListener('yretro:app-exit', handler);
  },
  uninstallApp: () => ipcRenderer.invoke('yretro:uninstall'),
  getOsInfo: () => ipcRenderer.invoke('yretro:os-info'),
});
