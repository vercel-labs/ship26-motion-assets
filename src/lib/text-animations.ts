export type TextAnimationType = "dissolve" | "word-reveal" | "word-slide" | "line-slide" | "typewriter" | "none";

export interface TextAnimationPreset {
  id: TextAnimationType;
  label: string;
}

export const TEXT_ANIMATION_PRESETS: TextAnimationPreset[] = [
  { id: "dissolve", label: "Character Dissolve" },
  { id: "word-reveal", label: "Word Reveal" },
  { id: "word-slide", label: "Word Slide" },
  { id: "line-slide", label: "Line Slide" },
  { id: "typewriter", label: "Typewriter" },
  { id: "none", label: "None" },
];
