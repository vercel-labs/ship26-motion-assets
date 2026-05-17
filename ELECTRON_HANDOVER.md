# Electron build — handover (2026-05-15)

Picks up where `ELECTRON_NOTES.md` leaves off. The scaffold landed this
session; this doc captures what works, what's untested, and what's still open.
Read `HANDOVER.md` §11 + `ELECTRON_NOTES.md` for the bigger picture first.

> **Update (2026-05-15, later)** — prod packaging now smoke-tests end-to-end.
> `npm run electron:pack` produces a launchable `.app` and an MP4 render from a
> real LDN preset succeeds. Fixes are summarised in §9.

---

## 1. Decisions taken

| Decision | Value | Source |
|---|---|---|
| Build approach | **B — bundled Next.js production server** | `ELECTRON_NOTES.md` §6 |
| `/api/sync-git` | Disabled in Electron (503) | §3 |
| `/api/presets` (Sync to Code) | Disabled in Electron (503) | §3 |
| Render pipeline | Kept; writes to `app.getPath('userData')/renders/` | §3 |
| Marketing-mode trigger | `window.electron` truthy via preload | §1 |

---

## 2. What was built

```
electron/
├── main.ts         BrowserWindow + programmatic Next.js server on a free port
└── preload.ts      contextBridge exposes window.electron — flips useAppMode → marketing

src/lib/server-paths.ts
    Central helper. IS_ELECTRON, userDataJsonPath(), uploadDir(),
    pngSeqsDir(), uploadedAssetUrl(), uploadedSeqUrl(), rendersDir().
    Anything that wrote to process.cwd() now goes through here.

src/app/api/user-asset/[...path]/route.ts
    Serves user-uploaded assets out of app.getPath('userData')/uploads/.
    Only active in Electron (where uploads aren't under /public).

Refactored to use server-paths:
  src/app/api/user-data/route.ts
  src/app/api/upload/route.ts
  src/app/api/upload-sequence/route.ts
  src/app/api/render/route.ts
  src/app/api/render/status/route.ts
  src/app/api/render/download/route.ts

Disabled in Electron (return 503):
  src/app/api/sync-git/route.ts
  src/app/api/presets/route.ts

UI gating:
  src/components/editor/Toolbar.tsx
    mode toggle + Dev button now wrapped in `isDevMode && (...)` —
    invisible in marketing mode.

Build config:
  package.json
    - "main": "electron-dist/main.js"
    - scripts: electron:dev, electron:build, electron:pack, electron:tsc
    - "build": electron-builder config, mac dmg target,
      asarUnpack list for next/remotion/sharp/@img/.bin/remotion
  tsconfig.electron.json  separate CommonJS tsconfig
  .gitignore              + /electron-dist + /release
  build/icon.icns         generated from /Users/luisgurico/Downloads/icon.png
                          (264² source — large sizes will be soft)
```

---

## 3. Smoke-test status

**`npm run electron:dev` — PASSES**.

Spawns `next dev` on :3630, waits for it, launches Electron with
`ELECTRON_DEV_URL=http://localhost:3630`. Window opens, app loads,
`GET /api/user-data 200`, fonts load in renderer.

The pre-existing `FontFace is not defined` SSR warnings in
`src/lib/fonts.ts` are unrelated to this work — same noise existed before.

**`npm run electron:build` — NOT TESTED**. See §5.

---

## 4. Snags worth knowing

### Electron binary failed to download during `npm install`
Node 26's fetch hit a TLS issue on `electron-v42.1.0-darwin-arm64.zip`.
Worked around by pre-seeding the cache via curl:

```bash
VER=42.1.0
URL="https://github.com/electron/electron/releases/download/v${VER}"
HASH=$(node -e "console.log(require('crypto').createHash('sha256').update('${URL}').digest('hex'))")
DIR="$HOME/Library/Caches/electron/$HASH"
mkdir -p "$DIR"
curl -fsSL -o "$DIR/electron-v${VER}-darwin-arm64.zip" "${URL}/electron-v${VER}-darwin-arm64.zip"
curl -fsSL -o "$DIR/SHASUMS256.txt" "${URL}/SHASUMS256.txt"
cd node_modules/electron && node install.js
```

If `node_modules` ever gets blown away the install will fail again the same
way. Re-run the seed.

### Sync-to-git: the §2 note was stale
`ELECTRON_NOTES.md` §2 says "the auto-debounced sync-to-git on preset save
behavior — still runs in the renderer. Disable in marketing mode." That
behavior doesn't exist in the current code. `syncNow()` is user-initiated
only (button in `PresetsPanel`, gated by `isDevMode`). The 503 on
`/api/sync-git` is defense-in-depth.

