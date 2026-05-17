import type { TextBox } from "@/types";

/**
 * Approximate the rendered bounding box of a text box in canvas pixels.
 * Mirrors the metric assumptions used by the exclusion-mask rect computation
 * so the editor's anchor-compensation math stays in sync with the renderer.
 */
export function estimateTextBoxSize(tb: TextBox): { width: number; height: number } {
  const lines = tb.content.split("\n");
  const maxChars = Math.max(...lines.map((l) => l.length), 0);
  const charWidth = tb.fontSize * 0.6 * (1 + tb.letterSpacing);
  const lineHeight = tb.fontSize * (tb.lineHeight ?? 1.1);
  return {
    width: maxChars * charWidth,
    height: lines.length * lineHeight,
  };
}
