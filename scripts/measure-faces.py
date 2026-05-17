"""
Detect the largest face in each headshot and print JSON to stdout.

Usage:
    python measure-faces.py <abs_path_1> <abs_path_2> ...

Output (stdout, one JSON object):
    {
        "<abs_path>": {"x": int, "y": int, "w": int, "h": int, "imgW": int, "imgH": int},
        "<abs_path>": {"error": "no face"},
        ...
    }

Diagnostic messages go to stderr so stdout stays clean JSON for the JS caller.
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
import pillow_heif

pillow_heif.register_heif_opener()  # makes PIL.Image.open() handle .avif/.heic


def load_bgr(path: Path) -> np.ndarray:
    """Return a BGR numpy array for any input format we care about (PNG, AVIF)."""
    img = Image.open(path).convert("RGB")
    rgb = np.array(img)
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)


def alpha_info(path: Path, face_box, threshold: int = 16):
    """Return alpha-derived measurements:
        - top/bottom/left/right: outer alpha bbox
        - headWidth: median alpha-silhouette width across the face's vertical
          extent (rows face_y..face_y+face_h). This is the actual head/hair
          width at face level — the most robust 'how big is the head' signal
          across designed headshots with varying crops.
       Returns None when the image has no usable alpha channel."""
    img = Image.open(path)
    if img.mode not in ("RGBA", "LA", "PA"):
        return None
    alpha = np.array(img.convert("RGBA"))[:, :, 3]
    if alpha.min() > 250:
        return None  # essentially opaque — no useful silhouette

    mask = alpha > threshold
    rows_with_alpha = np.where(mask.any(axis=1))[0]
    cols_with_alpha = np.where(mask.any(axis=0))[0]
    if rows_with_alpha.size == 0 or cols_with_alpha.size == 0:
        return None

    info = {
        "top": int(rows_with_alpha[0]),
        "bottom": int(rows_with_alpha[-1]),
        "left": int(cols_with_alpha[0]),
        "right": int(cols_with_alpha[-1]),
    }

    if face_box is not None:
        fx, fy, fw, fh = face_box
        H = mask.shape[0]
        y0 = max(0, fy)
        y1 = min(H, fy + fh)
        if y1 > y0:
            band = mask[y0:y1]
            # per-row width = (last True col) - (first True col) + 1, or 0 if empty
            row_widths = []
            for row in band:
                cols = np.where(row)[0]
                if cols.size > 0:
                    row_widths.append(int(cols[-1] - cols[0] + 1))
            if row_widths:
                info["headWidth"] = int(np.median(row_widths))
    return info


def detect_largest_face(bgr: np.ndarray, cascade: cv2.CascadeClassifier):
    """Run the Haar cascade with progressively looser settings; return the
    largest face bbox (x, y, w, h) or None if nothing was found."""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)

    # Try a few parameter sets — designed headshots should hit on the first one,
    # but the looser passes catch unusual crops.
    attempts = [
        dict(scaleFactor=1.1, minNeighbors=5, minSize=(80, 80)),
        dict(scaleFactor=1.05, minNeighbors=4, minSize=(60, 60)),
        dict(scaleFactor=1.2, minNeighbors=3, minSize=(40, 40)),
    ]
    for params in attempts:
        faces = cascade.detectMultiScale(gray, **params)
        if len(faces) > 0:
            faces = sorted(faces, key=lambda f: f[2] * f[3], reverse=True)
            return tuple(int(v) for v in faces[0])
    return None


def main():
    paths = [Path(p) for p in sys.argv[1:]]
    if not paths:
        print("usage: measure-faces.py <path> [<path> ...]", file=sys.stderr)
        sys.exit(2)

    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    cascade = cv2.CascadeClassifier(cascade_path)
    if cascade.empty():
        print(f"failed to load Haar cascade at {cascade_path}", file=sys.stderr)
        sys.exit(1)

    out = {}
    for path in paths:
        key = str(path)
        try:
            bgr = load_bgr(path)
            h, w = bgr.shape[:2]
            box = detect_largest_face(bgr, cascade)
            if box is None:
                out[key] = {"error": "no face"}
                print(f"[warn] no face detected in {path.name}", file=sys.stderr)
                continue
            x, y, fw, fh = box
            entry = {"x": x, "y": y, "w": fw, "h": fh, "imgW": w, "imgH": h}

            ab = alpha_info(path, (x, y, fw, fh))
            if ab is not None:
                entry["alphaTop"] = ab["top"]
                entry["alphaBottom"] = ab["bottom"]
                entry["alphaLeft"] = ab["left"]
                entry["alphaRight"] = ab["right"]
                if "headWidth" in ab:
                    entry["headWidth"] = ab["headWidth"]
                hw = ab.get("headWidth", "—")
                print(
                    f"[ok] {path.name}: face={fw}x{fh} at ({x},{y}) in {w}x{h}; "
                    f"alpha y=[{ab['top']},{ab['bottom']}] headWidth={hw}",
                    file=sys.stderr,
                )
            else:
                print(
                    f"[ok] {path.name}: face={fw}x{fh} at ({x},{y}) in {w}x{h}; no alpha",
                    file=sys.stderr,
                )

            out[key] = entry
        except Exception as e:
            out[key] = {"error": str(e)}
            print(f"[err] {path.name}: {e}", file=sys.stderr)

    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
