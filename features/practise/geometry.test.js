import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  analyzeMask,
  backingMetrics,
  deriveMeasureTasks,
  rasterizeStrokes,
  scaledStrokeWidth,
  scoreMeasure,
  scoreTrace,
  toStagePoint,
} from './geometry.js';
import Pointer from './Pointer.jsx';
import * as SpecimenMod from '../../shared/Specimen.jsx';

vi.mock('../../shared/Specimen.jsx', async (original) => {
  const actual = await original();
  return {
    ...actual,
    ready: vi.fn().mockResolvedValue('TestFamily'),
  };
});

function makeRectMask(rects) {
  const mask = new Uint8Array(STAGE_WIDTH * STAGE_HEIGHT);
  for (const [x0, y0, x1, y1] of rects) {
    for (let y = Math.max(0, y0); y <= Math.min(STAGE_HEIGHT - 1, y1); y += 1) {
      for (let x = Math.max(0, x0); x <= Math.min(STAGE_WIDTH - 1, x1); x += 1) {
        mask[y * STAGE_WIDTH + x] = 1;
      }
    }
  }
  return mask;
}

describe('geometry & scoring', () => {
  it('scales pointer coordinates from 390px stage and computes DPR backing size', () => {
    const rect = { left: 20, top: 100, width: 350, height: 210 };
    expect(toStagePoint(20, 100, rect)).toEqual({ x: 0, y: 0 });
    expect(toStagePoint(195, 205, rect)).toEqual({ x: 300, y: 180 });
    expect(toStagePoint(999, -50, rect)).toEqual({ x: 600, y: 0 });

    expect(backingMetrics(2)).toEqual({ dpr: 2, width: 1200, height: 720 });
    expect(scaledStrokeWidth(14, rect, 2)).toBeGreaterThan(14);
  });

  it('scores empty, scribble, partial, and exact trace masks accurately', () => {
    // Target: a vertical stem + crossbar (like "T")
    const target = makeRectMask([
      [250, 90, 350, 108],
      [291, 108, 309, 250],
    ]);

    // 1. Empty
    const emptyRes = scoreTrace(target, new Uint8Array(STAGE_WIDTH * STAGE_HEIGHT), { tolerance: 8 });
    expect(emptyRes.score).toBe(0);
    expect(emptyRes.empty).toBe(true);
    expect(emptyRes.missedCount).toBe(emptyRes.targetCount);

    // 2. Scribble (huge box covering half the stage)
    const scribble = makeRectMask([[60, 40, 540, 320]]);
    const scribbleRes = scoreTrace(target, scribble, { tolerance: 8 });
    expect(scribbleRes.precision).toBeLessThan(0.2);
    expect(scribbleRes.score).toBeLessThan(25);
    expect(scribbleRes.strayCount).toBeGreaterThan(0);

    // 3. Partial (only the top crossbar)
    const partial = rasterizeStrokes([{ points: [{ x: 252, y: 99 }, { x: 348, y: 99 }], radius: 8 }]);
    const partialRes = scoreTrace(target, partial, { tolerance: 8 });
    expect(partialRes.precision).toBeGreaterThan(0.85);
    expect(partialRes.coverage).toBeGreaterThan(0.25);
    expect(partialRes.coverage).toBeLessThan(0.75);
    expect(partialRes.score).toBeGreaterThan(35);
    expect(partialRes.score).toBeLessThan(85);
    expect(partialRes.missedCount).toBeGreaterThan(0);

    // 4. Exact overlap
    const exactRes = scoreTrace(target, target, { tolerance: 8 });
    expect(exactRes.score).toBe(100);
    expect(exactRes.precision).toBe(1);
    expect(exactRes.coverage).toBe(1);
    expect(exactRes.missedCount).toBe(0);
    expect(exactRes.strayCount).toBe(0);
  });

  it('derives measurable tasks for Latin and Arabic masks and scores distance errors', () => {
    // Latin stem + cap
    const latinMask = makeRectMask([
      [270, 90, 286, 230],
      [286, 90, 340, 104],
    ]);
    const latinAnalysis = analyzeMask(latinMask, STAGE_WIDTH, STAGE_HEIGHT, { baselineY: 230 });
    const latinTasks = deriveMeasureTasks(
      { script: 'Latin', phrase: 'Hp' },
      latinAnalysis,
      { capAscent: 140, xAscent: 96, baselineY: 230 },
    );
    expect(latinTasks.map((t) => t.id)).toContain('cap-height');
    expect(latinTasks.map((t) => t.id)).toContain('x-height');
    expect(latinTasks.map((t) => t.id)).toContain('stem-weight');

    const capTask = latinTasks.find((t) => t.id === 'cap-height');
    expect(scoreMeasure(capTask, 90, 230).score).toBe(100);
    const badLatin = scoreMeasure(capTask, 100, 130);
    expect(badLatin.score).toBeLessThan(40);
    expect(badLatin.why).toContain('target');
    expect(badLatin.why).toContain('Principle');

    // Arabic body + detached dot
    const arabicMask = makeRectMask([
      [260, 110, 276, 220], // Alif / stem
      [260, 204, 350, 220], // baseline join
      [310, 250, 322, 262], // detached dot below baseline
    ]);
    const arabicAnalysis = analyzeMask(arabicMask, STAGE_WIDTH, STAGE_HEIGHT, { baselineY: 220 });
    expect(arabicAnalysis.dots.length).toBe(1);
    const arabicTasks = deriveMeasureTasks(
      { script: 'Arabic', engine: 'rtl', phrase: 'ب' },
      arabicAnalysis,
      { baselineY: 220 },
    );
    expect(arabicTasks.map((t) => t.id)).toContain('arabic-baseline');
    expect(arabicTasks.map((t) => t.id)).toContain('arabic-dots');

    const dotTask = arabicTasks.find((t) => t.id === 'arabic-dots');
    expect(scoreMeasure(dotTask, 220, 256).withinTolerance).toBe(true);
    expect(scoreMeasure(dotTask, 220, 330).withinTolerance).toBe(false);

    // Empty mask -> no measurable tasks
    expect(deriveMeasureTasks({ script: 'Latin', phrase: 'A' }, analyzeMask(new Uint8Array(STAGE_WIDTH * STAGE_HEIGHT)))).toEqual([]);
  });
});

