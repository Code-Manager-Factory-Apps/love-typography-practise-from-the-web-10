export const STAGE_WIDTH = 600;
export const STAGE_HEIGHT = 360;
export const DEFAULT_TRACE_RADIUS = 7;

/** Clamp a numeric value to [min, max], returning fallback when non-finite. */
export function clamp(value, min, max, fallback = min) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Map client pointer coordinates into logical 600x360 stage coordinates. */
export function toStagePoint(clientX, clientY, rect) {
  if (!rect || !rect.width || !rect.height) return { x: 0, y: 0 };
  const x = ((clientX - rect.left) / rect.width) * STAGE_WIDTH;
  const y = ((clientY - rect.top) / rect.height) * STAGE_HEIGHT;
  return {
    x: clamp(x, 0, STAGE_WIDTH, 0),
    y: clamp(y, 0, STAGE_HEIGHT, 0),
  };
}

/** Compute backing pixel dimensions and logical-to-physical scale for a DPR. */
export function backingMetrics(dpr = 1, width = STAGE_WIDTH, height = STAGE_HEIGHT) {
  const safeDpr = clamp(dpr, 1, 4, 1);
  return {
    dpr: safeDpr,
    width: Math.round(width * safeDpr),
    height: Math.round(height * safeDpr),
  };
}

/** Compute visual stroke width in logical stage pixels given CSS stage size. */
export function scaledStrokeWidth(baseLogicalWidth, rect, dpr = 1) {
  const base = clamp(baseLogicalWidth, 2, 40, 10);
  if (!rect || !rect.width) return base;
  const cssScale = STAGE_WIDTH / rect.width;
  const dprFactor = clamp(dpr, 1, 3, 1);
  // Keep physical touch ink legible on small 390px viewports without bloating logical mask
  const factor = clamp(Math.sqrt(cssScale) * (dprFactor > 1 ? 1 : 1), 0.85, 1.5, 1);
  return Math.round(base * factor * 10) / 10;
}

/** Pick a concise, traceable glyph or shaped phrase from a sample row. */
export function pickTraceText(row) {
  const raw = String(row?.phrase || row?.title || 'Aa').trim();
  if (!raw) return 'Aa';
  if (raw.length <= 14) return raw;
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return raw.slice(0, 14);
  let acc = words[0];
  for (let i = 1; i < words.length; i += 1) {
    if (`${acc} ${words[i]}`.length > 14) break;
    acc = `${acc} ${words[i]}`;
  }
  return acc;
}

/**
 * Use canvas text metrics to fit a sample glyph or shaped phrase onto the 600x360 stage.
 */
export function fitSampleText(ctx, row, family = 'serif') {
  const text = pickTraceText(row);
  const isArabic = row?.script === 'Arabic' || row?.engine === 'rtl';
  const dir = isArabic ? 'rtl' : 'ltr';
  const lang = isArabic ? 'ar' : 'en';
  const weight = isArabic ? 600 : 700;
  const maxWidth = STAGE_WIDTH - 96;
  const maxHeight = STAGE_HEIGHT - 88;
  const isSingle = Array.from(text).length <= 2;
  let fontSize = isSingle ? 190 : 124;

  let ascent = fontSize * 0.72;
  let descent = fontSize * 0.22;
  let textWidth = text.length * fontSize * 0.55;

  if (ctx && typeof ctx.measureText === 'function') {
    for (; fontSize >= 26; fontSize -= 2) {
      ctx.font = `${weight} ${fontSize}px "${family}", serif`;
      const m = ctx.measureText(text);
      const a = m.actualBoundingBoxAscent || fontSize * 0.72;
      const d = m.actualBoundingBoxDescent || fontSize * 0.22;
      const w = m.width || 0;
      if (w <= maxWidth && a + d <= maxHeight) {
        ascent = a;
        descent = d;
        textWidth = w;
        break;
      }
    }
  }

  const baselineY = Math.round((STAGE_HEIGHT + ascent - descent) / 2);
  const x = Math.round(STAGE_WIDTH / 2);
  const tilt = row?.engine === 'diagonal'
    ? clamp(row?.tilt ?? -12, -30, 30, -12)
    : clamp(row?.tilt ?? 0, -25, 25, 0);

  return {
    text,
    family,
    weight,
    fontSize,
    fontSpec: `${weight} ${fontSize}px "${family}", serif`,
    dir,
    lang,
    x,
    baselineY,
    ascent,
    descent,
    textWidth,
    tilt,
  };
}

