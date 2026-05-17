/**
 * Analyze an image's brightness at grid-cell resolution and return a boolean mask.
 * true = cell has non-black content (should be excluded from the grid).
 * Works with any raster format (PNG, JPG) and SVGs.
 */
export async function analyzeContentMask(
  src: string,
  sampleCols: number,
  sampleRows: number,
  brightnessThreshold: number = 30,
): Promise<boolean[][]> {
  const img = await loadImage(src);

  const canvas = document.createElement("canvas");
  canvas.width = sampleCols;
  canvas.height = sampleRows;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, sampleCols, sampleRows);

  const imageData = ctx.getImageData(0, 0, sampleCols, sampleRows);
  const { data } = imageData;

  const mask: boolean[][] = [];
  for (let r = 0; r < sampleRows; r++) {
    mask[r] = [];
    for (let c = 0; c < sampleCols; c++) {
      const idx = (r * sampleCols + c) * 4;
      const alpha = data[idx + 3];
      const brightness = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      // Use alpha if image has transparency, otherwise fall back to brightness
      mask[r][c] = alpha > brightnessThreshold || brightness > brightnessThreshold;
    }
  }

  return mask;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

/**
 * Approximate grid cell size from config (mirrors engine's calcLayout).
 */
export function approxCellSize(
  canvasWidth: number,
  canvasHeight: number,
  gridSize: number,
  gutterPct: number,
): number {
  const ratio = canvasWidth / canvasHeight;
  const baseSize = gridSize * 2;
  let cols: number, rows: number;
  if (ratio > 1.2) {
    cols = Math.round((baseSize * ratio) / 8) * 8;
    rows = baseSize;
  } else if (ratio < 0.8) {
    cols = baseSize;
    rows = Math.round(baseSize / ratio / 8) * 8;
  } else {
    cols = baseSize;
    rows = baseSize;
  }
  const shortSide = Math.min(canvasWidth, canvasHeight);
  const shortCount = Math.min(cols, rows);
  const denom = shortCount + ((shortCount - 1) * gutterPct) / 100;
  return Math.max(4, Math.floor(shortSide / denom));
}