describe('Pointer component', () => {
  let root;
  const latinRow = {
    id: 'lat-1',
    title: 'Garamond Specimen',
    family: 'EB Garamond',
    font: 'fonts/eb-garamond.ttf',
    script: 'Latin',
    style: 'serif',
    phrase: 'Hg',
    image: 'images/lat-1.webp',
  };
  const arabicRow = {
    id: 'ar-1',
    title: 'Naskh Plate',
    family: 'Amiri',
    font: 'fonts/amiri.ttf',
    script: 'Arabic',
    engine: 'rtl',
    style: 'نسخ',
    phrase: 'بيان',
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('devicePixelRatio', 2);
    SpecimenMod.ready.mockResolvedValue('TestFamily');
    document.body.innerHTML = '<div id="root" style="width:390px"></div>';
    root = createRoot(document.querySelector('#root'));

    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      clearRect: vi.fn(),
      strokeRect: vi.fn(),
      setLineDash: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillText: vi.fn(),
      measureText: (txt) => ({
        width: (txt || '').length * 40,
        actualBoundingBoxAscent: txt === 'x' ? 76 : 112,
        actualBoundingBoxDescent: 24,
      }),
      getImageData: () => {
        const data = new Uint8ClampedArray(STAGE_WIDTH * STAGE_HEIGHT * 4);
        // Paint a synthetic glyph block + Arabic dot in alpha channel
        for (let y = 100; y <= 212; y += 1) {
          for (let x = 270; x <= 286; x += 1) {
            data[(y * STAGE_WIDTH + x) * 4 + 3] = 255;
          }
        }
        for (let y = 240; y <= 252; y += 1) {
          for (let x = 310; x <= 322; x += 1) {
            data[(y * STAGE_WIDTH + x) * 4 + 3] = 255;
          }
        }
        return { data };
      },
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 358, height: 214.8,
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('handles pointer capture, cancellation without losing marks, undo, clear, and grading in trace mode', async () => {
    const onGrade = vi.fn();
    await act(async () => {
      root.render(React.createElement(Pointer, { row: latinRow, technique: 'trace', onGrade }));
    });

    const inkCanvas = document.querySelector('.wb-pointer__canvas--ink');
    inkCanvas.setPointerCapture = vi.fn();
    inkCanvas.hasPointerCapture = vi.fn().mockReturnValue(true);
    inkCanvas.releasePointerCapture = vi.fn();

    // Stroke 1 ends via pointercancel (must not lose marks!)
    const dispatchPtr = (el, type, props) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(ev, { pointerId: 1, pointerType: 'touch', button: 0, ...props });
      el.dispatchEvent(ev);
    };

    await act(async () => {
      dispatchPtr(inkCanvas, 'pointerdown', { clientX: 165, clientY: 70 });
      dispatchPtr(inkCanvas, 'pointermove', { clientX: 165, clientY: 120 });
      dispatchPtr(inkCanvas, 'pointercancel', { clientX: 165, clientY: 120 });
    });

    expect(inkCanvas.setPointerCapture).toHaveBeenCalledWith(1);
    expect(inkCanvas.releasePointerCapture).toHaveBeenCalledWith(1);

    const undoBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Undo');
    expect(undoBtn.disabled).toBe(false);

    // Stroke 2 released outside stage
    await act(async () => {
      dispatchPtr(inkCanvas, 'pointerdown', { clientX: 165, clientY: 80 });
      dispatchPtr(inkCanvas, 'pointermove', { clientX: 165, clientY: 140 });
      dispatchPtr(inkCanvas, 'pointerup', { clientX: 500, clientY: 400 });
    });

    // Submit trace
    const submitBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Check trace');
    await act(async () => { submitBtn.click(); });

    expect(onGrade).toHaveBeenCalledTimes(1);
    expect(onGrade.mock.calls[0][0].score).toBeGreaterThanOrEqual(0);
    expect(document.querySelector('.wb-pointer__legend')).toBeTruthy();
    expect(document.querySelector('.wb-pointer__why').textContent).toContain('Principle');

    // Undo and Clear
    await act(async () => { undoBtn.click(); });
    const clearBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Clear');
    await act(async () => { clearBtn.click(); });
    expect(undoBtn.disabled).toBe(true);
  });

  it('measures axis orientation modulo half a turn', () => {
    const task = {axis:'angle',target:-88,tolerance:6,principle:'Stress'};
    expect(scoreMeasure(task,0,89).error).toBe(3);
    expect(scoreMeasure(task,0,-88).score).toBe(100);
  });

  it('supports independent callipers, keyboard nudges, and both Latin and Arabic measure feedback', async () => {
    const onGrade = vi.fn();
    await act(async () => {
      root.render(React.createElement(Pointer, { row: arabicRow, technique: 'measure', onGrade }));
    });

    const sliders = document.querySelectorAll('[role="slider"]');
    expect(sliders.length).toBe(2);
    const beforeVal = Number(sliders[0].getAttribute('aria-valuenow'));

    await act(async () => {
      sliders[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
    });
    expect(Number(sliders[0].getAttribute('aria-valuenow'))).toBe(beforeVal + 10);

    const submitBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Check measurement');
    await act(async () => { submitBtn.click(); });

    expect(onGrade).toHaveBeenCalledTimes(1);
    const whyText = document.querySelector('.wb-pointer__why').textContent;
    expect(whyText).toContain('target');
    expect(whyText).toContain('Principle');
    expect(SpecimenMod.ready).toHaveBeenCalled();
  });
});