/** Paint the fitted sample text onto a 2D canvas context at logical 600x360 coordinates. */
export function drawFittedText(ctx, layout, color = '#151513') {
  if (!ctx || !layout) return;
  ctx.save();
  if ('direction' in ctx) ctx.direction = layout.dir;
  ctx.font = layout.fontSpec;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (layout.tilt) {
    ctx.translate(layout.x, layout.baselineY);
    ctx.rotate((layout.tilt * Math.PI) / 180);
    ctx.fillText(layout.text, 0, 0);
  } else {
    ctx.fillText(layout.text, layout.x, layout.baselineY);
  }
  ctx.restore();
}

/** Rasterize a fitted sample into a binary Uint8Array(600*360) mask using an offscreen canvas. */
export function rasterizeTargetMask(canvas, row, family = 'serif') {
  const mask = new Uint8Array(STAGE_WIDTH * STAGE_HEIGHT);
  if (!canvas) return { mask, layout: fitSampleText(null, row, family), metrics: {} };
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) || canvas.getContext('2d');
  if (!ctx) return { mask, layout: fitSampleText(null, row, family), metrics: {} };

  ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  const layout = fitSampleText(ctx, row, family);
  drawFittedText(ctx, layout, '#000000');

  let metrics = {};
  if (typeof ctx.measureText === 'function') {
    ctx.font = layout.fontSpec;
    const cap = ctx.measureText('H');
    const xh = ctx.measureText('x');
    metrics = {
      capAscent: cap.actualBoundingBoxAscent || layout.fontSize * 0.71,
      xAscent: xh.actualBoundingBoxAscent || layout.fontSize * 0.5,
      ascent: layout.ascent,
      descent: layout.descent,
      baselineY: layout.baselineY,
    };
  }

  if (typeof ctx.getImageData === 'function') {
    const data = ctx.getImageData(0, 0, STAGE_WIDTH, STAGE_HEIGHT).data;
    for (let i = 0, p = 3; i < mask.length; i += 1, p += 4) {
      if (data[p] > 32) mask[i] = 1;
    }
  }
  return { mask, layout, metrics };
}

/** Paint a filled disk into a binary mask at (cx, cy) with radius r. */
function stampDisk(mask, width, height, cx, cy, r) {
  const r2 = r * r;
  const minX = Math.max(0, Math.floor(cx - r));
  const maxX = Math.min(width - 1, Math.ceil(cx + r));
  const minY = Math.max(0, Math.floor(cy - r));
  const maxY = Math.min(height - 1, Math.ceil(cy + r));
  for (let y = minY; y <= maxY; y += 1) {
    const dy = y - cy;
    const rowOff = y * width;
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= r2) mask[rowOff + x] = 1;
    }
  }
}

/** Rasterize an array of pointer strokes ([{ points: [{x, y}], radius? }]) into a binary mask. */
export function rasterizeStrokes(strokes, width = STAGE_WIDTH, height = STAGE_HEIGHT, defaultRadius = DEFAULT_TRACE_RADIUS) {
  const mask = new Uint8Array(width * height);
  if (!Array.isArray(strokes)) return mask;
  for (const stroke of strokes) {
    const pts = stroke?.points;
    if (!Array.isArray(pts) || pts.length === 0) continue;
    const r = clamp(stroke?.radius ?? defaultRadius, 1, 30, defaultRadius);
    if (pts.length === 1) {
      stampDisk(mask, width, height, pts[0].x, pts[0].y, r);
      continue;
    }
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, r * 0.4)));
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        stampDisk(mask, width, height, a.x + dx * t, a.y + dy * t, r);
      }
    }
  }
  return mask;
}

