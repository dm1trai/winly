const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("winly", {
  invoke: (channel, payload) => {
    if (channel !== "shell:command" && channel !== "shell:getSnapshot") {
      return Promise.reject(new Error("Unknown channel"));
    }
    return ipcRenderer.invoke(channel, payload);
  },
  onSnapshot: (callback) => {
    const listener = (_event, snapshot) => callback(snapshot);
    ipcRenderer.on("shell:snapshot", listener);
    return () => ipcRenderer.removeListener("shell:snapshot", listener);
  },
  onActivated: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("shell:activated", listener);
    return () => ipcRenderer.removeListener("shell:activated", listener);
  },
});
