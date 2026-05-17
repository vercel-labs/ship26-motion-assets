import type { Screen, StyleConfig, DevConfig, GeneralConfig } from "@/types";
import type { VideoFormatKey } from "@/lib/formats";
import { BUILT_IN_PRESETS, TEMPLATE_BUILT_IN_IDS } from "./built-in-presets";

export interface Preset {
  id: string;
  name: string;
  format: VideoFormatKey;
  screens: Screen[];
  styleConfig: StyleConfig;
  devConfig: DevConfig;
  generalConfig: GeneralConfig;
  createdAt: number;
  folderId?: string;
  formatStates?: Partial<Record<VideoFormatKey, EditorState>>;
}

export interface EditorState {
  format: VideoFormatKey;
  screens: Screen[];
  styleConfig: StyleConfig;
  devConfig: DevConfig;
  generalConfig: GeneralConfig;
}

export interface PresetFolder {
  id: string;
  name: string;
  createdAt: number;
}

const BUILT_IN_IDS = new Set(BUILT_IN_PRESETS.map((p) => p.id));

interface UserData {
  presets: Preset[];
  folders: PresetFolder[];
}

let cache: UserData | null = null;

async function fetchUserData(): Promise<UserData> {
  try {
    const res = await fetch("/api/user-data", { cache: "no-store" });
    if (!res.ok) return { presets: [], folders: [] };
    const data = await res.json();
    return {
      presets: Array.isArray(data.presets) ? data.presets : [],
      folders: Array.isArray(data.folders) ? data.folders : [],
    };
  } catch {
    return { presets: [], folders: [] };
  }
}

async function persist(): Promise<void> {
  if (!cache) return;
  const res = await fetch("/api/user-data", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cache),
  });
  if (!res.ok) {
    throw new Error(`Failed to save user data: ${res.status}`);
  }
}

// ── Manual git sync ──────────────────────────────────────────────────────────

let syncListener: ((result: SyncResult) => void) | null = null;

export interface SyncResult {
  ok: boolean;
  message: string;
  error?: string;
  pending?: boolean;
}

/** Subscribe to sync events (start, success, error). Returns unsubscribe. */
export function onSync(cb: (result: SyncResult) => void): () => void {
  syncListener = cb;
  return () => {
    if (syncListener === cb) syncListener = null;
  };
}

function emit(result: SyncResult): void {
  syncListener?.(result);
}

/** Trigger a git pull/commit/push. User-initiated only — no auto-debounce. */
export async function syncNow(): Promise<SyncResult> {
  emit({ ok: true, message: "Syncing…", pending: true });
  try {
    const res = await fetch("/api/sync-git", { method: "POST" });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      const result: SyncResult = {
        ok: false,
        message: "Sync failed",
        error: data.error || `HTTP ${res.status}`,
      };
      emit(result);
      return result;
    }
    const result: SyncResult = { ok: true, message: data.message ?? "Synced" };
    emit(result);
    return result;
  } catch (err) {
    const result: SyncResult = {
      ok: false,
      message: "Sync failed",
      error: err instanceof Error ? err.message : String(err),
    };
    emit(result);
    return result;
  }
}

async function ensureLoaded(): Promise<UserData> {
  if (cache) return cache;
  cache = await fetchUserData();
  return cache;
}

/** Simple hash to detect when built-in preset content has changed in code */
function contentHash(p: { format: string; screens: unknown[]; styleConfig: unknown; devConfig: unknown; generalConfig: unknown }): string {
  let hash = 0;
  const str = JSON.stringify({ format: p.format, screens: p.screens, styleConfig: p.styleConfig, devConfig: p.devConfig, generalConfig: p.generalConfig });
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return hash.toString(36);
}

/** Deduplicate by ID, keeping the most recent (highest createdAt) */
function dedupe(presets: Preset[]): Preset[] {
  const byId = new Map<string, Preset>();
  for (const p of presets) {
    const existing = byId.get(p.id);
    if (!existing || p.createdAt > existing.createdAt) {
      byId.set(p.id, p);
    }
  }
  return Array.from(byId.values());
}

