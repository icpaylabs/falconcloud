import { app, BrowserWindow, ipcMain, shell } from "electron";
import { autoUpdater } from "electron-updater";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const WEB_PORT = Number(process.env.FALCONCLOUD_WEB_PORT || 3000);
const RUNNER_PORT = Number(process.env.FALCONCLOUD_RUNNER_PORT || 4001);
const WEB_URL = process.env.FALCONCLOUD_DEV_URL || `http://127.0.0.1:${WEB_PORT}`;

const children: ChildProcess[] = [];

function waitForServer(url: string, timeoutMs = 25_000): Promise<boolean> {
  const started = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve(true);
      });
      req.on("error", () => {
        if (Date.now() - started >= timeoutMs) {
          resolve(false);
          return;
        }
        setTimeout(check, 350);
      });
      req.setTimeout(1000, () => req.destroy());
    };
    check();
  });
}

function startPackagedServices(): void {
  if (!app.isPackaged || process.env.FALCONCLOUD_DEV_URL) return;

  const appRoot = path.join(process.resourcesPath, "app");
  const userDataDir = app.getPath("userData");
  fs.mkdirSync(userDataDir, { recursive: true });

  const sharedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    FALCONCLOUD_DB_PATH: path.join(userDataDir, "falconcloud.db"),
    FALCONCLOUD_RUNNER_URL: `http://127.0.0.1:${RUNNER_PORT}`,
    PORT: String(WEB_PORT),
    RUNNER_PORT: String(RUNNER_PORT),
  };

  const runnerEntry = path.join(appRoot, "apps", "runner", "dist", "index.js");
  if (fs.existsSync(runnerEntry)) {
    const runnerProc = spawn(process.execPath, [runnerEntry], {
      cwd: path.join(appRoot, "apps", "runner"),
      env: { ...sharedEnv, ELECTRON_RUN_AS_NODE: "1" },
      stdio: "ignore",
    });
    children.push(runnerProc);
  }

  const nextBin = path.join(appRoot, "apps", "web", "node_modules", "next", "dist", "bin", "next");
  if (fs.existsSync(nextBin)) {
    const webProc = spawn(process.execPath, [nextBin, "start", "-p", String(WEB_PORT)], {
      cwd: path.join(appRoot, "apps", "web"),
      env: { ...sharedEnv, ELECTRON_RUN_AS_NODE: "1" },
      stdio: "ignore",
    });
    children.push(webProc);
  }
}

async function createWindow(): Promise<void> {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 380,
    minHeight: 640,
    title: "FalconCloud",
    backgroundColor: "#09090b",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  startPackagedServices();
  const ready = await waitForServer(WEB_URL, 20_000);
  if (ready) {
    await win.loadURL(WEB_URL);
    return;
  }

  const fallbackHtml = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>FalconCloud</title>
      <style>
        body { margin:0; font-family: -apple-system, BlinkMacSystemFont, sans-serif; background:#09090b; color:#fafafa; display:grid; place-items:center; height:100vh; }
        .card { max-width:460px; padding:28px; border:1px solid #27272a; border-radius:16px; background:#111113; text-align:center; }
        code { background:#18181b; padding:3px 7px; border-radius:6px; font-size:13px; }
        p { color:#a1a1aa; font-size:14px; line-height:1.6; }
      </style>
    </head>
    <body>
      <div class="card">
        <h2>FalconCloud Desktop</h2>
        <p>Start the local FalconCloud server with <code>npm run dev</code> (or <code>npm run start</code>) and reload this window, or connect to <code>${WEB_URL}</code>.</p>
      </div>
    </body>
  </html>`;
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fallbackHtml)}`);
}

ipcMain.handle("falconcloud:install-update", async () => {
  if (!app.isPackaged) {
    return {
      ok: false,
      error: "Running in development mode; use git pull or packaged desktop app to auto-update.",
    };
  }
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    const result = await autoUpdater.checkForUpdates();
    if (!result || !result.downloadPromise) {
      return { ok: false, error: "No newer desktop release metadata found on CDN yet." };
    }
    await result.downloadPromise;
    setImmediate(() => autoUpdater.quitAndInstall());
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
});

app.whenReady().then(() => {
  void createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on("before-quit", () => {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
