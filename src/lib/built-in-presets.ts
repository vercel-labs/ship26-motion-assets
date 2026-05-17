import type { Preset } from "./presets";
import ship26SocialData from "./presets/ship-26-social.json";
import speakerTemplateData from "./presets/speaker-template.json";
import paidAdTemplateData from "./presets/paid-ad-template.json";

export const BUILT_IN_PRESETS: Preset[] = [
  {
    id: "built-in-ship-26-social",
    name: "Default-Agent-v1",
    ...ship26SocialData,
    createdAt: 0,
  } as unknown as Preset,
  {
    id: "built-in-speaker-template",
    name: "Speaker-Template-v1",
    ...speakerTemplateData,
    createdAt: 0,
  } as unknown as Preset,
  {
    id: "built-in-paid-ad-template",
    name: "Paid-Ad-Template-v1",
    ...paidAdTemplateData,
    createdAt: 0,
  } as unknown as Preset,
];

/**
 * Built-in ids that should live inside the Templates folder when one exists.
 * Used in loadPresets() to dynamically assign folderId based on the folder
 * name (so the folder's UUID doesn't need to be baked into code).
 */
export const TEMPLATE_BUILT_IN_IDS = new Set([
  "built-in-ship-26-social",
  "built-in-speaker-template",
  "built-in-paid-ad-template",
]);

/**
 * Where each built-in's state lives on disk. Used by the Sync-to-Code API
 * route to map a built-in id → its source JSON file.
 */
export const BUILT_IN_FILE_PATHS: Record<string, string> = {
  "built-in-ship-26-social": "src/lib/presets/ship-26-social.json",
  "built-in-speaker-template": "src/lib/presets/speaker-template.json",
  "built-in-paid-ad-template": "src/lib/presets/paid-ad-template.json",
};
