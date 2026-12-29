import { describe, expect, it } from 'vitest';
import {
  createFixInitialState,
  createRebuildInitialState,
  createTypeInitialState,
  hasBrokenArabicRuns,
  hasReversedText,
  normalizeText,
  presetPosition,
  scoreFix,
  scoreRebuild,
  scoreType,
} from './scoring.js';

const latinRow = {
  id: 'latin-test-01',
  title: 'Swiss Poster Study',
  script: 'Latin',
  style: 'sans',
  phrase: 'Form follows function!',
  family: 'Space Grotesk',
  font: 'fonts/space-grotesk.ttf',
  engine: 'ltr',
  tilt: -6,
  align: 'left',
  preset: 'headline',
};

const arabicRow = {
  id: 'arabic-test-01',
  title: 'Naskh Manuscript Study',
  script: 'Arabic',
  style: 'نسخ',
  phrase: 'الْخَطُّ هَنْدَسَةٌ رُوحَانِيَّةٌ',
  family: 'Amiri',
  font: 'fonts/amiri.ttf',
  engine: 'rtl',
  tilt: 0,
  align: 'right',
  preset: 'headline',
};

describe('Fix scoring', () => {
  it('scores hierarchy, leading and pair spacing independently', () => {
    for(const change of [{hierarchy:1},{leading:1.9},{kerning:9}]){
      expect(scoreFix(latinRow,{tilt:-6,tracking:0,...change}).score).toBeLessThan(100);
    }
  });

  it('never starts already solved and keeps Arabic tracking at 0', () => {
    const latinInit = createFixInitialState(latinRow);
    const arabicInit = createFixInitialState(arabicRow);

    expect(scoreFix(latinRow, latinInit).score).toBeLessThan(85);
    expect(scoreFix(arabicRow, arabicInit).score).toBeLessThan(85);
    expect(arabicInit.tracking).toBe(0);
  });

  it('reaches 100 on exact repair and explains largest mismatch otherwise', () => {
    expect(scoreFix(latinRow, { tilt: -6, tracking: 0 }).score).toBe(100);
    expect(scoreFix(arabicRow, { tilt: 0, tracking: 0 }).score).toBe(100);

    const wrongTrack = scoreFix(latinRow, { tilt: -6, tracking: 10 });
    expect(wrongTrack.score).toBeLessThan(100);
    expect(wrongTrack.largestMismatch).toBe('tracking');

    const wrongTilt = scoreFix(latinRow, { tilt: 14, tracking: 0 });
    expect(wrongTilt.score).toBeLessThan(100);
    expect(wrongTilt.largestMismatch).toBe('tilt');
  });
});

describe('Rebuild scoring', () => {
  it('reaches 100 on exact reconstruction and penalizes every wrong dimension', () => {
    const pos = presetPosition(latinRow.preset, latinRow.engine);
    const exact = {
      engine: latinRow.engine,
      preset: latinRow.preset,
      family: latinRow.family,
      font: latinRow.font,
      tilt: latinRow.tilt,
      x: pos.x,
      y: pos.y,
    };

    expect(scoreRebuild(latinRow, exact).score).toBe(100);
    expect(scoreRebuild(latinRow, createRebuildInitialState(latinRow)).score).toBeLessThan(100);

    const wrongEngine = scoreRebuild(latinRow, { ...exact, engine: 'diagonal' });
    expect(wrongEngine.score).toBeLessThan(100);
    expect(wrongEngine.largestMismatch).toBe('engine');

    const wrongPreset = scoreRebuild(latinRow, { ...exact, preset: 'caption' });
    expect(wrongPreset.score).toBeLessThan(100);
    expect(wrongPreset.largestMismatch).toBe('preset');

    const wrongFace = scoreRebuild(latinRow, { ...exact, family: 'Inter', font: 'fonts/inter.ttf' });
    expect(wrongFace.score).toBeLessThan(100);
    expect(wrongFace.largestMismatch).toBe('face');

    const wrongPosition = scoreRebuild(latinRow, { ...exact, x: 140, y: 80 });
    expect(wrongPosition.score).toBeLessThan(100);
    expect(wrongPosition.largestMismatch).toBe('position');

    const wrongTilt = scoreRebuild(latinRow, { ...exact, tilt: 18 });
    expect(wrongTilt.score).toBeLessThan(100);
    expect(wrongTilt.largestMismatch).toBe('tilt');
  });
});

describe('Type it scoring', () => {
  it('reaches 100 for exact Latin and Arabic including NFC and pasted directional controls', () => {
    const latinExact = {
      text: 'Form follows function!',
      align: 'left',
      family: 'Space Grotesk',
      font: 'fonts/space-grotesk.ttf',
      tracking: 0,
      dir: 'ltr',
    };
    expect(scoreType(latinRow, latinExact).score).toBe(100);

    const pastedArabic = `\u200F\u2067${arabicRow.phrase.normalize('NFD')}\u2069\u200E`;
    expect(normalizeText(pastedArabic)).toBe(arabicRow.phrase.normalize('NFC'));

    const arabicExact = {
      text: pastedArabic,
      align: 'right',
      family: 'Amiri',
      font: 'fonts/amiri.ttf',
      tracking: 0,
      dir: 'rtl',
    };
    expect(scoreType(arabicRow, arabicExact).score).toBe(100);
    expect(scoreType(arabicRow, createTypeInitialState(arabicRow)).score).toBeLessThan(100);
  });

  it('penalizes casing, punctuation, alignment, face, reversed strings, and broken Arabic runs', () => {
    const base = {
      text: latinRow.phrase,
      align: latinRow.align,
      family: latinRow.family,
      font: latinRow.font,
      tracking: 0,
      dir: 'ltr',
    };

    expect(scoreType(latinRow, { ...base, text: 'form follows function!' }).score).toBeLessThan(100);
    expect(scoreType(latinRow, { ...base, text: 'Form follows function' }).score).toBeLessThan(100);
    expect(scoreType(latinRow, { ...base, align: 'center' }).score).toBeLessThan(100);
    expect(scoreType(latinRow, { ...base, family: 'Inter', font: 'fonts/inter.ttf' }).score).toBeLessThan(100);

    const reversedArabic = Array.from(arabicRow.phrase).reverse().join('');
    expect(hasReversedText(reversedArabic, arabicRow.phrase)).toBe(true);
    const revResult = scoreType(arabicRow, {
      text: reversedArabic,
      align: 'right',
      family: 'Amiri',
      font: 'fonts/amiri.ttf',
      tracking: 0,
      dir: 'rtl',
    });
    expect(revResult.score).toBeLessThan(50);
    expect(revResult.largestMismatch).toBe('reversed');

    const isolatedArabic = 'ا ل خ ط ه ن د س ة';
    expect(hasBrokenArabicRuns(isolatedArabic, arabicRow.phrase)).toBe(true);
    expect(hasBrokenArabicRuns('\uFE8D\uFEDF\uFEA7\uFEB8', arabicRow.phrase)).toBe(true);

    const trackedArabic = scoreType(arabicRow, {
      text: arabicRow.phrase,
      align: 'right',
      family: 'Amiri',
      font: 'fonts/amiri.ttf',
      tracking: 4,
      dir: 'rtl',
    });
    expect(trackedArabic.score).toBeLessThan(100);
  });
});
