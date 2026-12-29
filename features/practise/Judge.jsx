import React, { useMemo, useState } from 'react';
import Specimen from '../../shared/Specimen.jsx';
import './judge.css';

const LATIN = ['serif', 'sans', 'display', 'script'];
const ARABIC = ['نسخ', 'كوفي', 'ثلث', 'ديواني', 'رقعة'];
const ENGINES = ['ltr', 'rtl', 'vertical', 'diagonal'];

function shuffled(values, seed) {
  const copy = [...values];
  let state = seed >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function seedOf(value) {
  let seed = 0;
  for (const char of String(value || 'sample')) seed = ((seed * 31) + char.charCodeAt(0)) >>> 0;
  return seed || 1;
}

function correctStyle(row) {
  const style = String(row.style || '').toLowerCase();
  if (row.script === 'Arabic') return ARABIC.includes(style) ? style : 'نسخ';
  return LATIN.includes(style) ? style : 'serif';
}

function Identify({ row, technique, onGrade, done }) {
  const allChoices = row.script === 'Arabic' ? ARABIC : LATIN;
  const correct = correctStyle(row);
  const choices = useMemo(() => {
    if (technique === 'style-match' || allChoices.length === 4) return allChoices;
    return [correct, ...shuffled(allChoices.filter((choice) => choice !== correct), seedOf(row.id)).slice(0, 3)];
  }, [technique, row.id, allChoices, correct]);
  const [style, setStyle] = useState('');
  const [engine, setEngine] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const rtl = row.script === 'Arabic';
  const hasEngineQuestion = technique !== 'style-match';

  function submit() {
    if (submitted || done || !style || (hasEngineQuestion && !engine)) return;
    const styleCorrect = style === correct;
    const engineCorrect = !hasEngineQuestion || engine === (row.engine || 'ltr');
    const score = hasEngineQuestion ? (Number(styleCorrect) + Number(engineCorrect)) * 50 : Number(styleCorrect) * 100;
    setSubmitted(true);
    onGrade({ score, why: styleCorrect && engineCorrect
      ? `Correct: ${correct} letterforms and a ${row.engine || 'ltr'} composition.`
      : `Look at the letterform cues: ${row.reason || `${correct} forms have a distinct stroke rhythm and proportion.`} The composition reads ${row.engine || 'ltr'}.` });
  }

  return <section className="wb-judge__quiz" dir={rtl ? 'rtl' : 'ltr'} aria-labelledby="wb-judge-question">
    <h3 id="wb-judge-question">Identify the style and composition</h3>
    <fieldset className="wb-judge__options">
      <legend>{rtl ? 'إلى أي أسلوب تنتمي الحروف؟' : 'Which class best describes the letterforms?'}</legend>
      {choices.map((choice) => <button key={choice} type="button" aria-pressed={style === choice} disabled={submitted || done} onClick={() => setStyle(choice)}>{choice}</button>)}
    </fieldset>
    {hasEngineQuestion && <fieldset className="wb-judge__options">
      <legend>{rtl ? 'ما اتجاه التكوين؟' : 'Which direction engine does the composition use?'}</legend>
      {ENGINES.map((choice) => <button key={choice} type="button" aria-pressed={engine === choice} disabled={submitted || done} onClick={() => setEngine(choice)}>{choice}</button>)}
    </fieldset>}
    <button className="wb-judge__submit" type="button" onClick={submit} disabled={!style || (hasEngineQuestion && !engine) || submitted || done}>{technique === 'style-match' ? 'Check style' : 'Check identification'}</button>
    {submitted && <p className="wb-judge__feedback" role="status">{style === correct ? 'Style cue recognized.' : `The style is ${correct}.`} {hasEngineQuestion && (engine === (row.engine || 'ltr') ? 'Direction recognized.' : `The direction is ${row.engine || 'ltr'}.`)} {row.reason}</p>}
  </section>;
}

function Compare({ row, onGrade, done }) {
  const [choice, setChoice] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const options = useMemo(() => {
    const original = { phrase: row.phrase, family: row.family, font: row.font, align: row.align, engine: row.engine, tilt: row.tilt, preset: row.preset };
    const altered = { ...original, align: row.align === 'left' ? 'right' : 'left', tilt: (Number(row.tilt) || 0) + 9, tracking: row.script === 'Arabic' ? 0 : 7, preset: row.preset === 'caption' ? 'headline' : 'caption' };
    return shuffled([{ id: 'a', patch: original }, { id: 'b', patch: altered }], seedOf(row.id)).map((item, index) => ({ ...item, label: index === 0 ? 'A' : 'B' }));
  }, [row]);

  function submit() {
    if (submitted || done || !choice || note.trim().length < 8) return;
    const original = options.find((item) => item.id === 'a')?.label;
    setSubmitted(true);
    onGrade({ score: choice === original ? 100 : 40, why: choice === original ? 'You identified the variant that preserves the reference composition.' : 'Compare alignment, proportion and spacing against the reference before judging.', note: note.trim() });
  }

  return <section className="wb-judge__compare" dir={row.script === 'Arabic' ? 'rtl' : 'ltr'} aria-labelledby="wb-judge-compare-title">
    <h3 id="wb-judge-compare-title">Compare the two compositions</h3>
    <div className="wb-judge__reference"><Specimen row={row} /></div>
    <fieldset className="wb-judge__variants"><legend>Which version is closer to the reference?</legend>{options.map((item) => <button className="wb-judge__variant" key={item.id} type="button" aria-pressed={choice === item.label} disabled={submitted || done} onClick={() => setChoice(item.label)}><span>Option {item.label}</span><Specimen row={row} model patch={item.patch} /></button>)}</fieldset>
    <label className="wb-judge__note">Write one line about a visible cue<textarea value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} placeholder="For example: the spacing follows the reference rhythm." disabled={submitted || done} /></label>
    <button className="wb-judge__submit" type="button" disabled={!choice || note.trim().length < 8 || submitted || done} onClick={submit}>Submit comparison</button>
    {submitted && <p className="wb-judge__feedback" role="status">{choice === options.find((item) => item.id === 'a')?.label ? 'Good eye: that is the original composition.' : 'The other version is the original composition.'}</p>}
  </section>;
}

export default function Judge({ row, technique, done = false, onGrade }) {
  if (!row || typeof onGrade !== 'function') return null;
  return <div className="wb-judge" data-technique={technique}>
    {technique === 'compare' ? <Compare row={row} onGrade={onGrade} done={done} /> : <Identify row={row} technique={technique} onGrade={onGrade} done={done} />}
  </div>;
}
