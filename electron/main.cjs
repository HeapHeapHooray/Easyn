/**
 * @file electron/main.cjs
 * @description Electron Main Process for Easyn Studio.
 *
 * Responsibilities:
 *  - Creates the main desktop BrowserWindow with secure defaults (contextIsolation, no nodeIntegration).
 *  - Builds a clean native application menu (File Open/Save, Run/Step controls, Help & Docs).
 *  - Exposes safe IPC handlers for reading and saving `.easyn` program files on disk.
 */

const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const REPO_URL = 'https://github.com/HeapHeapHooray/Easyn';

/** @type {BrowserWindow | null} */
let mainWindow = null;

/**
 * Create the primary Easyn Studio window.
 */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    title: 'Easyn Studio — Learn Programming From the Ground Up',
    icon: path.join(__dirname, '..', 'assets', 'icon_logo.png'),
    backgroundColor: '#f3f5fc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'src', 'index.html'));

  // Open approved external links (e.g., GitHub repo) in the user's default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(REPO_URL)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  buildApplicationMenu();
}

/**
 * Send an action command to the renderer process safely.
 * @param {string} action
 * @param {unknown} [payload]
 */
function sendToRenderer(action, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('easyn:menu-action', { action, payload });
  }
}

/**
 * Build the native top application menu with keyboard shortcuts.
 */
function buildApplicationMenu() {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Scratchpad',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendToRenderer('new-file'),
        },
        {
          label: 'Open .easyn File...',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendToRenderer('open-file'),
        },
        {
          label: 'Save .easyn File...',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendToRenderer('save-file'),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Run',
      submenu: [
        {
          label: 'Run / Pause',
          accelerator: 'F5',
          click: () => sendToRenderer('toggle-run'),
        },
        {
          label: 'Step Forward',
          accelerator: 'F10',
          click: () => sendToRenderer('step-forward'),
        },
        {
          label: 'Step Backward (Time Travel)',
          accelerator: 'Shift+F10',
          click: () => sendToRenderer('step-back'),
        },
        {
          label: 'Reset Program',
          accelerator: 'CmdOrCtrl+R',
          click: () => sendToRenderer('reset'),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Language Reference',
          accelerator: 'F1',
          click: () => sendToRenderer('toggle-reference'),
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'GitHub Repository',
          click: () => shell.openExternal(REPO_URL),
        },
        { type: 'separator' },
        {
          label: 'Open Documentation Folder',
          click: () => {
            const docsDir = path.join(__dirname, '..', 'docs');
            shell.openPath(docsDir);
          },
        },
        {
          label: 'Open Examples Folder',
          click: () => {
            const examplesDir = path.join(__dirname, '..', 'examples');
            shell.openPath(examplesDir);
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

/* -------------------------------------------------------------------------- */
/* IPC Handlers: File Open / Save                                             */
/* -------------------------------------------------------------------------- */

ipcMain.handle('easyn:open-file', async () => {
  if (!mainWindow) return { canceled: true };

  const defaultPath = path.join(__dirname, '..', 'examples');
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Easyn Program',
    defaultPath: fs.existsSync(defaultPath) ? defaultPath : undefined,
    filters: [
      { name: 'Easyn Programs', extensions: ['easyn', 'txt'] },
      { name: 'All Files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const filePath = result.filePaths[0];
  const content = await fs.promises.readFile(filePath, 'utf-8');
  return {
    canceled: false,
    filePath,
    fileName: path.basename(filePath),
    content,
  };
});

ipcMain.handle('easyn:save-file', async (_event, { content, suggestedName }) => {
  if (!mainWindow) return { canceled: true };

  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Easyn Program',
    defaultPath: suggestedName || 'program.easyn',
    filters: [
      { name: 'Easyn Programs', extensions: ['easyn'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });

  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }

  await fs.promises.writeFile(result.filePath, String(content ?? ''), 'utf-8');
  return {
    canceled: false,
    filePath: result.filePath,
    fileName: path.basename(result.filePath),
  };
});

/* -------------------------------------------------------------------------- */
/* App Lifecycle                                                              */
/* -------------------------------------------------------------------------- */

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
