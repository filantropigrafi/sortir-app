
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs-extra');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 900,
    title: 'PhotoSort Studio Pro',
    icon: path.join(__dirname, '../public/icon.ico'), // Use .ico for Windows
    autoHideMenuBar: true,
    titleBarStyle: 'hidden', // Clean, frameless look
    titleBarOverlay: {
      color: '#FAF9F6', // Match app background
      symbolColor: '#1c1917', // Match text color (stone-900)
      height: 30
    },
    trafficLightPosition: { x: 20, y: 20 }, // macOS traffic lights position
    backgroundColor: '#FAF9F6',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false
    },
  });

  // Tampilkan window hanya ketika konten sudah siap
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const url = devUrl.includes('#') ? devUrl : `${devUrl}#admin`;
    mainWindow.loadURL(url);
  } else {
    mainWindow.loadURL(`file://${path.join(__dirname, '../dist/index.html')}#admin`);
  }
}

ipcMain.handle('dialog:openDirectory', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openDirectory'],
  });
  if (canceled) return null;
  return filePaths[0];
});

ipcMain.handle('files:read', async (event, folderPath) => {
  try {
    const files = await fs.readdir(folderPath);
    // Filter hanya file gambar & raw umum
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.arw', '.cr2', '.nef', '.dng', '.orf'];
    const filteredFiles = files.filter(file => 
      imageExtensions.includes(path.extname(file).toLowerCase())
    );

    return filteredFiles.map(file => ({
      name: file,
      path: path.join(folderPath, file),
      // Di Electron, kita bisa gunakan path langsung jika webSecurity off, 
      // atau gunakan protocol custom. Untuk production, kita gunakan file://
      url: `file://${path.join(folderPath, file)}`
    }));
  } catch (err) {
    console.error('Gagal membaca folder:', err);
    return [];
  }
});

ipcMain.handle('files:move', async (event, { sourceDir, filenames }) => {
  try {
    const targetDir = path.join(sourceDir, 'FILE_SORTED');
    await fs.ensureDir(targetDir);

    const allFilesInsideSource = await fs.readdir(sourceDir);
    const totalSelected = filenames.length;
    let totalFilesMoved = 0;

    for (let i = 0; i < totalSelected; i++) {
      const selectedFilename = filenames[i];
      const baseName = path.parse(selectedFilename).name.toLowerCase();

      const matchingFiles = allFilesInsideSource.filter(f => 
        path.parse(f).name.toLowerCase() === baseName
      );

      for (const targetFile of matchingFiles) {
        const srcPath = path.join(sourceDir, targetFile);
        const destPath = path.join(targetDir, targetFile);
        
        if (srcPath !== destPath) {
          await fs.move(srcPath, destPath, { overwrite: true });
          totalFilesMoved++;
        }
      }

      const progress = Math.round(((i + 1) / totalSelected) * 100);
      mainWindow.webContents.send('sort:progress', { 
        percent: progress, 
        currentFile: `Moving: ${baseName}.*`,
        movedCount: totalFilesMoved 
      });
    }

    return { success: true, count: totalFilesMoved, path: targetDir };
  } catch (err) {
    console.error('Proses Sortir Gagal:', err);
    return { success: false, error: err.message };
  }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
