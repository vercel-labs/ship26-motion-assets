import { contextBridge } from "electron";

// app-mode.ts checks `window.electron` truthy → forces "marketing" mode.
contextBridge.exposeInMainWorld("electron", {
  isElectron: true,
  platform: process.platform,
});
