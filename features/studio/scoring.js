const DIR_CONTROLS_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const ARABIC_PRESENTATION_RE = /[\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ARABIC_LETTER_RE = /[\u0621-\u064A\u0671-\u06D3]/;
const ARABIC_MARKS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const PUNCTUATION_RE = /[\p{P}\p{S}]/gu;

export const ENGINES = ['ltr', 'rtl', 'vertical', 'diagonal'];
export const PRESETS = ['headline', 'stack', 'caption'];
export const ALIGNS = ['left', 'center', 'right'];

export const FONT_POOL = {
  Latin: [
    { family: 'Inter', font: 'fonts/inter.ttf', style: 'sans' },
    { family: 'Space Grotesk', font: 'fonts/space-grotesk.ttf', style: 'sans' },
    { family: 'DM Sans', font: 'fonts/dm-sans.ttf', style: 'sans' },
    { family: 'Playfair Display', font: 'fonts/playfair-display.ttf', style: 'serif' },
    { family: 'EB Garamond', font: 'fonts/eb-garamond.ttf', style: 'serif' },
    { family: 'Libre Baskerville', font: 'fonts/libre-baskerville.ttf', style: 'serif' },
    { family: 'Fraunces', font: 'fonts/fraunces.ttf', style: 'display' },
    { family: 'Abril Fatface', font: 'fonts/abril-fatface.ttf', style: 'display' },
    { family: 'Bebas Neue', font: 'fonts/bebas-neue.ttf', style: 'display' },
    { family: 'Caveat', font: 'fonts/caveat.ttf', style: 'script' },
    { family: 'Dancing Script', font: 'fonts/dancing-script.ttf', style: 'script' },
    { family: 'JetBrains Mono', font: 'fonts/jetbrains-mono.ttf', style: 'sans' },
  ],
  Arabic: [
    { family: 'Amiri', font: 'fonts/amiri.ttf', style: 'نسخ' },
    { family: 'Scheherazade New', font: 'fonts/scheherazade-new.ttf', style: 'نسخ' },
    { family: 'Lateef', font: 'fonts/lateef.ttf', style: 'نسخ' },
    { family: 'Reem Kufi', font: 'fonts/reem-kufi.ttf', style: 'كوفي' },
    { family: 'Kufam', font: 'fonts/kufam.ttf', style: 'كوفي' },
    { family: 'Aref Ruqaa', font: 'fonts/aref-ruqaa.ttf', style: 'رقعة' },
    { family: 'Rakkas', font: 'fonts/rakkas.ttf', style: 'display' },
    { family: 'Lalezar', font: 'fonts/lalezar.ttf', style: 'display' },
    { family: 'Cairo', font: 'fonts/cairo.ttf', style: 'sans' },
    { family: 'IBM Plex Sans Arabic', font: 'fonts/ibm-plex-sans-arabic.ttf', style: 'sans' },
    { family: 'Tajawal', font: 'fonts/tajawal.ttf', style: 'sans' },
    { family: 'El Messiri', font: 'fonts/el-messiri.ttf', style: 'display' },
  ],
};

export function clamp(value, min, max, fallback = min) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function isArabicOrRtl(row) {
  return row?.script === 'Arabic' || row?.engine === 'rtl';
}

export function presetPosition(preset, engine) {
  if (engine === 'vertical') return { x: 300, y: 180 };
  if (preset === 'caption') return { x: 300, y: 278 };
  if (preset === 'stack') return { x: 300, y: 170 };
  return { x: 300, y: 180 };
}

function hashId(id) {
  const str = String(id || 'sample');
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normName(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function sameFace(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (a.font && b.font && a.font === b.font) return true;
  if (a.family && b.family && normName(a.family) === normName(b.family)) return true;
  return false;
}

export function getFontChoices(row, count = 6) {
  const script = row?.script === 'Arabic' ? 'Arabic' : 'Latin';
  const pool = FONT_POOL[script];
  const seed = hashId(row?.id);
  const target = row?.family || row?.font
    ? { family: row.family || row.font, font: row.font || null, style: row.style || '' }
    : pool[0];

  const distractors = pool.filter((entry) => !sameFace(entry, target));
  const picked = [target];
  for (let i = 0; i < distractors.length && picked.length < count; i += 1) {
    const idx = (seed + i * 5) % distractors.length;
    const candidate = distractors[idx];
    if (!picked.some((item) => sameFace(item, candidate))) {
      picked.push(candidate);
    }
  }
  // Deterministic rotation so target is not always index 0.
  const shift = seed % picked.length;
  return [...picked.slice(shift), ...picked.slice(0, shift)];
}

export function createFixInitialState(row) {
  const seed = hashId(row?.id);
  const targetTilt = clamp(row?.tilt, -45, 45, 0);
  const rtlOrArabic = isArabicOrRtl(row);

  // Calibrated tilt perturbation: 10..15 deg away from target, staying in [-45, 45].
  const magnitude = 10 + (seed % 6);
  const preferPositive = seed % 2 === 0;
  let tilt = preferPositive ? targetTilt + magnitude : targetTilt - magnitude;
  if (tilt > 45) tilt = targetTilt - magnitude;
  if (tilt < -45) tilt = targetTilt + magnitude;

  // Perturb Latin tracking visibly; never perturb Arabic/RTL tracking.
  const tracking = rtlOrArabic ? 0 : (seed % 3 === 0 ? -3.5 : 8 + (seed % 6));

  return {
    leading: 1.95, hierarchy: 1, kerning: rtlOrArabic ? 0 : 12,
    tilt: Math.round(tilt),
    tracking,
  };
}

export function scoreFix(row,state) {
  const base=scoreSpacing(row,state)
  const errors=[
    ['leading',1.3,Math.abs((state.leading??1.3)-1.3)*45],
    ['heading scale',1.6,Math.abs((state.hierarchy??1.6)-1.6)*45],
    ['AV kerning',0,isArabicOrRtl(row)?0:Math.abs(state.kerning??0)*2]
  ].sort((a,b)=>b[2]-a[2])
  const score=Math.max(0,Math.round(base.score-errors.reduce((sum,e)=>sum+e[2],0)))
  if(score===100)return {...base,why:'The line spacing, heading scale and letterforms match the reference.'}
  if(errors[0][2]>100-base.score)return {...base,score,largestMismatch:errors[0][0],why:'Adjust '+errors[0][0]+' toward '+errors[0][1]+' to restore the reference rhythm.'}
  return {...base,score}
}

function scoreSpacing(row, state) {
  const targetTilt = clamp(row?.tilt, -45, 45, 0);
  const rtlOrArabic = isArabicOrRtl(row);
  const currentTilt = clamp(state?.tilt, -45, 45, 0);
  const currentTracking = rtlOrArabic ? 0 : clamp(state?.tracking, -4, 24, 0);

  const tiltDiff = Math.abs(currentTilt - targetTilt);
  const trackDiff = rtlOrArabic ? 0 : Math.abs(currentTracking - 0);

  if (rtlOrArabic) {
    if (tiltDiff <= 0.5) {
      return {
        score: 100,
        largestMismatch: null,
        why: 'Exact repair — tilt matches the original specimen.',
        details: { tiltDiff, trackDiff: 0 },
      };
    }
    const score = Math.round(clamp(100 - tiltDiff * 4.5, 0, 99, 0));
    const dirHint = currentTilt > targetTilt ? 'counter-clockwise' : 'clockwise';
    return {
      score,
      largestMismatch: 'tilt',
      why: `Tilt is off by ${tiltDiff.toFixed(1).replace(/\.0$/, '')}° (currently ${currentTilt}°, target ${targetTilt}°). Rotate ${dirHint} to align.`,
      details: { tiltDiff, trackDiff: 0 },
    };
  }

  if (tiltDiff <= 0.5 && trackDiff <= 0.25) {
    return {
      score: 100,
      largestMismatch: null,
      why: 'Exact repair — tilt and letter-spacing match the original specimen.',
      details: { tiltDiff, trackDiff },
    };
  }

  const tiltPenalty = tiltDiff <= 0.5 ? 0 : Math.min(50, tiltDiff * 2.5);
  const trackPenalty = trackDiff <= 0.25 ? 0 : Math.min(50, trackDiff * 4.2);
  const rawScore = Math.round(clamp(100 - tiltPenalty - trackPenalty, 0, 99, 0));

  if (trackPenalty >= tiltPenalty) {
    const sign = currentTracking > 0 ? '+' : '';
    return {
      score: rawScore,
      largestMismatch: 'tracking',
      why: `Letter-spacing is off by ${trackDiff.toFixed(1).replace(/\.0$/, '')}px (currently ${sign}${currentTracking}px, target 0px).`,
      details: { tiltDiff, trackDiff },
    };
  }

  return {
    score: rawScore,
    largestMismatch: 'tilt',
    why: `Tilt is off by ${tiltDiff.toFixed(1).replace(/\.0$/, '')}° (currently ${currentTilt}°, target ${targetTilt}°).`,
    details: { tiltDiff, trackDiff },
  };
}

export function createRebuildInitialState(row) {
  const seed = hashId(row?.id);
  const targetEngine = ENGINES.includes(row?.engine) ? row.engine : 'ltr';
  const targetPreset = PRESETS.includes(row?.preset) ? row.preset : 'headline';
  const targetTilt = clamp(row?.tilt, -45, 45, 0);
  const targetPos = presetPosition(targetPreset, targetEngine);

  const otherEngines = ENGINES.filter((e) => e !== targetEngine);
  const engine = otherEngines[seed % otherEngines.length];

  const otherPresets = PRESETS.filter((p) => p !== targetPreset);
  const preset = otherPresets[seed % otherPresets.length];

  const choices = getFontChoices(row);
  const distractor = choices.find((c) => !sameFace(c, row)) || choices[0];

  const tiltOffset = targetTilt + 10 <= 45 ? targetTilt + 10 : targetTilt - 10;
  const x = targetPos.x >= 300 ? 220 : 380;
  const y = targetPos.y >= 180 ? 120 : 240;

  return {
    engine,
    preset,
    family: distractor.family,
    font: distractor.font,
    tilt: Math.round(tiltOffset),
    x,
    y,
  };
}

export function scoreRebuild(row, state) {
  const targetEngine = ENGINES.includes(row?.engine) ? row.engine : 'ltr';
  const targetPreset = PRESETS.includes(row?.preset) ? row.preset : 'headline';
  const targetTilt = clamp(row?.tilt, -45, 45, 0);
  const targetPos = presetPosition(targetPreset, targetEngine);
  const hasTargetFace = Boolean(row?.family || row?.font);

  const curEngine = state?.engine || 'ltr';
  const curPreset = state?.preset || 'headline';
  const curTilt = clamp(state?.tilt, -45, 45, 0);
  const curX = clamp(state?.x, 0, 600, 300);
  const curY = clamp(state?.y, 0, 360, 180);

  const engineMatch = curEngine === targetEngine;
  const presetMatch = curPreset === targetPreset;
  const faceMatch = hasTargetFace ? sameFace(state, row) : true;
  const dist = Math.hypot(curX - targetPos.x, curY - targetPos.y);
  const tiltDiff = Math.abs(curTilt - targetTilt);

  const engineLoss = engineMatch ? 0 : 25;
  const faceLoss = faceMatch ? 0 : 25;
  const presetLoss = presetMatch ? 0 : 20;
  const posLoss = dist <= 6 ? 0 : Math.min(18, ((dist - 6) / 114) * 18);
  const tiltLoss = tiltDiff <= 0.5 ? 0 : Math.min(12, ((tiltDiff - 0.5) / 29.5) * 12);

  const totalLoss = engineLoss + faceLoss + presetLoss + posLoss + tiltLoss;
  if (totalLoss === 0) {
    return {
      score: 100,
      largestMismatch: null,
      why: 'Exact reconstruction — direction engine, geometry, preset, and typeface all match.',
      details: { engineMatch, presetMatch, faceMatch, dist, tiltDiff },
    };
  }

  const score = Math.round(clamp(100 - totalLoss, 0, 99, 0));
  const mismatches = [
    {
      key: 'engine',
      loss: engineLoss,
      msg: `Direction engine is ${curEngine.toUpperCase()}, but this specimen uses ${targetEngine.toUpperCase()}.`,
    },
    {
      key: 'face',
      loss: faceLoss,
      msg: `Typeface is ${state?.family || 'unset'}, but this specimen uses ${row?.family || 'the original face'}.`,
    },
    {
      key: 'preset',
      loss: presetLoss,
      msg: `Preset is ${curPreset}, but this specimen is set as ${targetPreset}.`,
    },
    {
      key: 'position',
      loss: posLoss,
      msg: `Stage position is ${Math.round(dist)}px off target (${Math.round(curX)}, ${Math.round(curY)} vs ${targetPos.x}, ${targetPos.y}).`,
    },
    {
      key: 'tilt',
      loss: tiltLoss,
      msg: `Tilt is off by ${tiltDiff.toFixed(1).replace(/\.0$/, '')}° (currently ${curTilt}°, target ${targetTilt}°).`,
    },
  ].filter((m) => m.loss > 0).sort((a, b) => b.loss - a.loss);

  return {
    score,
    largestMismatch: mismatches[0]?.key || null,
    why: mismatches[0]?.msg || 'Adjust the composition to match the reference.',
    details: { engineMatch, presetMatch, faceMatch, dist, tiltDiff },
  };
}

export function normalizeText(text) {
  return String(text ?? '')
    .replace(DIR_CONTROLS_RE, '')
    .normalize('NFC')
    .trim();
}

export function hasReversedText(typed, target) {
  const a = Array.from(normalizeText(typed));
  const b = Array.from(normalizeText(target));
  if (a.length < 3 || a.length !== b.length) return false;
  return a.slice().reverse().join('').normalize('NFC') === b.join('');
}

export function hasBrokenArabicRuns(text, target) {
  const clean = normalizeText(text);
  if (!clean) return false;
  if (ARABIC_PRESENTATION_RE.test(clean)) return true;

  // Detect isolated single Arabic letters separated by spaces when target has joined words.
  const targetClean = normalizeText(target);
  const targetHasJoined = targetClean.split(/\s+/).some((w) => Array.from(w.replace(ARABIC_MARKS_RE, '')).length >= 2);
  if (!targetHasJoined) return false;

  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) return false;
  const singleLetterTokens = tokens.filter((t) => {
    const base = t.replace(ARABIC_MARKS_RE, '');
    return Array.from(base).length === 1 && ARABIC_LETTER_RE.test(base);
  });
  return singleLetterTokens.length >= Math.max(3, Math.ceil(tokens.length * 0.75));
}

function levenshtein(a, b) {
  const s = Array.from(a);
  const t = Array.from(b);
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function extractPunctuation(str) {
  return (str.match(PUNCTUATION_RE) || []).join('');
}

function stripPunctAndMarks(str) {
  return str.replace(PUNCTUATION_RE, '').replace(ARABIC_MARKS_RE, '').replace(/\s+/g, ' ').trim();
}

export function createTypeInitialState(row) {
  const rtl = isArabicOrRtl(row);
  const choices = getFontChoices(row);
  const distractor = choices.find((c) => !sameFace(c, row)) || choices[0];
  const targetAlign = ALIGNS.includes(row?.align) ? row.align : 'center';
  const wrongAlign = ALIGNS.find((a) => a !== targetAlign) || 'left';

  return {
    text: '',
    align: wrongAlign,
    family: distractor.family,
    font: distractor.font,
    tracking: 0,
    dir: rtl ? 'rtl' : 'ltr',
    lang: rtl ? 'ar' : 'en',
  };
}

export function scoreType(row, state) {
  const rtl = isArabicOrRtl(row);
  const targetText = normalizeText(row?.phrase || '');
  const typedText = normalizeText(state?.text || '');
  const targetAlign = ALIGNS.includes(row?.align) ? row.align : 'center';
  const curAlign = ALIGNS.includes(state?.align) ? state.align : 'center';
  const hasTargetFace = Boolean(row?.family || row?.font);
  const faceMatch = hasTargetFace ? sameFace(state, row) : true;
  const alignMatch = curAlign === targetAlign;
  const trackingVal = Number(state?.tracking ?? 0);
  const expectedDir = rtl ? 'rtl' : 'ltr';
  const dirValid = (state?.dir || expectedDir) === expectedDir;
  const trackingValid = !rtl || trackingVal === 0;
  const reversed = hasReversedText(typedText, targetText);
  const brokenArabic = rtl && hasBrokenArabicRuns(typedText, targetText);

  if (!typedText) {
    return {
      score: 0,
      largestMismatch: 'text',
      why: 'Type the sample phrase in the editor before submitting.',
      details: { textMatch: false, alignMatch, faceMatch, reversed: false, brokenArabic: false },
    };
  }

  let textScore = 0;
  let casingLoss = 0;
  let punctLoss = 0;
  let marksLoss = 0;
  let textLoss = 0;

  if (reversed || brokenArabic) {
    textLoss = 60;
  } else if (typedText === targetText) {
    textScore = 60;
  } else {
    const baseTyped = stripPunctAndMarks(typedText).toLowerCase();
    const baseTarget = stripPunctAndMarks(targetText).toLowerCase();
    const maxLen = Math.max(Array.from(baseTyped).length, Array.from(baseTarget).length, 1);
    const dist = levenshtein(baseTyped, baseTarget);
    const baseScore = Math.max(0, 40 * (1 - dist / maxLen));

    const typedNoPunct = typedText.replace(PUNCTUATION_RE, '').replace(/\s+/g, ' ').trim();
    const targetNoPunct = targetText.replace(PUNCTUATION_RE, '').replace(/\s+/g, ' ').trim();
    const casingOk = rtl || typedNoPunct === targetNoPunct || baseTyped !== baseTarget
      ? (rtl || typedNoPunct.replace(ARABIC_MARKS_RE, '') === targetNoPunct.replace(ARABIC_MARKS_RE, ''))
      : false;
    const punctOk = extractPunctuation(typedText) === extractPunctuation(targetText);
    const marksOk = !rtl || typedNoPunct === targetNoPunct;

    casingLoss = casingOk ? 0 : 10;
    punctLoss = punctOk ? 0 : 10;
    marksLoss = marksOk ? 0 : 8;

    textScore = Math.max(0, baseScore + (10 - casingLoss) + (10 - punctLoss) - (marksOk ? 0 : 4));
    textLoss = Math.max(1, 60 - textScore);
  }

  const alignLoss = alignMatch ? 0 : 20;
  const faceLoss = faceMatch ? 0 : 20;
  const rtlRuleLoss = (!dirValid ? 20 : 0) + (!trackingValid ? 20 : 0);

  const totalLoss = textLoss + alignLoss + faceLoss + rtlRuleLoss;
  if (totalLoss === 0) {
    return {
      score: 100,
      largestMismatch: null,
      why: rtl
        ? 'Exact typesetting — Arabic text, RTL direction, alignment, and typeface all match.'
        : 'Exact typesetting — text, casing, punctuation, alignment, and typeface all match.',
      details: { textMatch: true, alignMatch, faceMatch, reversed: false, brokenArabic: false },
    };
  }

  const score = Math.round(clamp(100 - totalLoss, 0, 99, 0));
  const mismatches = [];

  if (reversed) {
    mismatches.push({ key: 'reversed', loss: 60, msg: 'Text appears reversed — type in logical reading order (RTL is handled automatically).' });
  } else if (brokenArabic) {
    mismatches.push({ key: 'arabic-runs', loss: 60, msg: 'Arabic letters are disconnected or use presentation forms — type standard joined Arabic characters.' });
  } else if (textLoss > 0) {
    if (casingLoss >= textLoss * 0.5 && !rtl) {
      mismatches.push({ key: 'casing', loss: textLoss, msg: 'Letter casing differs from the sample (check uppercase and lowercase).' });
    } else if (punctLoss >= textLoss * 0.5) {
      mismatches.push({ key: 'punctuation', loss: textLoss, msg: 'Punctuation does not match the sample phrase.' });
    } else if (marksLoss > 0 && stripPunctAndMarks(typedText) === stripPunctAndMarks(targetText)) {
      mismatches.push({ key: 'marks', loss: textLoss, msg: 'Arabic diacritics or marks differ from the sample phrase.' });
    } else {
      mismatches.push({ key: 'text', loss: textLoss, msg: 'Typed text does not match the sample phrase.' });
    }
  }

  if (!dirValid) {
    mismatches.push({ key: 'dir', loss: 20, msg: 'Direction must be RTL for Arabic samples.' });
  }
  if (!trackingValid) {
    mismatches.push({ key: 'tracking', loss: 20, msg: 'Arabic/RTL text must not use letter-spacing (tracking must be 0px).' });
  }
  if (alignLoss > 0) {
    mismatches.push({ key: 'align', loss: alignLoss, msg: `Alignment is ${curAlign}, but the specimen uses ${targetAlign}.` });
  }
  if (faceLoss > 0) {
    mismatches.push({ key: 'face', loss: faceLoss, msg: `Typeface is ${state?.family || 'unset'}, but the specimen uses ${row?.family || 'the original face'}.` });
  }

  mismatches.sort((a, b) => b.loss - a.loss);
  return {
    score,
    largestMismatch: mismatches[0]?.key || null,
    why: mismatches[0]?.msg || 'Check text, alignment, and typeface.',
    details: { textMatch: typedText === targetText, alignMatch, faceMatch, reversed, brokenArabic },
  };
}
