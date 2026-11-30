const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  protocol,
  net,
  shell,
} = require("electron");
const { createPreviewAccess } = require("./previewAccess.cjs");
const previewAccess = createPreviewAccess();
protocol.registerSchemesAsPrivileged([
  {
    scheme: "sortir-local",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
function ownWindow(event) {
  if (!mainWindow || event.sender.id !== mainWindow.webContents.id)
    throw new Error("Jendela tidak diizinkan.");
}
const path = require("path");
const fs = require("fs-extra");

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 900,
    title: "Sortir Studio",
    icon: path.join(__dirname, "../public/icon.ico"), // Use .ico for Windows
    autoHideMenuBar: true,
    titleBarStyle: "hidden", // Clean, frameless look
    titleBarOverlay: {
      color: "#f8f5f1", // Match app background
      symbolColor: "#1c1917", // Match text color (stone-900)
      height: 30,
    },
    trafficLightPosition: { x: 20, y: 20 }, // macOS traffic lights position
    backgroundColor: "#f8f5f1",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const current = mainWindow.webContents.getURL().split("#")[0];
    if (url.split("#")[0] !== current) event.preventDefault();
  });

  // Tampilkan window hanya ketika konten sudah siap
  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // Fallback: Tampilkan window setelah 3 detik jika ready-to-show tidak ter-trigger
  setTimeout(() => {
    if (!mainWindow.isVisible()) {
      console.log("Fallback: Force showing window");
      mainWindow.show();
      mainWindow.center();
    }
  }, 3000);

  // Error handling untuk failed load
  mainWindow.webContents.on(
    "did-fail-load",
    (event, errorCode, errorDescription) => {
      console.error("Failed to load:", errorCode, errorDescription);
      // Tetap tampilkan window meskipun load gagal
      mainWindow.show();
    },
  );

  // Open DevTools automatically for debugging
  // mainWindow.webContents.openDevTools();

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const url = devUrl.includes("#") ? devUrl : `${devUrl}#admin`;
    console.log("Loading dev URL:", url);
    mainWindow.loadURL(url);
  } else {
    const indexPath = path.join(__dirname, "../dist/index.html");
    const url = `file://${indexPath}#admin`;
    console.log("Loading production URL:", url);
    console.log("Index file exists:", fs.existsSync(indexPath));
    mainWindow.loadFile(indexPath, { hash: "admin" });
  }
}

ipcMain.handle("dialog:openDirectory", async (event) => {
  ownWindow(event);
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ["openDirectory"],
  });
  if (canceled) return null;
  const folder = await previewAccess.approve(filePaths[0]);
  return folder;
});

const { movePhotos } = require("./localFiles.cjs");
let sorting = false;
ipcMain.handle("files:read", async (event, folderPath) => {
  ownWindow(event);
  return previewAccess.read(folderPath);
});
ipcMain.handle("files:move", async (event, { sourceDir, filenames }) => {
  ownWindow(event);
  sourceDir = await previewAccess.approvedFolder(sourceDir);
  if (sorting)
    return {
      success: false,
      count: 0,
      error: "Proses sortir lain masih berjalan.",
    };
  sorting = true;
  try {
    return await movePhotos(sourceDir, filenames, (progress) => {
      if (!event.sender.isDestroyed())
        event.sender.send("sort:progress", progress);
    });
  } finally {
    sorting = false;
  }
});

app.whenReady().then(() => {
  previewAccess.install(protocol, net);
  createWindow();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
