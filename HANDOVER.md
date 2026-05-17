# Handover — Ship26 Motion Assets

Quick-start orientation for anyone picking up this project cold. Treat as a reading order, top to bottom — by the end you should know what this app is, how it's structured, what's weird about it, and how to do the common workflows.

---

## 1. What this is

A **Next.js 16 + Remotion 4 web app** that doubles as:

1. **A custom motion-graphics editor** (visual UI, runs in the browser at `localhost:3630`).
2. **A renderer** (Remotion composition that turns preset JSON into MP4/WebM/GIF/ProRes).

It produces square / portrait / landscape social-promo videos for **Vercel Ship 26** (London + NYC events). Each video is built from a stack of "screens" (title cards) over an animated ASCII-grid background. Speakers, titles, and assets are configured per preset.

This is a **local-only authoring tool** today — meant to run on the maker's machine, not deployed publicly. See section 11 for distribution options.

---

## 2. Quick start

```bash
npm install
npm run dev            # editor at http://localhost:3630
npm run remotion       # optional Remotion studio for raw composition work
```

Node 20+ recommended (Node 24 verified). The `npm run dev` command uses Turbopack.

**Important caveat (also in `AGENTS.md`)**: this is a non-standard Next.js 16 build with breaking changes from training-data conventions. If something Next-related behaves unexpectedly, read `node_modules/next/dist/docs/` before assuming familiarity.

---

