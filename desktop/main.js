const path = require("path");
const { fork } = require("child_process");
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { artifactDir, rootDir } = require("../shared/kingdom/persistence");

const services = [];
const apiPort = process.env.KINGDOM_API_PORT || "4177";

function startLocalServices() {
  if (process.env.KINGDOM_BOOT_LOCAL_SERVICES === "false") {
    return;
  }

  const sharedEnv = {
    ...process.env,
    KINGDOM_API_PORT: apiPort,
  };

  services.push(
    fork(path.join(rootDir, "cloud", "api", "server.js"), {
      cwd: rootDir,
      env: sharedEnv,
      stdio: "ignore",
    })
  );

  services.push(
    fork(path.join(rootDir, "cloud", "workers", "kingdom-worker.js"), {
      cwd: rootDir,
      env: sharedEnv,
      stdio: "ignore",
    })
  );
}

function stopLocalServices() {
  while (services.length > 0) {
    const child = services.pop();
    if (child && !child.killed) {
      child.kill();
    }
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1280,
    minHeight: 840,
    backgroundColor: "#09090f",
    title: "Kingdom",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  window.loadFile(path.join(__dirname, "index.html"));
}

ipcMain.handle("kingdom:open-artifacts", async () => shell.openPath(artifactDir));

app.whenReady().then(() => {
  startLocalServices();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("before-quit", () => {
  stopLocalServices();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