/**
 * Load all presets. For user overrides of built-in presets, auto-sync content
 * from code (screens, configs) while preserving user metadata (name, folderId).
 */
export async function loadPresets(): Promise<Preset[]> {
  const data = await ensureLoaded();
  const userPresets = dedupe(data.presets);
  let needsSave = false;

  for (let i = 0; i < userPresets.length; i++) {
    const up = userPresets[i];
    if (!BUILT_IN_IDS.has(up.id)) continue;
    const builtIn = BUILT_IN_PRESETS.find((b) => b.id === up.id);
    if (!builtIn) continue;

    const codeHash = contentHash(builtIn);
    if ((up as unknown as Record<string, unknown>)._codeHash === codeHash) continue;

    userPresets[i] = {
      ...builtIn,
      name: up.name,
      createdAt: up.createdAt,
      folderId: up.folderId,
      formatStates: up.formatStates,
      _codeHash: codeHash,
    } as Preset & { _codeHash: string };
    needsSave = true;
  }

  cache = { ...data, presets: userPresets };
  if (needsSave) await persist();

  // Built-in presets not yet user-overridden. Template built-ins get their
  // folderId resolved dynamically to the Templates folder (by name) so the
  // folder's UUID doesn't need to be hardcoded in code.
  const templatesFolder = data.folders.find((f) => f.name === "Templates");
  const userIds = new Set(userPresets.map((p) => p.id));
  const builtIn = BUILT_IN_PRESETS
    .filter((p) => !userIds.has(p.id))
    .map((p) =>
      TEMPLATE_BUILT_IN_IDS.has(p.id) && templatesFolder
        ? { ...p, folderId: templatesFolder.id }
        : p,
    );
  return [...userPresets, ...builtIn];
}

export function isBuiltInPreset(id: string): boolean {
  return BUILT_IN_IDS.has(id);
}

export async function addPreset(name: string, state: EditorState, folderId?: string): Promise<Preset> {
  const data = await ensureLoaded();
  const preset: Preset = {
    id: crypto.randomUUID(),
    name,
    ...state,
    createdAt: Date.now(),
    folderId,
  };
  cache = { ...data, presets: [preset, ...data.presets] };
  await persist();
  return preset;
}

