// Document photo quality gate + xerox-ready enhancement (Bhaudip 2026-12-27).
// Runs fully on-device: blur / dark / glare / cropped-edge photos are
// REJECTED with a clear retake message; good photos are auto-cropped to the
// document, contrast-enhanced, sharpened and padded on white so the saved
// PDF prints/xeroxes cleanly. No calculation or data change.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Pure pixel analysis (exported for tests). data = RGBA Uint8ClampedArray.
export function analyzeDocumentPixels(data, w, h) {
  const gray = new Float32Array(w * h);
  let sum = 0; let clippedWhite = 0; let clippedBlack = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = g; sum += g;
    if (g > 248) clippedWhite += 1;
    if (g < 12) clippedBlack += 1;
  }
  const n = w * h;
  const mean = sum / n;
  let varSum = 0;
  for (let p = 0; p < n; p += 1) varSum += (gray[p] - mean) ** 2;
  const std = Math.sqrt(varSum / n);

  // Laplacian variance = sharpness. Sharp text >> blurry photo.
  let lapSum = 0; let lapSq = 0; let lapN = 0; let edgeCount = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = y * w + x;
      const lap = 4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - w] - gray[p + w];
      lapSum += lap; lapSq += lap * lap; lapN += 1;
      if (Math.abs(gray[p] - gray[p - 1]) > 28 || Math.abs(gray[p] - gray[p - w]) > 28) edgeCount += 1;
    }
  }
  const lapMean = lapN ? lapSum / lapN : 0;
  const lapVar = lapN ? lapSq / lapN - lapMean * lapMean : 0;
  const edgeDensity = lapN ? edgeCount / lapN : 0;

  // Content bounding box: pixels clearly different from the border colour
  // (table/background), sampled from the four corners.
  const corner = (x, y) => gray[y * w + x];
  const bg = (corner(2, 2) + corner(w - 3, 2) + corner(2, h - 3) + corner(w - 3, h - 3)) / 4;
  let minX = w; let minY = h; let maxX = -1; let maxY = -1; let content = 0;
  const rowHits = new Uint32Array(h); const colHits = new Uint32Array(w);
  // On a dark textured background (granite table, real RC 2026-12-28) light
  // speckles differ from the corner colour by >34 everywhere, making the
  // whole frame "content" (coverage 1.0, no auto-crop, false cropped
  // error). Light document paper differs by far more, so use a stronger
  // threshold there; on a light table keep 34 so pale paper still counts.
  const contentThr = bg < 120 ? 64 : 34;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (Math.abs(gray[y * w + x] - bg) > contentThr) {
        content += 1; rowHits[y] += 1; colHits[x] += 1;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  // Robust bbox: ignore stray rows/cols with almost no content (shadows/noise).
  const rowMin = Math.max(2, w * 0.06); const colMin = Math.max(2, h * 0.06);
  let rMinY = 0; while (rMinY < h && rowHits[rMinY] < rowMin) rMinY += 1;
  let rMaxY = h - 1; while (rMaxY > 0 && rowHits[rMaxY] < rowMin) rMaxY -= 1;
  let rMinX = 0; while (rMinX < w && colHits[rMinX] < colMin) rMinX += 1;
  let rMaxX = w - 1; while (rMaxX > 0 && colHits[rMaxX] < colMin) rMaxX -= 1;
  const bbox = (rMaxX > rMinX && rMaxY > rMinY)
    ? { x: rMinX / w, y: rMinY / h, w: (rMaxX - rMinX + 1) / w, h: (rMaxY - rMinY + 1) / h }
    : { x: 0, y: 0, w: 1, h: 1 };
  const coverage = bbox.w * bbox.h;

  // Brightness/glare of the document region itself. Whole-frame mean is
  // dragged down by a dark table (or up by a white table) when the card
  // is photographed with margins, falsely rejecting a readable document.
  let bboxMean = mean; let bboxStd = std; let bboxWhiteClip = clippedWhite / n;
  if (rMaxX > rMinX && rMaxY > rMinY) {
    let s = 0; let sq = 0; let wc = 0; let cnt = 0;
    for (let y = rMinY; y <= rMaxY; y += 1) {
      for (let x = rMinX; x <= rMaxX; x += 1) {
        const g = gray[y * w + x];
        s += g; sq += g * g; if (g > 248) wc += 1; cnt += 1;
      }
    }
    bboxMean = s / cnt;
    bboxStd = Math.sqrt(Math.max(0, sq / cnt - bboxMean * bboxMean));
    bboxWhiteClip = wc / cnt;
  }

  // Cropped check per frame edge. A dark strip alone is NOT cropped text:
  // a full card photographed on a dark table has dark margin on every side
  // (real RC photos 2026-12-27 were falsely rejected that way). A side is
  // cut only when document paper (pixels unlike the corner background)
  // itself reaches the frame edge, or the corners are light paper and dark
  // text is sliced by the edge. Rotated cards: bbox may touch one side at
  // a corner while the card is fully inside — rejection needs >= 3 sides.
  const strip = Math.max(2, Math.round(Math.min(w, h) * 0.012));
  const sideStats = (coords) => {
    let dark = 0; let paper = 0; let light = 0;
    for (const [x, y] of coords) {
      const g = gray[y * w + x];
      if (g < mean - 45) dark += 1;
      if (Math.abs(g - bg) > 34) paper += 1;
      if (g > 120) light += 1;
    }
    return {
      darkRatio: dark / coords.length,
      paperRatio: paper / coords.length,
      lightRatio: light / coords.length,
    };
  };
  const top = []; const bottom = []; const left = []; const right = [];
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < strip; y += 1) { top.push([x, y]); bottom.push([x, h - 1 - y]); }
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < strip; x += 1) { left.push([x, y]); right.push([w - 1 - x, y]); }
  }
  // A side is cut only when LIGHT document paper itself reaches the frame
  // edge with text. Dark granite/table texture also differs from the
  // corner colour (paperRatio up to 0.47 on a fully-visible RC,
  // 2026-12-28) but is not light paper (lightRatio <= 0.08), while a
  // genuinely cropped card has lightRatio >= 0.6 on cut sides.
  const isCut = (s, bboxAtEdge) => (
    (bboxAtEdge && s.lightRatio > 0.28 && s.darkRatio > 0.02)
    || (bg > 150 && s.darkRatio > 0.10)
  );
  const cutSides = [
    isCut(sideStats(top), bbox.y < 0.015),
    isCut(sideStats(bottom), bbox.y + bbox.h > 0.985),
    isCut(sideStats(left), bbox.x < 0.015),
    isCut(sideStats(right), bbox.x + bbox.w > 0.985),
  ].filter(Boolean).length;

  // How much text/edge content lies OUTSIDE the crop bbox (expanded by a
  // safety margin). A correct document bbox contains nearly all of it
  // (real photos: 0.00–0.10, granite texture included). A bbox that has
  // collapsed onto one strip of the document (Aadhaar front/back saved
  // as only the bottom strip, 2026-12-28) leaves most text outside
  // (~0.65–0.78). safeCropRect() uses this to refuse such a crop and
  // keep the full photo — document content must never be lost.
  const padX = w * 0.04; const padY = h * 0.04;
  const inX0 = bbox.x * w - padX; const inX1 = (bbox.x + bbox.w) * w + padX;
  const inY0 = bbox.y * h - padY; const inY1 = (bbox.y + bbox.h) * h + padY;
  let edgeTotal = 0; let edgeInside = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = y * w + x;
      if (Math.abs(gray[p] - gray[p - 1]) > 28 || Math.abs(gray[p] - gray[p - w]) > 28) {
        edgeTotal += 1;
        if (x >= inX0 && x <= inX1 && y >= inY0 && y <= inY1) edgeInside += 1;
      }
    }
  }
  const edgeOutsideRatio = edgeTotal ? 1 - edgeInside / edgeTotal : 0;

  return {
    mean, std, lapVar, edgeDensity, bbox, coverage, cutSides, edgeOutsideRatio,
    bboxMean, bboxStd, bboxWhiteClip,
    whiteClip: clippedWhite / n, blackClip: clippedBlack / n, contentRatio: content / n,
  };
}

