import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultState, finish, importJSON, recordWeb, reset, storage, streak } from './storage';

const jsonFile = (text: string) => ({ size: new TextEncoder().encode(text).byteLength, text: async () => text }) as File;

describe('durable web practice history', () => {
  let values: Map<string, string>;
  beforeEach(() => {
    values = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => values.delete(key),
    });
    vi.useRealTimers();
    reset();
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('counts only positive scores and preserves Arabic board direction', () => {
    recordWeb('gf-amiri', 'identify', 0);
    expect(streak(storage.read())).toBe(0);
    recordWeb('gf-amiri', 'compare', 100, 'خط');
    expect(storage.read().boards[0].design).toMatchObject({font:'Amiri',align:'right',engine:'rtl'});
    expect(streak(storage.read())).toBe(1);
  });

  it('records a best score, submitted flag, local day, and survives storage reload', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 29, 12));
    recordWeb('sample-01', 'identify', 75);
    recordWeb('sample-01', 'identify', 50);
    expect(storage.read().results['web:sample-01:identify']).toEqual({ drill: 75, quiz: 100 });
    expect(storage.read().days).toEqual(['2026-12-29']);
    expect(streak(storage.read())).toBe(1);
    expect(storage.read()).toEqual(JSON.parse(values.get('typolab.v1')!));
  });

  it('accepts old v1 JSON and round trips new web results and contextual boards', async () => {
    const old = { ...defaultState(), results: { anatomy: { drill: 80, quiz: 90 } } };
    await importJSON(jsonFile(JSON.stringify(old)));
    expect(storage.read().results.anatomy).toEqual({ drill: 80, quiz: 90 });
    recordWeb('arabic-plate', 'compare', 100, 'The calligraphic stroke rhythm remains consistent.');
    const saved = storage.read();
    expect(saved.boards).toHaveLength(1);
    expect(saved.boards[0].design.context).toContain('arabic-plate');
    expect(saved.boards[0].design.text).toBe('The calligraphic stroke rhythm remains consistent.');
    await importJSON(jsonFile(JSON.stringify(saved)));
    expect(storage.read()).toEqual(saved);
  });

  it('requires a meaningful comparison line and adds one board for each submission', () => {
    expect(() => recordWeb('sample-02', 'compare', 100, '   ')).toThrow(/meaningful line/);
    recordWeb('sample-02', 'compare', 40, 'Spacing is more open in this version.');
    recordWeb('sample-02', 'compare', 100, 'The baseline and alignment match.');
    expect(storage.read().boards).toHaveLength(2);
    expect(storage.read().results['web:sample-02:compare']).toEqual({ drill: 100, quiz: 100 });
  });

  it('rejects malformed or oversized web imports without changing saved progress', async () => {
    recordWeb('safe-sample', 'trace', 65);
    const before = storage.read();
    const malformed = { ...before, results: { 'web:bad/id:identify': { drill: 50, quiz: 100 } } };
    await expect(importJSON(jsonFile(JSON.stringify(malformed)))).rejects.toThrow();
    const inflated = { ...before, results: { 'web:one:identify': { drill: 1, quiz: 99 } } };
    await expect(importJSON(jsonFile(JSON.stringify(inflated)))).rejects.toThrow();
    await expect(importJSON(jsonFile('x'.repeat(1_048_577)))).rejects.toThrow(/too large/);
    expect(storage.read()).toEqual(before);
  });

  it('keeps web results out of lesson totals and clears web history on reset', () => {
    finish('anatomy', 80, 90);
    recordWeb('sample-03', 'style-match', 50);
    const state = storage.read();
    expect(Object.entries(state.results).filter(([id]) => !id.startsWith('web:')).filter(([, result]) => result.drill > 0 && result.quiz > 0)).toHaveLength(1);
    reset();
    expect(storage.read()).toEqual(defaultState());
  });
});