/**
 * Exact 2D Euclidean distance transform (Felzenszwalb & Huttenlocher) on a binary mask.
 * Returns Float32Array of Euclidean pixel distances to the nearest foreground (1) pixel.
 */
export function euclideanDistanceTransform(mask, width = STAGE_WIDTH, height = STAGE_HEIGHT) {
  const n = width * height;
  const INF = 1e12;
  const grid = new Float32Array(n);
  let hasForeground = false;
  for (let i = 0; i < n; i += 1) {
    if (mask[i]) {
      grid[i] = 0;
      hasForeground = true;
    } else {
      grid[i] = INF;
    }
  }
  if (!hasForeground) return grid;

  const size = Math.max(width, height);
  const v = new Int32Array(size);
  const z = new Float32Array(size + 1);
  const f = new Float32Array(size);
  const d = new Float32Array(size);

  const edt1d = (len) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q += 1) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k -= 1;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k += 1;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q += 1) {
      while (z[k + 1] < q) k += 1;
      const diff = q - v[k];
      d[q] = diff * diff + f[v[k]];
    }
  };

  // Columns
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) f[y] = grid[y * width + x];
    edt1d(height);
    for (let y = 0; y < height; y += 1) grid[y * width + x] = d[y];
  }

  // Rows
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) f[x] = grid[rowOff + x];
    edt1d(width);
    for (let x = 0; x < width; x += 1) grid[rowOff + x] = Math.sqrt(d[x]);
  }

  return grid;
}

/**
 * Score a user trace against a target mask with stroke tolerance.
 * Returns precision, coverage, score (0..100), pixel counts, and per-pixel overlay classes.
 * Overlay codes: 0 = none, 1 = matched, 2 = missed, 3 = stray.
 */
export function scoreTrace(
  targetMask,
  userMask,
  { width = STAGE_WIDTH, height = STAGE_HEIGHT, tolerance = 8, script = 'Latin' } = {},
) {
  const n = width * height;
  const overlay = new Uint8Array(n);
  let targetCount = 0;
  let userCount = 0;

  for (let i = 0; i < n; i += 1) {
    if (targetMask[i]) targetCount += 1;
    if (userMask[i]) userCount += 1;
  }

  if (userCount === 0) {
    for (let i = 0; i < n; i += 1) {
      if (targetMask[i]) overlay[i] = 2;
    }
    return {
      score: 0,
      precision: 0,
      coverage: 0,
      matchedCount: 0,
      missedCount: targetCount,
      strayCount: 0,
      targetCount,
      userCount: 0,
      empty: true,
      overlay,
      why: buildTraceWhy(0, 0, 0, targetCount, 0, script),
    };
  }

  const distToTarget = euclideanDistanceTransform(targetMask, width, height);
  const distToUser = euclideanDistanceTransform(userMask, width, height);

  let coveredTarget = 0;
  let missedCount = 0;
  let matchedCount = 0;
  let strayCount = 0;

  for (let i = 0; i < n; i += 1) {
    const inTarget = targetMask[i] === 1;
    const inUser = userMask[i] === 1;
    if (inTarget) {
      if (distToUser[i] <= tolerance) {
        coveredTarget += 1;
      } else {
        missedCount += 1;
        overlay[i] = 2; // missed
      }
    }
    if (inUser) {
      if (distToTarget[i] <= tolerance) {
        matchedCount += 1;
        overlay[i] = 1; // matched
      } else {
        strayCount += 1;
        overlay[i] = 3; // stray
      }
    }
  }

  const coverage = targetCount > 0 ? coveredTarget / targetCount : 0;
  const precision = userCount > 0 ? matchedCount / userCount : 0;
  const harmonic = (precision + coverage) > 0
    ? (2 * precision * coverage) / (precision + coverage)
    : 0;
  // Penalize low-precision scribbles strongly while rewarding partial accurate traces fairly
  const raw = harmonic * (0.35 + 0.65 * Math.min(1, precision / 0.85));
  const score = Math.round(clamp(raw * 100, 0, 100, 0));

  return {
    score,
    precision,
    coverage,
    matchedCount,
    missedCount,
    strayCount,
    targetCount,
    userCount,
    empty: false,
    overlay,
    why: buildTraceWhy(score, precision, coverage, missedCount, strayCount, script),
  };
}