### Dev mode toggle becomes one-way
The Toolbar mode toggle is wrapped in `isDevMode && (...)`. If a dev clicks
it to preview marketing mode, the toggle vanishes. To get back to dev mode
in the browser, clear `localStorage["ship26-app-mode"]` in devtools. This is
intentional — the notes call the toggle "dev scaffolding".

---

## 5. Open items (prod build path)

The dev path works end-to-end. Prod packaging hasn't been smoke-tested and
will probably need these fixes:

1. **Remotion binary resolution.** `src/app/api/render/route.ts:55` resolves
   `process.cwd()/node_modules/.bin/remotion`. Inside an asar bundle that's
   `app.asar/node_modules/.bin/remotion`, which won't be executable. The
   build config has `asarUnpack: node_modules/.bin/remotion` so the file
   exists at `app.asar.unpacked/...` — but `process.cwd()` won't see it
   there. Change the render route to compute an explicit path that's
   asar-aware (e.g. `process.resourcesPath`/`app.asar.unpacked/...` when
   `IS_ELECTRON`), or pass the binary path from the main process via env var.

2. **Sharp + @img/sharp-* native binaries.** Listed in `asarUnpack` but the
   actual native-binding resolution in `sharp` is platform-specific. May
   need to test on a fresh machine — the dev install picks up the host
   arch's binary, electron-builder may bundle the wrong one for distribution.

3. **`@remotion/*` native deps.** Same family of issues. Listed in
   `asarUnpack`. Smoke test = run a render from inside the packaged app.

4. **App icon quality.** Source PNG is 264². Sizes ≥ 256 are upscaled
   and will look soft. Replace `/Users/luisgurico/Downloads/icon.png`
   with a 1024² source and re-run the icon-generation snippet (see git
   history of this session, or just `sips -z N N source --out
   build/icon.iconset/icon_NxN.png` per size + `iconutil -c icns`).

5. **macOS code signing.** Not configured. First-launch users will hit
   Gatekeeper. Right-click → Open works for internal team. Apple Developer
   ID ($99/yr) needed for clean distribution.

6. **Auto-update.** Not configured. Each release = redistribute the `.dmg`.

---

## 6. Workflows for the next session

### Run in dev
```bash
npm run electron:dev
```

### Build the .dmg (untested!)
```bash
npm run electron:build
# Output: release/Ship26 Motion-0.1.0-arm64.dmg
```

### Test the .dmg without packaging into a disk image
```bash
npm run electron:pack
# Output: release/mac-arm64/Ship26 Motion.app
open "release/mac-arm64/Ship26 Motion.app"
```

### Verify userData is being used
After launching the packaged app, the editor's user-data should live at:
```
~/Library/Application Support/Ship26 Motion/user-data.json
~/Library/Application Support/Ship26 Motion/uploads/
~/Library/Application Support/Ship26 Motion/renders/
```

Quick check:
```bash
ls "$HOME/Library/Application Support/Ship26 Motion/"
```

---

## 7. Files touched this session

```
new:   electron/main.ts
new:   electron/preload.ts
new:   tsconfig.electron.json
new:   src/lib/server-paths.ts
new:   src/app/api/user-asset/[...path]/route.ts
new:   build/icon.icns
new:   ELECTRON_HANDOVER.md          (this file)

modified: package.json               (main field, scripts, electron-builder config, deps)
modified: .gitignore                 (+ /electron-dist, /release)
modified: src/app/api/user-data/route.ts
modified: src/app/api/upload/route.ts
modified: src/app/api/upload-sequence/route.ts
modified: src/app/api/render/route.ts
modified: src/app/api/render/status/route.ts
modified: src/app/api/render/download/route.ts
modified: src/app/api/sync-git/route.ts
modified: src/app/api/presets/route.ts
modified: src/components/editor/Toolbar.tsx
```

New devDependencies: `electron`, `electron-builder`, `concurrently`,
`wait-on`, `cross-env`, `get-port`.

---

## 8. First thing to do next session

`npm run electron:pack`, open the resulting `.app`, and try to render an
MP4. That single end-to-end test will surface most of §5 at once. Fix from
there.

---

## 9. Prod-build fixes that landed (2026-05-15, later)