// Returns null when acceptable, else a user-facing retake reason.
export function documentQualityError(stats, origW, origH, label) {
  const name = label || 'Document';
  // Dimension gate only for thumbnail-tiny images. A readable
  // landscape/gallery photo must never be rejected for size alone —
  // Bhaudip 2026-12-28: if the RC is visible and text readable, no error.
  // (His gallery RC is 577px on the short side; the old 650 gate rejected
  // it.) Readability is decided by the sharpness/edge/contrast/coverage/
  // crop checks below, not by pixel dimensions.
  if (Math.min(origW, origH) < 180 || Math.max(origW, origH) < 320) {
    return `❌ ${name} photo is too small / taken from too far (photo ${origW}×${origH}). Come closer, fill the frame with the full document, and retake. Photo not uploaded.`;
  }
  // Dark/glare judged on the document region, not the table around it.
  const docMean = stats.bboxMean ?? stats.mean;
  const docStd = stats.bboxStd ?? stats.std;
  const docWhite = stats.bboxWhiteClip ?? stats.whiteClip;
  if (docMean < 52) return `❌ ${name} photo is too dark — text will not read in xerox. Take it in bright light (no shadow) and retake. Photo not uploaded.`;
  if (docWhite > 0.55 && docStd < 42) return `❌ ${name} photo has too much glare / is washed out. Tilt the document slightly, avoid flash reflection, and retake. Photo not uploaded.`;
  // Coverage (how much of the frame the document fills) NEVER rejects.
  // Bhaudip's rule, repeated 2026-12-28 after a readable Aadhaar back in
  // its sleeve on paper was rejected as "too small in the photo": document
  // fully visible + text readable = no error. Margins are handled by
  // auto-crop + upscale below. A document genuinely too far to read fails
  // the sharpness / edge / contrast readability gates below instead.
  if (stats.std < 24 || stats.edgeDensity < 0.012) return `❌ ${name} photo is not clear — no readable text found. Keep the full document straight in frame, in good light, and retake. Photo not uploaded.`;
  if (stats.lapVar < 85) return `❌ ${name} photo is blurry. Hold the phone steady, tap on the document to focus, keep it straight and close, and retake. Photo not uploaded.`;
  if (stats.cutSides >= 3) return `❌ ${name} looks cropped — edges/text are cut off. Keep the FULL document inside the frame with a small margin on all sides, and retake. Photo not uploaded.`;
  return null;
}

