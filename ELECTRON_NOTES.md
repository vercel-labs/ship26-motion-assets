# Electron build notes

Pre-build context for packaging this tool as a Mac/Win desktop app for the
marketing team. Read alongside `HANDOVER.md` (especially section 11) and
`AGENTS.md` (Next 16 caveats).

The codebase already has the "app mode" plumbing required for an Electron
build to lock the dev affordances. The actual Electron scaffold has **not**
been started yet — start the next conversation by picking a build approach
(see "Build approach to decide" below).

---

## 1. App mode — already in place

`src/lib/app-mode.ts` exports a `useAppMode()` hook + `setAppMode()` mutator.
Returns `"dev" | "marketing"`. Detection precedence:

1. `process.env.NEXT_PUBLIC_APP_MODE === "marketing"` (build-time)
2. `window.electron` truthy (runtime, set by Electron preload)
3. `localStorage["ship26-app-mode"]` (set by the in-app toggle, dev only)
4. defaults to `"dev"`

**For the Electron build:** the preload script should set `window.electron = true`
(any truthy value works). That alone is enough to force marketing mode —
no env var or build flag needed.

**Remove or hide** the toolbar mode toggle (`src/components/editor/Toolbar.tsx`)
before shipping — it's dev scaffolding, marketing users shouldn't see it.

---

## 2. What's gated by marketing mode today

Currently hidden when `appMode === "marketing"` (search for `isDevMode &&`):

- **Sync to GitHub** button (PresetsPanel)
- **Sync to Code** button (PresetsPanel)
- **mode toggle** in Toolbar (only because the toggle itself is dev-only)

Not yet gated, but should be considered:

- The auto-debounced **sync-to-git on preset save** behavior — still runs in
  the renderer. Disable in marketing mode (or remove the `/api/sync-git`
  emitter entirely for the Electron build).
- The **Dev panel** (`/components/editor/DevPanel.tsx`) — not strictly
  required for marketing but exposes plenty of internal knobs.

---

## 3. API routes that need refactor

All write paths assume `process.cwd()` is a writable repo dir. In an Electron
ASAR bundle that's not true. Plan per route:

| Route | What it writes | Action |
|---|---|---|
| `GET/PUT /api/user-data` | `src/lib/user-data.json` | Redirect to `app.getPath('userData')/user-data.json` |
| `POST /api/upload` | `public/img/`, `public/svg/` | Write to `app.getPath('userData')/uploads/` and serve via custom protocol or file:// |
| `POST /api/upload-sequence` | `public/png-seqs/<name>/` | Same as above |
| `POST /api/render` | spawns Remotion CLI, writes to `/tmp` | Bundle ffmpeg/Remotion deps; write to `app.getPath('userData')/renders/` |
| `POST /api/render/status` | reads progress file | Same userData base |
| `GET /api/render/download` | serves rendered file | Same userData base |
| `POST /api/sync-git` | git commit + push | **Disable entirely** in Electron build |
| `POST /api/presets` (Sync to Code) | writes to `src/lib/presets/*.json` | **Disable entirely** in Electron build |

Built-in assets in `public/` (SVGs, agent PNG sequences, 6 ship-26 reveal
sequences, fonts) stay **read-only inside the bundle**. Asset registry
(`src/lib/assets.ts`) references `/svg/...`, `/png-seqs/...`, `/img/...` —
those resolve to bundle-relative paths and work as-is.

---

## 4. Built-ins vs. user data

After this session there are **3 built-in presets** in code:

```
built-in-ship-26-social      → src/lib/presets/ship-26-social.json
built-in-speaker-template    → src/lib/presets/speaker-template.json
built-in-paid-ad-template    → src/lib/presets/paid-ad-template.json
```

All three auto-file into the **Templates** folder via name lookup at load
time (see `TEMPLATE_BUILT_IN_IDS` and the `loadPresets` reconcile pass).

User-created presets and folder structure live in `user-data.json`. For
Electron, **this file is the only mutable preset data** — everything else is
in code or static assets.

---

## 5. Things that won't translate to Electron

- **Auto-sync-to-git** debounced commits — `git` binary not bundled.
- **`scripts/measure-faces.py`** + the Node generator scripts — these are
  dev-time tools (require Python + OpenCV + pillow-heif). Won't bundle, and
  marketing users have no use for them. Just don't ship them.
- **Remotion Studio** (`npm run remotion`) — dev tool only.
- **Hot reload, devIndicators** — irrelevant for production build.

---

## 6. Build approach — decide first

Three reasonable paths. Pick one before scaffolding:

**A. Static export + IPC bridge.**
- `next build` + `output: 'export'` in `next.config.ts`. Serve static files
  via Electron protocol handler.
- Replace every `/api/*` fetch with `window.electron.ipc.invoke(...)`.
- Pros: smallest bundle, no Node server.
- Cons: 8 API routes to convert + a fetch-adapter shim for the client code
  that currently uses `fetch("/api/...")`.

**B. Bundled Next.js production server.**
- Ship the Next prod server inside Electron, spawn from main process,
  renderer talks to `http://localhost:<random>`.
- Pros: zero changes to API handlers. All fetches keep working.
- Cons: bigger bundle, port management, lifecycle complexity.

**C. Custom protocol handler.**
- Use Electron's `protocol.handle('app://...')` with a fake fetch surface
  that proxies to handler functions written in Node.
- In between A and B in complexity.

My read: **B is least disruptive for this codebase** given how many fetches
exist (`fetch("/api/render")`, status polling, downloads, presets, etc.).
A is cleaner architecturally but is more upfront refactor. Discuss with the
user before committing.

---

## 7. Recent changes worth knowing

(May 2026 session, summarised — full details in git log from `80525b4`
onward)

- New `Ship 26 Reveal HOLD` (46f) + renamed `OUT` (57f). 40 presets
  re-pointed to HOLD with frameCount auto-clamped to fit.
- All Ship 26 reveal sequences normalised to **fps:30** (were 60).
- Templates folder is dynamic — any preset filed there becomes a "New Preset"
  template option.
- Brush size now means **diameter** (1×1 … 7×7) via slider. 40 presets
  migrated.
- Folders **start collapsed**. Click toggles, double-click renames. Delete
  prompts and removes contained presets.
- `Default` built-in **fully removed** (registry + JSON + load fallback).
  Initial load falls back to first available preset.
- `Sync to Code` (dev only) routes to the right JSON file via
  `BUILT_IN_FILE_PATHS` map — works for all built-ins, not just Default.

---

## 8. Snapshots / safety nets in repo today

- `exports/all-presets-snapshot-<stamp>.json` — bundle JSONs (importable via
  the UI Import button). Folder is `.gitignore`d.
- `src/lib/user-data.json.snapshot-<stamp>` — raw mirrors. Also gitignored.
- `.gitignore` now catches all `*.bak.*` and `*.snapshot-*` patterns under
  `src/lib/`.

---

## 9. Out-of-scope for the build itself

- **macOS code signing** — Apple Developer ID ($99/yr) needed for non-tinkerer
  distribution; otherwise the team does the right-click-Open-once dance.
- **Auto-update** — not configured. Each release = redistribute the `.dmg` /
  `.exe`.
- **Windows code signing** — same situation if you go cross-platform.

---

Start the next conversation by picking the build approach (section 6) and
deciding which API routes to keep vs. disable (section 3). Everything else
flows from those two choices.