## 3. Architecture at a glance

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser editor (Next.js client)                                │
│                                                                 │
│  ┌────────────┬──────────────┬─────────────────┬─────────────┐  │
│  │ Presets    │ Sidebar      │ Editor/Preview  │ DevPanel    │  │
│  │ Panel      │ tabs:        │ (Remotion       │ (optional)  │  │
│  │ (always    │ Content /    │  Thumbnail +    │             │  │
│  │  visible)  │ Assets/Grid  │  Player)        │             │  │
│  └────────────┴──────────────┴─────────────────┴─────────────┘  │
│                                                                 │
│  All state lives in src/app/page.tsx — single source of truth.  │
│  Wired to API routes for persistence and rendering.             │
└─────────────────────────────────────────────────────────────────┘
                            │  fetches/posts
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  Next.js API routes (src/app/api/)                              │
│  • /api/user-data    reads/writes src/lib/user-data.json        │
│  • /api/upload       saves files to public/img or public/svg    │
│  • /api/render       spawns Remotion CLI, writes MP4 to /tmp    │
│  • /api/sync-git     auto-commits user-data.json back to repo   │
│  • /api/presets      legacy single-preset endpoint              │
└─────────────────────────────────────────────────────────────────┘
                            │  reads
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  Remotion composition (src/remotion/)                           │
│  • Root.tsx       registers one Composition per format          │
│  • SocialPromo    the main composition — stacks screens, renders│
│    elements (text/img/SVG/PNG-seq/scripts/modules), and overlays│
│    the GridBackground with exclusion masks per screen           │
└─────────────────────────────────────────────────────────────────┘
                            │  drives
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  Two custom engines (src/lib/)                                  │
│  • grid-engine    canvas-rendered animated grid of squares      │
│    + ASCII char symbols. Seeded RNG, loop-aware, supports a     │
│    per-frame exclusion mask + logo placement slot.              │
│  • pixel-reveal   quadtree pixel-block reveal effect for        │
│    images/SVGs, simplex noise + per-block sensitivity.          │
└─────────────────────────────────────────────────────────────────┘
```

**The single canonical state file is `src/lib/user-data.json`** — everything the editor reads or writes lives there: presets, folders, all configuration. Auto-saved through `/api/user-data` (PUT) and also auto-committed to git on a debounce via `/api/sync-git` (see recent commits like `5a693a6 Preset edits (2026-05-14 16:48)`).

---

## 4. Key concepts you must know

### Preset
A stored snapshot of editor state — captures `screens`, `styleConfig`, `devConfig`, `generalConfig`, and `format`. Stored as objects in `user-data.json` under `presets[]`. Each has a UUID and an optional `folderId`.

### Folder
Organizes presets in the Presets panel. Stored under `folders[]`. Current folders:

| Folder | Purpose |
|---|---|
| **London Speakers** | LDN-01..10 + LDN-11-Group-CTOs speaker promos for Ship 26 London. Also contains `Speaker-Template-v1` (the canonical template — clone, don't edit). |
| **Speakers NYC** | NYC-01..06 speaker promos for Ship 26 NYC. |
| Social Post | Older non-speaker social posts. |
| Paid Ads | Paid-media variants. |
| SPEAKERS | Earlier hand-built speaker presets (pre-automation). |

### Screen
One title-card segment of the video, with `textBoxes`, `images`, `pngSequences`, `svgs`, `modules`, `scripts`, a `durationInFrames`, and optionally an `exclusionMask` (which grid cells should be hidden under this screen's content).

A speaker preset typically has three screens: `Info` → `Talk A` → `Outro`.

### Exclusion mask (per screen)
A 2D `number[][]` of 1/0 cells at grid resolution, painted manually in the editor via the MaskPainter. Tells the grid background which cells to hide on this screen so the grid doesn't render under text/photos.

### Mask transition (between screens)
When screen A transitions to screen B, the grid mask interpolates from A's mask to B's mask. We added a **Union Hold** step (`maskUnionHoldFrames` on `GridBackgroundConfig`) which inserts an intermediate `A ∪ B` snapshot held for N frames:

```
phase 1: A     → A ∪ B   (D-frame stagger)
phase 2: A ∪ B           (hold for N frames)
phase 3: A ∪ B → B       (D-frame stagger)
```

This hides incoming-screen cells before the new content animates in. Default `N = 1`. Implemented in `src/remotion/compositions/SocialPromo.tsx` around the middle-screen transition snapshot logic.

### Fade-oval mask (per image)
Each speaker image has an elliptical alpha mask with `fadeOvalSize`/`fadeOvalSizeY`/`fadeOvalOffsetY`/`fadeSize` — soft vignette around the face. The blue dashed guide ring is **editor-only** (gated by the `editorMode` prop on `SocialPromo`); it never shows in the Remotion Player preview or in MP4 renders.

---

## 5. Where things live

```
src/
├── app/
│   ├── page.tsx                Main editor — state hub, wires everything
│   ├── globals.css
│   ├── layout.tsx
│   └── api/
│       ├── user-data/          GET/PUT user-data.json
│       ├── upload/             Save uploaded file to public/{img,svg}
│       ├── upload-sequence/    Multi-file upload to public/png-seqs/
│       ├── render/             Spawn Remotion CLI, render MP4
│       ├── render/status/      Poll render progress
│       ├── render/download/    Serve rendered MP4
│       ├── presets/            Legacy single-preset endpoint
│       └── sync-git/           Auto-commit user-data.json to repo
│
├── components/editor/
│   ├── PresetsPanel.tsx        Permanent left column — preset cards, folders, save/sync
│   ├── Sidebar.tsx             Content / Assets / Grid tabs (per-active-preset settings)
│   ├── ScreenFields.tsx        Per-screen content editor (used inside Sidebar.Content)
│   ├── AssetsPanel.tsx         Built-in + uploaded + preset-discovered images, SVGs, PNG seqs, modules
│   ├── EditorViewport.tsx      The static editor viewport (Remotion Thumbnail + drag overlay + mask painter)
│   ├── PreviewPanel.tsx        The Remotion Player (animated preview)
│   ├── Timeline.tsx            Screen reorder/duplicate/remove
│   ├── DevPanel.tsx            Advanced settings (text scramble, reveal config, etc.)
│   ├── ExportPanel.tsx         Format/CRF/scale selection + Export button
│   ├── MaskPainter.tsx         Brush UI for the exclusion mask
│   ├── DragOverlay.tsx         Click+drag handles for text boxes in the editor
│   └── Toolbar.tsx             Top toolbar
│
├── lib/
│   ├── user-data.json          ALL presets and folders live here. Auto-synced.
│   ├── presets.ts              Preset CRUD + GitHub sync emitter
│   ├── built-in-presets.ts     Code-defined defaults (used when user has no override)
│   ├── default-preset.json     Bundled "Default" preset structure
│   ├── assets.ts               ASSET_REGISTRY (hardcoded SVGs + agent PNG sequences)
│   ├── module-registry.ts      Bundled module elements (e.g. sprite-heads)
│   ├── animations.ts           Reveal config helpers
│   ├── text-animations.ts      Per-text-box animation presets
│   ├── text-metrics.ts         Bounding-box estimation for text boxes
│   ├── screen-layout.ts        Compute screen start frames / bleed / total duration
│   ├── formats.ts              Output formats (square 1080×1080, portrait, landscape)
│   ├── content-mask.ts         Brightness-based content mask for auto exclusion
│   ├── fonts.ts                Geist font loading for editor + Remotion
│   ├── script-commands.ts      Sequencer-style scripted elements
│   ├── grid-engine/            Custom animated grid background (~2k LOC)
│   └── pixel-reveal/           Quadtree pixel-reveal image transition (~700 LOC)
│
├── remotion/
│   ├── index.ts                Remotion CLI entry — registers RemotionRoot
│   ├── Root.tsx                One Composition per format (SocialPromo-{square,portrait,landscape})
│   ├── compositions/
│   │   ├── SocialPromo.tsx     THE composition — assembles screens + grid + mask transitions
│   │   └── schemas.ts          Zod schema for SocialPromoProps (used by Remotion's "props" UI)
│   ├── elements/               AnimatedText, GradientOverlay, GridBackground, ImageReveal,
│   │                           PatternBackground, PngSequence, ScriptedElement, SvgReveal
│   ├── sequences/              Higher-level reusable screen layouts (CallToAction, EventDetails…)
│   ├── transitions/            Reusable transition presets (mostly unused; transitions are inline)
│   └── modules/                Sprite-head module — used in some legacy presets
│
└── types/
    └── index.ts                ALL shared TypeScript types live here (Screen, TextBox, ImageElement,
                                StyleConfig, DevConfig, GeneralConfig, GridBackgroundConfig, …)

scripts/                        One-off Node/Python tools (see section 7)
public/
├── img/                        Headshots and other raster assets
├── svg/                        Vercel logos
├── png-seqs/                   Frame-by-frame PNG sequences (Ship26-reveal-v2, ship26-logo-nyc-v1,
│                               shipLND_1, agent/*)
├── fonts/                      Bundled custom fonts (Geist Mono variants)
└── lottie/                     Lottie test files (not currently used in shipping presets)
```

---

## 6. Common workflows

### 6.1 Edit an existing preset
1. `npm run dev` → open `http://localhost:3630`
2. Click the preset in the **Presets** panel (left column) — green border = active
3. Make changes in the Content/Assets/Grid tabs or via the Editor Viewport
4. Click the green active card's **Save** button to overwrite, or **Save As** for a copy
5. Changes are persisted to `src/lib/user-data.json` and auto-committed to git within a few seconds (the "Preset edits (2026-05-15 12:48)" commits)

### 6.2 Add a new speaker (one-off)
1. In the active preset, edit Talk A's textBoxes for title / company / name+role
2. Add an `ImageElement` for the headshot (or update the existing one's `src`)
3. Save As new name

### 6.3 Bulk-generate the speaker presets from scratch
For when the speaker list or template changes substantially. See section 7.

### 6.4 Render a single MP4
1. Open the active preset
2. Click **Export** in the bottom-left export panel
3. Choose format (MP4/WebM/GIF/ProRes), CRF, scale
4. Render runs on your machine via Remotion CLI; download appears when done

### 6.5 Batch-render an entire folder
See `scripts/export-automation.mjs` in section 7.

### 6.6 Upload a new asset
1. Open the **Assets** tab in the Sidebar
2. Click **Upload asset**, pick file(s) — SVG, PNG, JPG, GIF, WebP, AVIF supported
3. SVGs land in `public/svg/`, raster images in `public/img/` (auto-detected by extension)
4. Uploaded entries persist in `localStorage` and show up in the panel under SVGs or Images

---

## 7. The scripts (`scripts/`)

These are one-off tools used during the May 2026 batch-creation work. They run via Node or Python; they read/write `src/lib/user-data.json` directly and side-step the editor UI.

### `scripts/generate-speaker-presets.mjs` (Node)
Generates the 10 LDN-* speaker presets from `Speaker-Template-v1` plus the dual-portrait `LDN-02-Occhino-Ubl-Product`. For each speaker:
- Clones the template
- Substitutes title / company tag / name+role text
- Swaps in the headshot
- Applies face-detection-based optical normalization (see `measure-faces.py`)
- Optionally applies a per-speaker `scaleBoost` multiplier (Rauch is at 1.08 because his head proportions match Mike's mathematically but read smaller)

Idempotent — re-running replaces any prior `LDN-*` presets. Run with `node scripts/generate-speaker-presets.mjs`.

### `scripts/generate-nyc-presets.mjs` (Node)
Generates the 6 NYC-* speaker presets. Mirrors the speaker-presets script but supports `cloneFrom` for sessions identical to an LDN preset (currently NYC-01, NYC-02, NYC-06 are clones to preserve hand-tuning).

### `scripts/measure-faces.py` (Python)
Face detection for optical normalization. Inputs: a list of image paths. Outputs: per-image JSON with face bbox (Haar cascade) + alpha bbox + head-width-at-face-row. The Node generator scripts shell out to this and use the results to compute per-image `scalePercent`, `yPercent`, and `fadeOvalOffsetY` so every speaker's head reads at the same size and position.

**Setup**: `python -m pip install opencv-python pillow pillow-heif`. The `pillow-heif` is for Matan's AVIF headshot (no alpha; algorithm falls back to median R from the other speakers).

### `scripts/export-automation.mjs` (Node)
Batch-renders every preset in a folder via the Remotion CLI. Sequential, no parallelism.

```bash
node scripts/export-automation.mjs                              # all London Speakers
node scripts/export-automation.mjs LDN-01 LDN-03                # filter by name substring
node scripts/export-automation.mjs --folder="Speakers NYC"
node scripts/export-automation.mjs --folder="Speakers NYC" --out=speakers-nyc
```

Output: `exports/<out-subdir>/<preset-name>.mp4`. Defaults: H.264, CRF 18, scale 1, concurrency 1. The `exports/` directory is gitignored.

---

## 8. Recent significant changes (May 2026 batch-creation session)

Listing because they're not obvious from a code skim and they all matter for daily use:

1. **`PresetsPanel` extracted** into its own permanent left column (was a tab inside `Sidebar`). The Sidebar now hosts only Content/Assets/Grid. Total left occupation: ~624px.
2. **Optical normalization for headshots** via Python OpenCV face detection. Per-speaker `scalePercent`/`yPercent`/`fadeOvalOffsetY` computed so heads read at consistent size and position across speakers. The size metric blends `head height` (top-of-hair → Haar chin) with `subject extent` (alpha bbox height) — whichever demands more scale wins, so no metric over-shrinks anyone.
3. **Mask Union Hold** transition between screens — adds an `A ∪ B` hold phase between the two stagger phases so grid cells under incoming content are hidden before that content animates in. New `maskUnionHoldFrames` field on `GridBackgroundConfig` and `GeneralConfig` (default 2; set to 1 for the current LDN/NYC presets).
4. **`fadeOvalGuide` is now editor-only** — the dashed blue ring around speaker portraits passes through an `editorMode` prop on `SocialPromo` and only renders inside `EditorViewport`'s `Thumbnail`. Player preview and MP4 render never show it.
5. **`Automation` folder renamed to `London Speakers`**; 11 `Auto-*` presets renamed to `LDN-*`. `Speaker-Template-v1` kept its name (template, not a speaker).
6. **164 hidden/legacy elements stripped** from London Speakers + Speakers NYC presets. They were intro-variant duplicates of titles, old "REQUEST TO JOIN" / "[06/17] LDN" chips, hidden Ship26-reveal-v2 PNG sequences, empty script slots — all `hidden: true`, none ever visible in renders.
7. **Assets panel: Upload button + auto-discover from presets.** Upload writes to `public/svg/` or `public/img/` (auto-detected). Discovered images come from scanning all presets' `images[].src`, so the Images section auto-populates from real use. Also dropped the `invert` CSS filter that was making white-fill SVGs render dark on dark.
8. **NYC logo reveal PNG sequence** (`ship26-logo-nyc-v1`, 70 frames) replaces the LDN-only logo reveal on the Info screen of NYC presets. PngSequence component doesn't zero-pad frame numbers, so files were renamed from `NYC00.png..NYC69.png` to `NYC0.png..NYC69.png`.
9. **Exports directory gitignored** alongside `.cache/` and `user-data.json.bak*` backups.

---

## 9. Gotchas — things you'll get wrong if you don't read this

**Tom Dale's headshot file is named `tom_vercel.png`** — confusingly, despite the filename. Tom Occhino + Malte Ubl are in the dual portrait `Promo-Speakers-5.png`. Per Luis's confirmation on 2026-05-14.

**`/img/Speaker Image.png` is NOT a safe placeholder.** It happens to look like Rauch (mustache, dark hair, similar styling). Don't use it for unknown speakers — use a clearly-fake placeholder or omit the image until the real headshot arrives.

**The PngSequence component doesn't zero-pad frame numbers.** If you drop a folder of PNG frames named `name_001.png`, `name_002.png`, etc., the runtime will request `name_1.png` and 404. Either rename the files (Node script worked fine for `ship26-logo-nyc-v1`) or extend `src/remotion/elements/PngSequence.tsx` to support padding.

**Hidden elements were removed from LDN/NYC presets — don't recreate them.** If you regenerate from the template, be aware that `Speaker-Template-v1` itself still has those hidden elements (it's the canonical reference). The generator scripts intentionally don't strip them out. Run the cleanup pattern from this session if you regenerate.

**The Python face-detection scripts won't ship in any packaged app.** They require a local Python install plus `opencv-python` and `pillow-heif`. Generator scripts run on your machine; colleagues using a packaged build won't have access to bulk preset generation, only manual preset editing.

**The `screenGap` field defaults to 0 and most presets are 75 frames per screen.** Mask transitions span ~2D + H ≈ 32 frames at default config. If you shrink a screen to under ~50 frames, the union-hold may not have room and the transition falls back to a single A→B snapshot. Confirmed via `unionFits` guard removal (it's not actively guarding anymore, but if `transitionStart` gets clamped to `screenFrom`, phase 1 gets cut short).

**`AGENTS.md` warning is real**: Next 16 has breaking changes from training-data conventions. When the upgrade was first applied, several things needed adjustment. Always check `node_modules/next/dist/docs/` if Next-specific behavior surprises you.

**Auto-sync to git can cause merge churn.** Every editor save debounces a commit. If you're working on the source code in the same checkout, your branch may get auto-commits between your manual ones. Easiest workaround: dev on a feature branch and rebase when done.

**`Sharp` is a native dep.** Used by the upload route via Next's image handling and by some of the generator scripts. Platform-specific binaries; works on whatever you `npm install` on but not cross-platform.

**The `scaleBoost` field on speakers is a manual override.** Used when face detection thinks two speakers are equivalently sized but the eye disagrees (Rauch at 1.08). Add to the SPEAKERS table in `generate-speaker-presets.mjs` if you need to nudge any speaker.

**Static Vercel deploys won't work without rewiring.** API routes write to `process.cwd()` paths; the deployed function filesystem is read-only and ephemeral. See section 11 for the path to a real deployment.

---

## 10. The two custom engines

If you need to touch the grid background or the pixel-reveal effect, here's the orientation.

### Grid engine (`src/lib/grid-engine/engine.ts`, ~2k LOC)
Canvas-rendered animated grid of subdividing squares + ASCII char symbols. Uses simplex noise + seeded RNG (`mulberry32`) for deterministic output. Key concepts:

- **Subdivision**: squares start at 8×8 cells and recursively subdivide to 4×4, 2×2, or 1×1 with configurable probability (`subdiv8to4`, `subdiv4to2`, `subdiv2to1`).
- **Symbols**: small (1×1) cells optionally get an ASCII char or geometric symbol; large cells optionally get a centered symbol.
- **Movement**: symbols periodically move to nearby empty cells (`smallMoveCount` per tick) or teleport (`teleportChance`).
- **Flicker**: per-cell brightness modulation, either noise-based or phase-based, configurable softness/duty-cycle.
- **Exclusion mask**: per-frame `number[][]` of 0-1 values that fades cells in/out using a stagger animation (`setStaggerDuration`). When the mask changes, cells animate to their new visible/hidden state over the stagger window.
- **Loop mode**: when `loopMode: true`, all animations are bounded by `loopDuration` so the canvas loops seamlessly. Used for video export.

Driven from Remotion via `src/remotion/elements/GridBackground.tsx` — that component creates a `GridEngine`, calls `setRawMask` per snapshot in the exclusion timeline, and calls `renderFrame(timeMs)` per Remotion frame.

### Pixel reveal (`src/lib/pixel-reveal/`)
Quadtree-based image transition. Recursively subdivides an image into blocks of `minBlockSize..maxBlockSize`, computes per-block avg color, and reveals/hides them in waves with simplex-noise jitter. Three wipe modes: linear, random, noise. Used in `src/remotion/elements/ImageReveal.tsx` for IN/OUT reveals on speaker portraits.

---

## 11. Deployment / distribution

**Today** — the tool is a single-user local app. Two paths discussed (2026-05-14):

### Path A: Vercel + KV + Blob + Lambda
Make it a shared cloud tool. Each piece needs adapting:

- **Presets** → swap `user-data.json` file I/O for Vercel KV (single JSON blob) or Postgres (relational). Both work; KV is simpler.
- **Uploads** → swap `writeFile` into `public/` for Vercel Blob; preset stores the returned CDN URL in `images[].src`.
- **Renders** → move from local Remotion CLI to Remotion Lambda (AWS S3 + Lambda). ~$0.0002/sec, requires AWS account + IAM setup.
- **Access** → Vercel password-protect the project, optionally NextAuth for per-user folders.

Effort: ~1 day plus AWS setup. Recurring cost: ~$0-20/month at expected volume.

### Path B: Electron Mac app
Wrap the Next.js app + Node + Chromium into a `.dmg`. Each colleague installs locally, runs it as a regular app, their own preset library, their own renders.

Effort: ~1 day (Electron + electron-builder setup, refactor 6 API routes to use `app.getPath('userData')` for writable paths, build script for Mac universal binary). Zero recurring cost.

Downsides:
- macOS Gatekeeper warning on first launch unless you have an Apple Developer account ($99/yr). Internal team can right-click → Open once.
- No shared state between colleagues — they each work in isolation.
- Updates require re-distributing the `.dmg`.
- Python face-detection scripts won't be bundled (they need a Python environment that Electron doesn't ship).

**Decided direction (2026-05-15)**: Electron Mac app — marketing team will use it locally. Scaffold not yet built; refactor needed for `src/app/api/{user-data,upload,upload-sequence,render,sync-git}/route.ts` to redirect writes to the OS app-data directory. Built-in assets in `public/` stay read-only inside the bundle.

---

## 12. Testing / verification

There's no automated test suite. Verification is manual:

1. **Type checking** — `npx tsc --noEmit` (zero errors before commits).
2. **Visual smoke test** — `npm run dev`, scrub through each preset's screens, check that text is readable, headshots are sized consistently, grid transitions don't show flicker.
3. **Render smoke test** — `node scripts/export-automation.mjs` on a single preset (filter by name). Inspect the resulting MP4.
4. **Remotion studio** — `npm run remotion` opens Remotion's own scrubber; useful for debugging composition issues without the editor wrapper.

---

## 13. Open items as of handover

- **Electron Mac app not yet scaffolded** — discussed, not implemented. Refactor required: API routes that write to disk need `app.getPath('userData')`. Built-in assets stay read-only inside the bundle.
- **Tom Dale headshot needed?** — currently using `tom_vercel.png` for both NYC-05 (Tom Dale) and as the dual portrait shows. Confirmed correct, but if the marketing team has a dedicated Tom Dale photo it's worth swapping.
- **Closing Keynote NYC preset** — the user's source list (screenshot 2026-05-14) shows a 7th NYC session (Closing Keynote / Guillermo Rauch / Vercel) but no `NYC-07-Rauch-Closing` exists. Clone of `LDN-10-Rauch-Closing` would be straightforward.
- **PNG-sequence upload UI** — Upload button currently handles only single-file SVG/raster. Bulk-upload to a new `public/png-seqs/<name>/` folder isn't wired (the `/api/upload-sequence` endpoint exists, but no UI).
- **Auto-sync to git** has produced ~dozens of `Preset edits (date time)` commits in the log. Working as designed; would be nice to squash periodically or move to a separate branch.
- **Backup files** — `src/lib/user-data.json.bak` and `.bak.nyc` were created by the generator scripts. They're gitignored. Keep until satisfied; delete to clean up.

---

## 14. Where to ask if stuck

- **Visual rendering issues**: stare at `src/remotion/compositions/SocialPromo.tsx` (~700 LOC) — this is the file that turns preset data into screens.
- **State + persistence issues**: `src/app/page.tsx` is the state hub. `src/lib/presets.ts` does the I/O.
- **Grid background weirdness**: `src/remotion/elements/GridBackground.tsx` bridges Remotion ↔ the canvas engine. Stagger / mask timing is computed here.
- **Why does X happen at frame Y?**: `src/lib/screen-layout.ts` computes screen starts. `src/remotion/compositions/SocialPromo.tsx` builds the exclusion timeline. Trace from there.

---

That's the orientation. The codebase is small enough (~10k LOC source + ~3k LOC scripts) to read end-to-end in a couple of focused sessions if you need to. Good luck.