export async function updatePreset(id: string, state: EditorState): Promise<Preset | null> {
  const data = await ensureLoaded();
  const userPresets = [...data.presets];

  // For built-in presets, create or replace a user override
  const builtIn = BUILT_IN_PRESETS.find((p) => p.id === id);
  if (builtIn) {
    const existingIndex = userPresets.findIndex((p) => p.id === id);
    const existing = existingIndex !== -1 ? userPresets[existingIndex] : null;
    const override = {
      ...builtIn,
      ...state,
      name: existing?.name ?? builtIn.name,
      folderId: existing?.folderId,
      formatStates: existing?.formatStates,
      createdAt: Date.now(),
      _codeHash: contentHash(builtIn),
    } as Preset;
    if (existingIndex !== -1) {
      userPresets[existingIndex] = override;
    } else {
      userPresets.unshift(override);
    }
    cache = { ...data, presets: userPresets };
    await persist();
    return override;
  }

  // For user presets, update in-place
  const index = userPresets.findIndex((p) => p.id === id);
  if (index === -1) return null;
  userPresets[index] = { ...userPresets[index], ...state, createdAt: Date.now() };
  cache = { ...data, presets: userPresets };
  await persist();
  return userPresets[index];
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Download all current presets + folders as a single bundle JSON. */
export async function exportAllPresetsToFile(): Promise<{ count: number }> {
  const data = await ensureLoaded();
  const bundle = {
    _kind: "ship26-preset-bundle",
    _version: 1,
    exportedAt: new Date().toISOString(),
    presets: data.presets,
    folders: data.folders,
  };
  const today = new Date().toISOString().slice(0, 10);
  downloadJson(`ship26-presets-${today}.json`, bundle);
  return { count: data.presets.length };
}

/** Download the given preset as a {name}.preset.json file. Browser-only. */
export function exportPresetToFile(preset: Preset): void {
  const safe = preset.name.replace(/[^a-z0-9\-_. ]/gi, "_").trim() || "preset";
  downloadJson(`${safe}.preset.json`, { _kind: "ship26-preset", _version: 1, preset });
}

export interface ImportResult {
  presets: number;
  folders: number;
  folderMerges: number;
}

function isValidPreset(p: unknown): p is Preset {
  if (!p || typeof p !== "object") return false;
  const x = p as Preset;
  return Array.isArray(x.screens) && typeof x.name === "string";
}

/**
 * Read a .preset.json file and add it to the library. Auto-detects whether the
 * file is a single preset (`ship26-preset`) or a bundle (`ship26-preset-bundle`).
 * - Single: appends with a fresh UUID, returns presets=1.
 * - Bundle: appends each preset (fresh UUIDs). Folders are merged by name —
 *   if a folder with the same name exists, presets in that folder land there;
 *   otherwise the folder is created.
 * Throws on invalid payload.
 */
export async function importPresetFromFile(file: File): Promise<ImportResult> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("File is not valid JSON");
  }

  const root = parsed as { _kind?: string; preset?: Preset; presets?: Preset[]; folders?: PresetFolder[] };

  // Bundle: { _kind: "ship26-preset-bundle", presets: [...], folders: [...] }
  if (root._kind === "ship26-preset-bundle" && Array.isArray(root.presets)) {
    const data = await ensureLoaded();
    const incomingFolders = Array.isArray(root.folders) ? root.folders : [];
    const existingByName = new Map(data.folders.map((f) => [f.name, f]));
    const folderIdRemap = new Map<string, string>();
    const newFolders: PresetFolder[] = [];
    let merges = 0;

    for (const f of incomingFolders) {
      const existing = existingByName.get(f.name);
      if (existing) {
        folderIdRemap.set(f.id, existing.id);
        merges++;
      } else {
        const created: PresetFolder = { id: crypto.randomUUID(), name: f.name, createdAt: Date.now() };
        folderIdRemap.set(f.id, created.id);
        newFolders.push(created);
      }
    }

    const validPresets = root.presets.filter(isValidPreset);
    const newPresets: Preset[] = validPresets.map((p) => ({
      ...p,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      folderId: p.folderId ? folderIdRemap.get(p.folderId) ?? undefined : undefined,
    }));

    cache = {
      presets: [...newPresets, ...data.presets],
      folders: [...data.folders, ...newFolders],
    };
    await persist();
    return { presets: newPresets.length, folders: newFolders.length, folderMerges: merges };
  }

  // Single preset: { _kind: "ship26-preset", preset: {...} } or raw preset object
  const candidate: Preset | undefined =
    root._kind === "ship26-preset" && root.preset ? root.preset : (parsed as Preset);

  if (!isValidPreset(candidate)) {
    throw new Error("File is not a valid Ship26 preset");
  }

  const state: EditorState = {
    format: candidate.format,
    screens: candidate.screens,
    styleConfig: candidate.styleConfig,
    devConfig: candidate.devConfig,
    generalConfig: candidate.generalConfig,
  };
  await addPreset(candidate.name, state, candidate.folderId);
  return { presets: 1, folders: 0, folderMerges: 0 };
}

export async function deletePreset(id: string): Promise<void> {
  const data = await ensureLoaded();
  cache = { ...data, presets: data.presets.filter((p) => p.id !== id) };
  await persist();
}