Smoke test now passes end-to-end. A real LDN preset render produces a valid
MP4 at `~/Library/Application Support/ship26-motion-assets/renders/`. The
fixes, in the order they were applied:

1. **`get-port` not bundled.** It was a devDependency, so electron-builder
   excluded it. Replaced with a tiny inline `pickPort()` in `electron/main.ts`
   using `net.createServer().listen(0)`. No new prod dep needed.

2. **`process.cwd()` is `/` in a packaged Mac app.** All paths in
   `src/app/api/render/route.ts` that used `process.cwd()` (remotion bin,
   entry file, spawn cwd) silently broke. `electron/main.ts` now bridges
   absolute paths via env vars (`ELECTRON_APP_ROOT`, `ELECTRON_REMOTION_CLI`,
   `ELECTRON_REMOTION_ENTRY`) which the render route picks up.

3. **asar disabled.** `@remotion/cli` was unpacked, but its transitive deps
   (`dotenv`, etc.) live inside `app.asar`. Node's module resolution doesn't
   cross that boundary cleanly. Rather than chase every transitive dep, set
   `build.asar = false`. Trade-off: bigger install, slower first launch; gain:
   one less class of resolution bugs for a complex Next+Remotion stack.

4. **Source files missing from the bundle.** `build.files` only listed
   `src/remotion/**` and `src/lib/**/*.json`. With Remotion's webpack
   bundling `src/remotion/index.ts` at render time, it needs the whole `src/`
   tree plus `tsconfig.json` and `remotion.config.ts`. `files` now includes
   `src/**/*`, `tsconfig.json`, and `remotion.config.ts`. Dropped the
   redundant `extraResources` block.

5. **`remotion.config.ts` alias used `__dirname`-style resolution that broke
   in prod.** Reverted to `path.resolve(process.cwd(), "src")`. This works
   because the render route now spawns from `ELECTRON_APP_ROOT` (the bundled
   app dir, which is a real directory now that asar is off), so
   `process.cwd()` inside the CLI subprocess resolves to where the config
   and src tree live.

6. **Hardened runtime blocked FFmpeg's dylib loads.** The Remotion ffmpeg
   binary links `libavdevice.dylib` and friends as plain names (no
   `@rpath/`, no `LC_RPATH`). electron-builder's default ad-hoc signing
   applies hardened runtime, which blocks relative-path dyld loads and kills
   render at the FFmpeg encode step (`dyld[…] Library not loaded:
   libavdevice.dylib`). Set `build.mac.hardenedRuntime = false` and
   `gatekeeperAssess = false`. Safe because we're not notarizing yet — when
   notarization gets configured this will need to be revisited (Remotion's
   docs likely have a recommended entitlements set; otherwise re-sign the
   bundled ffmpeg/ffprobe with `@executable_path` rpath).

7. **Render route stderr was truncated to 500 chars.** Bumped to 4000 so
   that future debugging surfaces enough of the Remotion error to act on.

### Smoke test that now passes

```bash
npm run electron:pack
open "release/mac-arm64/Ship26 Motion.app"
# Find the random port the bundled Next server picked:
PID=$(pgrep -f "Ship26 Motion.app/Contents/MacOS/Ship26 Motion" | head -1)
PORT=$(lsof -nP -p $PID | awk '/LISTEN/ {split($9,a,":"); print a[2]; exit}')
# Trigger a render with a real preset's inputProps (flatten styleConfig,
# devConfig, generalConfig into the top-level props per src/app/page.tsx).
```

The first render of LDN-11-Group-CTOs at scale 0.5 produced an 828 KB MP4
in ~12 s.

### Caveats / still open

- **Renders dir.** Output goes to `~/Library/Application Support/ship26-
  motion-assets/renders/` (note the productName turned into a slugified
  appId-derived dir, not "Ship26 Motion" as the original handover §6
  predicted). Doc fixed.
- **`/api/render/status` query param.** It's `?id=` not `?renderId=` — the
  POST returns `{renderId}` but the status route reads `?id=`. Either rename
  for consistency or leave as-is; the UI already calls it correctly.
- **First-launch download.** With asar off, the `.app` is now ~600 MB
  (Next + Remotion + node_modules unpacked). Acceptable for internal team
  distribution, but worth noting if a `.dmg` upload size matters.
- **DMG build (`npm run electron:build`) still untested.** The `:pack` path
  exercises everything except the disk-image creation step, which is mostly
  cosmetic — but worth one run before sending to anyone.
- **§5 items 4 (icon quality), 5 (code signing), 6 (auto-update) remain
  unchanged.**
