// ── Command types ──

export interface PlaySeqCommand {
  action: "playSeq";
  folder: string;
  filePrefix: string;
  startFrame: number;
  frameCount: number;
  fps?: number;
  speed?: number;
  /** If true, hold last frame instead of going blank after sequence ends */
  holdLast?: boolean;
  /** If true, render with nearest-neighbor (crisp pixel art) */
  pixelated?: boolean;
  /** If true, play the sequence in reverse */
  reverse?: boolean;
}

export interface DelayCommand {
  action: "delay";
  frames: number;
  /** If true, hold the last rendered frame during delay instead of blank */
  holdLast?: boolean;
}

export interface LoopCommand {
  action: "loop";
  /** Number of times to loop (omit or 0 = infinite within screen duration) */
  count?: number;
}

export type ScriptCommand = PlaySeqCommand | DelayCommand | LoopCommand;

// ── Script element ──

export interface ScriptElement {
  id: string;
  name: string;
  commands: ScriptCommand[];
  xPercent: number;
  yPercent: number;
  scalePercent: number;
  hidden?: boolean;
}

// ── Helpers ──

/** Compute the duration in composition frames for a single pass of the commands (excludes loop). */
export function computeScriptDuration(commands: ScriptCommand[], compositionFps = 30): number {
  let total = 0;
  for (const cmd of commands) {
    switch (cmd.action) {
      case "playSeq": {
        const fps = cmd.fps ?? 24;
        const speed = cmd.speed ?? 1;
        // How many composition frames this sequence occupies
        total += Math.ceil((cmd.frameCount / (fps * speed)) * compositionFps);
        break;
      }
      case "delay":
        total += cmd.frames;
        break;
      case "loop":
        // Loop doesn't add duration — it repeats
        break;
    }
  }
  return total;
}

export function createScriptElement(name = "Script"): ScriptElement {
  return {
    id: crypto.randomUUID(),
    name,
    commands: [],
    xPercent: 50,
    yPercent: 50,
    scalePercent: 50,
  };
}

// ── Presets ──

export interface ScriptPreset {
  id: string;
  name: string;
  commands: ScriptCommand[];
}

export const SCRIPT_PRESETS: ScriptPreset[] = [];
