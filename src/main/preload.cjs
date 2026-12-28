// The only bridge between the program's windows and its main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lt', {
  call: (name, ...args) => ipcRenderer.invoke(`lt:${name}`, ...args),
  on: (name, fn) => {
    const handler = (_event, ...args) => fn(...args);
    ipcRenderer.on(`lt:${name}`, handler);
    return () => ipcRenderer.off(`lt:${name}`, handler);
  },
});

// A direct line to the background worker, for pictures and sound.
ipcRenderer.on('lt-port', (event) => window.postMessage('lt-port', '*', event.ports));