// Decide the auto-crop rectangle. SAFETY FIRST (Bhaudip 2026-12-28,
// Aadhaar front/back saved as only the bottom strip): a crop is applied
// only when the bbox plausibly IS the whole document. Any doubt — strip
// aspect, tiny area, or text/edge content outside the bbox — keeps the
// FULL photo. A full photo with margins in the PDF is always better
// than a cropped-away document.
export function safeCropRect(stats, W, H) {
  const full = { sx: 0, sy: 0, sw: W, sh: H, cropped: false };
  const { bbox, coverage } = stats || {};
  if (!bbox || !(coverage > 0.01 && coverage < 0.93)) return full;
  const aspect = (bbox.w * W) / Math.max(1, bbox.h * H);
  if (aspect > 3.4 || aspect < 0.29) return full; // strip, not a document
  if (bbox.w < 0.3 || bbox.h < 0.12 || coverage < 0.06) return full;
  if ((stats.edgeOutsideRatio ?? 0) > 0.18) return full; // text outside bbox
  const mx = W * 0.035; const my = H * 0.035; // generous safety margin
  const sx = clamp(bbox.x * W - mx, 0, W - 10);
  const sy = clamp(bbox.y * H - my, 0, H - 10);
  const sw = clamp(bbox.w * W + mx * 2, 10, W - sx);
  const sh = clamp(bbox.h * H + my * 2, 10, H - sy);
  return { sx, sy, sw, sh, cropped: sw < W * 0.98 || sh < H * 0.98 };
}