function buildTraceWhy(score, precision, coverage, missedCount, strayCount, script) {
  const pPct = Math.round(precision * 100);
  const cPct = Math.round(coverage * 100);
  const principle = script === 'Arabic'
    ? 'Arabic letterforms balance baseline joins with consistent stroke rhythm and dot placement.'
    : 'Consistent stroke path and counter proportions define the letterform skeleton.';

  if (score === 0 && missedCount > 0 && strayCount === 0) {
    return `No trace marks recorded. Follow the target silhouette before submitting. Principle: ${principle}`;
  }
  if (score >= 85) {
    return `Strong trace: ${cPct}% coverage and ${pPct}% precision within tolerance. Principle: ${principle}`;
  }
  if (pPct < 45) {
    return `Too many stray marks (${pPct}% precision, ${cPct}% coverage). Stay closer to the letterform contour. Principle: ${principle}`;
  }
  if (cPct < 60) {
    return `Partial trace (${cPct}% coverage, ${pPct}% precision). Trace the remaining strokes shown in amber. Principle: ${principle}`;
  }
  return `Score ${score}% (${cPct}% coverage, ${pPct}% precision). Refine the amber missed and red stray edges. Principle: ${principle}`;
}

/** Paint a scoreTrace overlay array onto an RGBA canvas. */
export function renderOverlayToCanvas(canvas, overlay, width = STAGE_WIDTH, height = STAGE_HEIGHT) {
  if (!canvas || !overlay) return;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createImageData !== 'function') return;
  const img = ctx.createImageData(width, height);
  const data = img.data;
  for (let i = 0, p = 0; i < overlay.length; i += 1, p += 4) {
    const code = overlay[i];
    if (code === 1) {
      // Matched: teal
      data[p] = 13; data[p + 1] = 148; data[p + 2] = 136; data[p + 3] = 215;
    } else if (code === 2) {
      // Missed: amber
      data[p] = 217; data[p + 1] = 119; data[p + 2] = 6; data[p + 3] = 215;
    } else if (code === 3) {
      // Stray: crimson
      data[p] = 220; data[p + 1] = 38; data[p + 2] = 38; data[p + 3] = 215;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Analyze a binary target mask to extract bounding box, stem runs, and connected components.
 */
export function analyzeMask(mask, width = STAGE_WIDTH, height = STAGE_HEIGHT, metrics = {}) {
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let inkCount = 0;

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      if (mask[rowOff + x]) {
        inkCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (inkCount === 0) {
    return {
      inkCount: 0,
      bounds: null,
      stem: null,
      components: [],
      dots: [],
      baselineY: metrics.baselineY ?? Math.round(height * 0.62),
    };
  }

  // Estimate stem width from horizontal runs in the middle 40% of vertical bounds
  const bandTop = Math.round(minY + (maxY - minY) * 0.25);
  const bandBottom = Math.round(minY + (maxY - minY) * 0.75);
  const stemRuns = [];
  for (let y = bandTop; y <= bandBottom; y += 1) {
    const rowOff = y * width;
    let x = minX;
    while (x <= maxX) {
      if (mask[rowOff + x]) {
        const start = x;
        while (x <= maxX && mask[rowOff + x]) x += 1;
        const len = x - start;
        if (len >= 3 && len <= 64) {
          stemRuns.push({ y, start, end: x, width: len });
        }
      } else {
        x += 1;
      }
    }
  }
  stemRuns.sort((a, b) => a.width - b.width);
  let stem = null;
  if (stemRuns.length >= 4) {
    const medianRun = stemRuns[Math.floor(stemRuns.length * 0.35)];
    stem = {
      width: medianRun.width,
      leftX: medianRun.start,
      rightX: medianRun.end,
      y: medianRun.y,
    };
  }

  // Connected components (4-connected) to detect Arabic dots / isolated marks
  const visited = new Uint8Array(width * height);
  const components = [];
  const queue = new Int32Array(width * height);

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const startIdx = y * width + x;
      if (!mask[startIdx] || visited[startIdx]) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;
      let count = 0;
      let cMinX = x;
      let cMaxX = x;
      let cMinY = y;
      let cMaxY = y;
      let sumY = 0;

      while (head < tail) {
        const idx = queue[head++];
        const cy = Math.floor(idx / width);
        const cx = idx - cy * width;
        count += 1;
        sumY += cy;
        if (cx < cMinX) cMinX = cx;
        if (cx > cMaxX) cMaxX = cx;
        if (cy < cMinY) cMinY = cy;
        if (cy > cMaxY) cMaxY = cy;

        if (cx > 0 && mask[idx - 1] && !visited[idx - 1]) {
          visited[idx - 1] = 1; queue[tail++] = idx - 1;
        }
        if (cx + 1 < width && mask[idx + 1] && !visited[idx + 1]) {
          visited[idx + 1] = 1; queue[tail++] = idx + 1;
        }
        if (cy > 0 && mask[idx - width] && !visited[idx - width]) {
          visited[idx - width] = 1; queue[tail++] = idx - width;
        }
        if (cy + 1 < height && mask[idx + width] && !visited[idx + width]) {
          visited[idx + width] = 1; queue[tail++] = idx + width;
        }
      }

      components.push({
        area: count,
        minX: cMinX,
        maxX: cMaxX,
        minY: cMinY,
        maxY: cMaxY,
        centerY: Math.round(sumY / count),
        height: cMaxY - cMinY + 1,
        width: cMaxX - cMinX + 1,
      });
    }
  }

  components.sort((a, b) => b.area - a.area);
  const mainArea = components[0]?.area || inkCount;
  const baselineY = Math.round(metrics.baselineY ?? (minY + (maxY - minY) * 0.78));
  const dots = components.slice(1).filter((c) => (
    c.area >= 4
    && c.area <= mainArea * 0.16
    && c.height <= 32
    && c.width <= 42
    && Math.abs(c.centerY - baselineY) >= 8
  ));

  return {
    inkCount,
    bounds: { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
    stem,
    components,
    dots,
    baselineY,
  };
}

/**
 * Derive measurable calliper tasks from the rendered mask and text metrics.
 * Chooses only tasks that are genuinely measurable on the sample.
 */
export function deriveMeasureTasks(row, analysis, metrics = {}) {
  if (!analysis || !analysis.bounds || analysis.inkCount === 0) return [];
  const tasks = [];
  const text = String(row?.phrase || row?.title || '');
  const isArabic = row?.script === 'Arabic' || row?.engine === 'rtl';
  const { bounds, stem, dots, baselineY } = analysis;

  if (isArabic) {
    const ascenderHeight = Math.round(baselineY - bounds.minY);
    if (ascenderHeight >= 20) {
      const tol = Math.max(5, Math.round(ascenderHeight * 0.09));
      tasks.push({
        id: 'arabic-baseline',
        label: 'Arabic baseline to ascender',
        axis: 'y',
        script: 'Arabic',
        target: ascenderHeight,
        tolerance: tol,
        anchorA: baselineY,
        anchorB: bounds.minY,
        principle: 'Arabic ascenders (Alif, Lam) rise from a shared baseline to establish vertical rhythm.',
      });
    }
    if (dots.length > 0) {
      const dot = dots[0];
      const dotOffset = Math.round(Math.abs(baselineY - dot.centerY));
      if (dotOffset >= 8) {
        const tol = Math.max(5, Math.round(dotOffset * 0.15));
        tasks.push({
          id: 'arabic-dots',
          label: 'Arabic dot distance from baseline',
          axis: 'y',
          script: 'Arabic',
          target: dotOffset,
          tolerance: tol,
          anchorA: baselineY,
          anchorB: dot.centerY,
          principle: 'Nuqat (dots) sit at a controlled distance above or below the baseline to distinguish letterforms.',
        });
      }
    }
  } else {
    const hasUpper = /[A-Z]/.test(text);
    const hasLower = /[a-z]/.test(text);
    const capH = Math.round(metrics.capAscent || (baselineY - bounds.minY));
    const xH = Math.round(metrics.xAscent || capH * 0.7);

    if (hasUpper && capH >= 18) {
      const tol = Math.max(4, Math.round(capH * 0.08));
      tasks.push({
        id: 'cap-height',
        label: 'Cap height',
        axis: 'y',
        script: 'Latin',
        target: capH,
        tolerance: tol,
        anchorA: baselineY,
        anchorB: baselineY - capH,
        principle: 'Cap height measures from the baseline to the flat top of uppercase letters.',
      });
    }
    if (hasLower && xH >= 14) {
      const tol = Math.max(4, Math.round(xH * 0.09));
      tasks.push({
        id: 'x-height',
        label: 'x-height',
        axis: 'y',
        script: 'Latin',
        target: xH,
        tolerance: tol,
        anchorA: baselineY,
        anchorB: baselineY - xH,
        principle: 'A larger x-height increases open counters and legibility at small text sizes.',
      });
    }
    if (!hasUpper && !hasLower && bounds.height >= 18) {
      const tol = Math.max(4, Math.round(bounds.height * 0.09));
      tasks.push({
        id: 'cap-height',
        label: 'Glyph height',
        axis: 'y',
        script: 'Latin',
        target: bounds.height,
        tolerance: tol,
        anchorA: bounds.maxY,
        anchorB: bounds.minY,
        principle: 'Vertical proportion sets the visual weight and hierarchy of a display glyph.',
      });
    }
  }

  if (stem && stem.width >= 3) {
    const tol = Math.max(2, Math.round(stem.width * 0.22));
    tasks.push({
      id: 'stem-weight',
      label: 'Stem weight',
      axis: 'x',
      script: isArabic ? 'Arabic' : 'Latin',
      target: stem.width,
      tolerance: tol,
      anchorA: stem.leftX,
      anchorB: stem.rightX,
      principle: isArabic
        ? 'Stroke thickness and nib angle govern contrast across Arabic stems and bowls.'
        : 'Stem weight anchors the colour and contrast ratio of a typeface on the page.',
    });
  }

  if(!isArabic && metrics.contrast)tasks.push({
    id:'contrast-axis',label:'Contrast axis',axis:'angle',target:metrics.contrast.angle,
    tolerance:6,principle:'The stress axis joins the two thinnest opposing strokes of a round letter.'
  })
  return tasks;
}

/** Score a two-calliper measurement against a derived measure task. */
export function scoreMeasure(task, c1, c2) {
  if (!task) {
    return {
      score: 0,
      measured: 0,
      error: 0,
      withinTolerance: false,
      why: 'No measurable feature found for this sample.',
    };
  }
  if(task.axis==='angle'){
    const measured=Number(c2)
    const delta=Math.abs(measured-task.target)%180
    const error=Math.min(delta,180-delta)
    return {measured,error,withinTolerance:error<=task.tolerance,score:Math.max(0,100-3*error),
      why:`Your axis is ${measured}°. The estimated axis is ${task.target}°. ${task.principle}`}
  }
  const measured = Math.round(Math.abs(Number(c2) - Number(c1)));
  const error = Math.abs(measured - task.target);
  const tol = Math.max(1, task.tolerance);
  const withinTolerance = error <= tol;

  let score;
  if (error <= tol * 0.35) {
    score = 100;
  } else if (withinTolerance) {
    score = Math.round(100 - ((error - tol * 0.35) / (tol * 0.65)) * 12);
  } else {
    const maxErr = Math.max(tol * 4, task.target * 0.65, 24);
    const excess = Math.min(1, (error - tol) / Math.max(1, maxErr - tol));
    score = Math.round(clamp(85 * (1 - excess), 0, 85, 0));
  }

  const status = withinTolerance ? 'Within tolerance' : 'Off target';
  const why = `${status} for ${task.label}: measured ${measured}px vs target ${task.target}px (±${tol}px). Principle: ${task.principle}`;
  return {
    score,
    measured,
    error,
    withinTolerance,
    target: task.target,
    tolerance: tol,
    why,
  };
}
