"use client";

import { useEffect, useState } from "react";

export type AppMode = "dev" | "marketing";

const STORAGE_KEY = "ship26-app-mode";

/** Build-time / env-only detection — deterministic across server and client. */
function detectFromEnv(): AppMode {
  if (process.env.NEXT_PUBLIC_APP_MODE === "marketing") return "marketing";
  return "dev";
}

/** Runtime detection — includes window.electron + localStorage. Client-only. */
function detectFromRuntime(): AppMode {
  if (process.env.NEXT_PUBLIC_APP_MODE === "marketing") return "marketing";
  if (typeof window !== "undefined") {
    if ((window as unknown as { electron?: unknown }).electron) return "marketing";
    const stored = window.localStorage?.getItem(STORAGE_KEY);
    if (stored === "marketing" || stored === "dev") return stored;
  }
  return "dev";
}

let currentMode: AppMode = typeof window === "undefined" ? detectFromEnv() : detectFromRuntime();
const listeners = new Set<() => void>();

export function getAppMode(): AppMode {
  return currentMode;
}

export function setAppMode(mode: AppMode): void {
  if (mode === currentMode) return;
  currentMode = mode;
  if (typeof window !== "undefined") {
    window.localStorage?.setItem(STORAGE_KEY, mode);
  }
  listeners.forEach((fn) => fn());
}

/**
 * Returns the current app mode. First render returns the env-only value so
 * server-rendered HTML matches the initial client render; after mount, the
 * hook syncs to the real (localStorage / electron) value.
 */
export function useAppMode(): AppMode {
  const [mode, setMode] = useState<AppMode>(() => detectFromEnv());
  useEffect(() => {
    setMode(currentMode);
    const update = () => setMode(currentMode);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return mode;
}