function sharpen(ctx, w, h, amount = 0.55) {
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const out = img.data;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = (y * w + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const centre = src[p + c];
        const blur = (src[p - 4 + c] + src[p + 4 + c] + src[p - w * 4 + c] + src[p + w * 4 + c]) / 4;
        out[p + c] = clamp(centre + amount * (centre - blur), 0, 255);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

// file -> { dataUrl, cropped } or throws Error with retake message.
export async function processDocumentImage(file, label) {
  if (!file || !file.type?.startsWith('image/')) throw new Error('Please choose an image photo.');
  const url = URL.createObjectURL(file);
  let bitmap = null;
  try {
    // Decode with EXIF orientation applied so width/height, analysis and
    // the crop source-rectangle all use the same oriented pixels.
    // Mixing stored (unrotated) dimensions with an oriented draw can
    // select a strip of the photo instead of the document.
    let img = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      img = bitmap;
    } catch { bitmap = null; }
    if (!img) {
      img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('❌ Could not read this photo. Please retake / choose another photo.'));
        i.src = url;
      });
    }
    const W = img.naturalWidth || img.width; const H = img.naturalHeight || img.height;

    // Analyse on a downscaled copy (fast, stable thresholds).
    const aScale = Math.min(1, 800 / Math.max(W, H));
    const aw = Math.max(2, Math.round(W * aScale)); const ah = Math.max(2, Math.round(H * aScale));
    const ac = document.createElement('canvas'); ac.width = aw; ac.height = ah;
    const actx = ac.getContext('2d', { willReadFrequently: true });
    actx.drawImage(img, 0, 0, aw, ah);
    const stats = analyzeDocumentPixels(actx.getImageData(0, 0, aw, ah).data, aw, ah);
    const err = documentQualityError(stats, W, H, label);
    if (err) throw new Error(err);

    // Auto-crop to the document only when the bbox provably contains it
    // (safeCropRect); otherwise keep the full photo, never a strip.
    const { sx, sy, sw, sh, cropped } = safeCropRect(stats, W, H);

    // Xerox-ready output: up to 2000px long side. Small-but-readable
    // gallery photos upscale to that size too (sharpening below keeps text
    // usable); the size/quality loop still caps the final file size.
    // Contrast/brightness lift, sharpen, white margin padding.
    let maxSide = 2000; let quality = 0.92; let dataUrl = '';
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const scale = clamp(maxSide / Math.max(sw, sh), 0.1, 4);
      const dw = Math.max(2, Math.round(sw * scale)); const dh = Math.max(2, Math.round(sh * scale));
      const pad = Math.round(Math.max(dw, dh) * 0.025);
      const c = document.createElement('canvas');
      c.width = dw + pad * 2; c.height = dh + pad * 2;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      try { ctx.filter = 'contrast(1.12) brightness(1.04) saturate(0.92)'; } catch {}
      ctx.drawImage(img, sx, sy, sw, sh, pad, pad, dw, dh);
      try { ctx.filter = 'none'; } catch {}
      sharpen(ctx, c.width, c.height);
      dataUrl = c.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 1900000) break;
      quality = Math.max(0.68, quality - 0.07); maxSide = Math.round(maxSide * 0.86);
    }
    return { dataUrl, cropped, stats };
  } finally {
    try { bitmap?.close?.(); } catch {}
    URL.revokeObjectURL(url);
  }
}
