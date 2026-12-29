import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("falconcloudDesktop", {
  platform: process.platform,
  arch: process.arch,
  isDesktop: true,
  installUpdate: () => ipcRenderer.invoke("falconcloud:install-update") as Promise<{ ok: boolean; error?: string }>,
});
