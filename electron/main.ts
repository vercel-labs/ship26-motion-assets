import { app, BrowserWindow, shell } from "electron";
import path from "path";
import fs from "fs";
import http from "http";
import net from "net";
import { pathToFileURL } from "url";

const DEV_URL = process.env.ELECTRON_DEV_URL;
const IS_DEV = !!DEV_URL;

// In a packaged build app.isPackaged is true; resourcesPath is set by electron.
// Our next build lives at the repo root in dev, and inside the asar in prod.
// We always run Next programmatically from the app root.
// With asar disabled in the electron-builder config, the app lives as plain
// files under `Resources/app/`. Keep an asar fallback in case that ever flips.
const APP_ROOT = IS_DEV
  ? process.cwd()
  : fs.existsSync(path.join(process.resourcesPath, "app"))
    ? path.join(process.resourcesPath, "app")
    : path.join(process.resourcesPath, "app.asar");

let nextServer: http.Server | null = null;
let nextPort = 0;
let mainWindow: BrowserWindow | null = null;

function pickPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function startNextServer(): Promise<string> {
  if (IS_DEV && DEV_URL) {
    // Use the running `next dev` server.
    return DEV_URL;
  }

  const port = await pickPort();
  nextPort = port;

  // Programmatic Next.js — production mode against the prebuilt .next dir.
  // We resolve `next` relative to APP_ROOT so the asar-unpacked copy is used.
  const nextRequire = require("module").createRequire(
    path.join(APP_ROOT, "package.json"),
  );
  const next = nextRequire("next");
  const nextApp = next({
    dev: false,
    dir: APP_ROOT,
    hostname: "127.0.0.1",
    port,
  });
  const handler = nextApp.getRequestHandler();
  await nextApp.prepare();

  await new Promise<void>((resolve, reject) => {
    nextServer = http.createServer((req, res) => handler(req, res));
    nextServer.once("error", reject);
    nextServer.listen(port, "127.0.0.1", () => resolve());
  });

  return `http://127.0.0.1:${port}`;
}

function ensureUserDataDirs(): string {
  const base = app.getPath("userData");
  for (const sub of ["uploads/img", "uploads/svg", "uploads/png-seqs", "renders"]) {
    fs.mkdirSync(path.join(base, sub), { recursive: true });
  }
  // Seed user-data.json from the bundled copy on first launch.
  const dest = path.join(base, "user-data.json");
  if (!fs.existsSync(dest)) {
    const bundled = path.join(APP_ROOT, "src/lib/user-data.json");
    try {
      if (fs.existsSync(bundled)) fs.copyFileSync(bundled, dest);
      else fs.writeFileSync(dest, JSON.stringify({ presets: [], folders: [] }, null, 2));
    } catch {
      fs.writeFileSync(dest, JSON.stringify({ presets: [], folders: [] }, null, 2));
    }
  }
  return base;
}

async function createWindow(): Promise<void> {
  const userData = ensureUserDataDirs();
  process.env.ELECTRON_USER_DATA = userData;

  // Bridge paths to the Next API routes (they run in this same process).
  // In dev, leave these unset so the routes fall back to process.cwd().
  if (!IS_DEV) {
    process.env.ELECTRON_APP_ROOT = APP_ROOT;
    process.env.ELECTRON_RESOURCES = process.resourcesPath;
    // Remotion CLI script and the bundled remotion entry are extracted at
    // build time; routes need absolute paths since process.cwd() is "/".
    process.env.ELECTRON_REMOTION_CLI = path.join(
      APP_ROOT,
      "node_modules/@remotion/cli/remotion-cli.js",
    );
    process.env.ELECTRON_REMOTION_ENTRY = path.join(
      APP_ROOT,
      "src/remotion/index.ts",
    );
  }

  const baseUrl = await startNextServer();

  mainWindow = new BrowserWindow({
    width: 1600,
    height: 1000,
    minWidth: 1200,
    minHeight: 800,
    backgroundColor: "#0a0a0a",
    title: "Ship26 Motion",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  // External links open in the system browser, not a new Electron window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  await mainWindow.loadURL(baseUrl);

  if (IS_DEV) mainWindow.webContents.openDevTools({ mode: "detach" });
}

app.whenReady().then(createWindow).catch((err) => {
  console.error("Failed to start app:", err);
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("before-quit", () => {
  if (nextServer) {
    try { nextServer.close(); } catch {}
  }
});

// Silence the "pathToFileURL is unused" lint — used by Next under the hood for
// some dynamic imports on Windows; keep the import to ensure node-built-in
// resolution paths stay primed.
void pathToFileURL;
void nextPort;
