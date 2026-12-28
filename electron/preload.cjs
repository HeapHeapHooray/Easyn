/**
 * @file electron/preload.cjs
 * @description Secure Preload Bridge between Electron Main Process and the Easyn Studio UI.
 *
 * Exposes `window.easynDesktop` via `contextBridge` so the renderer process can
 * open/save `.easyn` files and respond to native menu shortcuts without ever
 * gaining unrestricted Node.js access.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('easynDesktop', {
  isDesktop: true,
  platform: process.platform,

  /**
   * Open a native file picker to load an `.easyn` file.
   * @returns {Promise<{canceled: boolean, filePath?: string, fileName?: string, content?: string}>}
   */
  openFile: () => ipcRenderer.invoke('easyn:open-file'),

  /**
   * Open a native save dialog to write an `.easyn` file.
   * @param {string} content
   * @param {string} [suggestedName]
   * @returns {Promise<{canceled: boolean, filePath?: string, fileName?: string}>}
   */
  saveFile: (content, suggestedName) =>
    ipcRenderer.invoke('easyn:save-file', { content, suggestedName }),

  /**
   * Subscribe to native menu bar commands (Run, Step, Open, Save, etc.).
   * @param {(event: {action: string, payload?: unknown}) => void} callback
   * @returns {() => void} unsubscribe function
   */
  onMenuAction: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('easyn:menu-action', listener);
    return () => ipcRenderer.removeListener('easyn:menu-action', listener);
  },
});