export async function renamePreset(id: string, newName: string): Promise<Preset | null> {
  const data = await ensureLoaded();
  const userPresets = [...data.presets];
  let preset = userPresets.find((p) => p.id === id);

  // For built-in presets, create a user override first
  if (!preset) {
    const builtIn = BUILT_IN_PRESETS.find((p) => p.id === id);
    if (!builtIn) return null;
    preset = { ...builtIn, createdAt: Date.now(), _codeHash: contentHash(builtIn) } as Preset;
    userPresets.unshift(preset);
  }

  preset.name = newName;
  cache = { ...data, presets: userPresets };
  await persist();
  return preset;
}

export async function movePresetToFolder(presetId: string, folderId: string | null): Promise<Preset | null> {
  const data = await ensureLoaded();
  const userPresets = [...data.presets];
  let preset = userPresets.find((p) => p.id === presetId);

  // For built-in presets, create a user override first
  if (!preset) {
    const builtIn = BUILT_IN_PRESETS.find((p) => p.id === presetId);
    if (!builtIn) return null;
    preset = { ...builtIn, createdAt: Date.now(), _codeHash: contentHash(builtIn) } as Preset;
    userPresets.unshift(preset);
  }

  preset.folderId = folderId ?? undefined;
  cache = { ...data, presets: userPresets };
  await persist();
  return preset;
}

/** Save the current editor state for a specific format on a preset */
export async function saveFormatState(presetId: string, formatKey: VideoFormatKey, state: EditorState): Promise<void> {
  const data = await ensureLoaded();
  const userPresets = [...data.presets];
  let preset = userPresets.find((p) => p.id === presetId);

  if (!preset) {
    const builtIn = BUILT_IN_PRESETS.find((p) => p.id === presetId);
    if (!builtIn) return;
    preset = { ...builtIn, createdAt: Date.now(), _codeHash: contentHash(builtIn) } as Preset;
    userPresets.unshift(preset);
  }

  preset.formatStates = { ...preset.formatStates, [formatKey]: state };
  cache = { ...data, presets: userPresets };
  await persist();
}

/** Get the saved editor state for a specific format on a preset.
 *  Sync — caller must have awaited loadPresets first. */
export function getFormatState(presetId: string, formatKey: VideoFormatKey): EditorState | null {
  const preset = cache?.presets.find((p) => p.id === presetId);
  if (!preset?.formatStates?.[formatKey]) {
    const builtIn = BUILT_IN_PRESETS.find((p) => p.id === presetId);
    return builtIn?.formatStates?.[formatKey] ?? null;
  }
  return preset.formatStates[formatKey] ?? null;
}

/** Find a preset by name. Sync — caller must have awaited loadPresets first. */
export function findPresetByName(name: string): Preset | null {
  const userMatch = cache?.presets.find((p) => p.name === name);
  if (userMatch) return userMatch;
  return BUILT_IN_PRESETS.find((p) => p.name === name) ?? null;
}

// ── Folders ──

export async function loadFolders(): Promise<PresetFolder[]> {
  const data = await ensureLoaded();
  return data.folders;
}

export async function createFolder(name: string): Promise<PresetFolder> {
  const data = await ensureLoaded();
  const folder: PresetFolder = {
    id: crypto.randomUUID(),
    name,
    createdAt: Date.now(),
  };
  cache = { ...data, folders: [...data.folders, folder] };
  await persist();
  return folder;
}

export async function renameFolder(id: string, newName: string): Promise<PresetFolder | null> {
  const data = await ensureLoaded();
  const folders = data.folders.map((f) => (f.id === id ? { ...f, name: newName } : f));
  const target = folders.find((f) => f.id === id);
  if (!target) return null;
  cache = { ...data, folders };
  await persist();
  return target;
}

/**
 * Delete a folder AND every preset inside it. Caller is responsible for
 * confirming with the user — this is irreversible and removes data.
 */
export async function deleteFolder(id: string): Promise<{ presetsDeleted: number }> {
  const data = await ensureLoaded();
  const presetsBefore = data.presets.length;
  const folders = data.folders.filter((f) => f.id !== id);
  const presets = data.presets.filter((p) => p.folderId !== id);
  cache = { presets, folders };
  await persist();
  return { presetsDeleted: presetsBefore - presets.length };
}
