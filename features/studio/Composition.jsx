import React, { useEffect, useMemo, useRef, useState } from 'react';
import Specimen from '../../shared/Specimen.jsx';
import {
  ALIGNS,
  ENGINES,
  PRESETS,
  clamp,
  createFixInitialState,
  createRebuildInitialState,
  createTypeInitialState,
  getFontChoices,
  isArabicOrRtl,
  scoreFix,
  scoreRebuild,
  scoreType,
} from './scoring.js';
import './composition.css';

const DIAL_STOPS = [
  { id: 'ltr', label: 'LTR', symbol: '→', angle: 0 },
  { id: 'diagonal', label: 'Diagonal', symbol: '↗', angle: -45 },
  { id: 'vertical', label: 'Vertical', symbol: '↓', angle: 90 },
  { id: 'rtl', label: 'RTL', symbol: '←', angle: 180 },
];

function nearestEngineFromAngle(deg) {
  let best = DIAL_STOPS[0];
  let bestDiff = Infinity;
  for (const stop of DIAL_STOPS) {
    let diff = Math.abs(deg - stop.angle);
    if (diff > 180) diff = 360 - diff;
    if (diff < bestDiff) {
      bestDiff = diff;
      best = stop;
    }
  }
  return best.id;
}

export function DirectionDial({ value, onChange, disabled }) {
  const dialRef = useRef(null);
  const draggingRef = useRef(false);
  const activeStop = DIAL_STOPS.find((s) => s.id === value) || DIAL_STOPS[0];

  const pickFromPointer = (clientX, clientY) => {
    const el = dialRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    if (Math.hypot(dx, dy) < 10) return;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const next = nearestEngineFromAngle(deg);
    if (next !== value) onChange(next);
  };

  const onKeyDown = (event) => {
    if (disabled) return;
    const idx = ENGINES.indexOf(value);
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(ENGINES[(idx + 1) % ENGINES.length]);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(ENGINES[(idx - 1 + ENGINES.length) % ENGINES.length]);
    }
  };

  return (
    <div className="wb-compose__dial-wrap">
      <div
        ref={dialRef}
        className="wb-compose__dial"
        role="radiogroup"
        aria-label="Direction engine dial"
        tabIndex={disabled ? -1 : 0}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          if (disabled || event.target.closest('button')) return;
          draggingRef.current = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          pickFromPointer(event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (!draggingRef.current) return;
          pickFromPointer(event.clientX, event.clientY);
        }}
        onPointerUp={() => { draggingRef.current = false; }}
        onPointerCancel={() => { draggingRef.current = false; }}
      >
        <div
          className="wb-compose__dial-needle"
          style={{ transform: `rotate(${activeStop.angle}deg)` }}
          aria-hidden="true"
        />
        <span className="wb-compose__dial-center" aria-hidden="true">
          {activeStop.symbol}
        </span>
        {DIAL_STOPS.map((stop) => (
          <button
            key={stop.id}
            type="button"
            role="radio"
            aria-checked={value === stop.id}
            disabled={disabled}
            className={`wb-compose__dial-stop is-${stop.id} ${value === stop.id ? 'is-active' : ''}`}
            onClick={() => onChange(stop.id)}
          >
            <span aria-hidden="true">{stop.symbol}</span>
            <span>{stop.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Composition({ row, technique = 'fix', done = false, onGrade }) {
  const rtlOrArabic = isArabicOrRtl(row);
  const fontChoices = useMemo(() => getFontChoices(row), [row?.id, row?.family, row?.font, row?.script]);

  const [fixState, setFixState] = useState(() => createFixInitialState(row));
  const [rebuildState, setRebuildState] = useState(() => createRebuildInitialState(row));
  const [typeState, setTypeState] = useState(() => createTypeInitialState(row));
  const [isComposing, setIsComposing] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const stageWrapRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    setFixState(createFixInitialState(row));
    setRebuildState(createRebuildInitialState(row));
    setTypeState(createTypeInitialState(row));
    setIsComposing(false);
    setSubmitted(false);
    setFeedback(null);
  }, [row?.id, technique]);

  const resetCurrent = () => {
    if (technique === 'fix') setFixState(createFixInitialState(row));
    if (technique === 'rebuild') setRebuildState(createRebuildInitialState(row));
    if (technique === 'type') setTypeState(createTypeInitialState(row));
    setIsComposing(false);
    setSubmitted(false);
    setFeedback(null);
  };

  const handleSubmit = () => {
    if (submitted) return;
    let result;
    if (technique === 'fix') result = scoreFix(row, fixState);
    else if (technique === 'rebuild') result = scoreRebuild(row, rebuildState);
    else result = scoreType(row, typeState);

    setSubmitted(true);
    setFeedback(result);
    if (typeof onGrade === 'function') {
      onGrade({ score: result.score, why: result.why });
    }
  };

  const handleStagePointerDown = (event) => {
    if (submitted || technique !== 'rebuild') return;
    const el = stageWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: rebuildState.x,
      startY: rebuildState.y,
      scaleX: 600 / Math.max(rect.width, 1),
      scaleY: 360 / Math.max(rect.height, 1),
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleStagePointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const nextX = Math.round(clamp(drag.startX + (event.clientX - drag.startClientX) * drag.scaleX, 0, 600, 300));
    const nextY = Math.round(clamp(drag.startY + (event.clientY - drag.startClientY) * drag.scaleY, 0, 360, 180));
    setRebuildState((prev) => ({ ...prev, x: nextX, y: nextY }));
  };

  const handleStagePointerEnd = () => {
    dragRef.current = null;
  };

  const handleStageKeyDown = (event) => {
    if (submitted || technique !== 'rebuild') return;
    const step = event.shiftKey ? 2 : 10;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setRebuildState((prev) => ({ ...prev, x: clamp(prev.x - step, 0, 600, 300) }));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setRebuildState((prev) => ({ ...prev, x: clamp(prev.x + step, 0, 600, 300) }));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setRebuildState((prev) => ({ ...prev, y: clamp(prev.y - step, 0, 360, 180) }));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setRebuildState((prev) => ({ ...prev, y: clamp(prev.y + step, 0, 360, 180) }));
    }
  };

  const activePatch = technique === 'fix'
    ? { ...fixState, repair:true, tracking: rtlOrArabic ? 0 : fixState.tracking }
    : technique === 'rebuild'
      ? {
          engine: rebuildState.engine,
          preset: rebuildState.preset,
          family: rebuildState.family,
          font: rebuildState.font,
          tilt: rebuildState.tilt,
          x: rebuildState.x,
          y: rebuildState.y,
        }
      : {
          phrase: typeState.text || ' ',
          align: typeState.align,
          family: typeState.family,
          font: typeState.font,
          tracking: 0,
          engine: rtlOrArabic ? 'rtl' : (row?.engine || 'ltr'),
        };

  const modeTitle = technique === 'fix'
    ? 'Fix the broken composition'
    : technique === 'rebuild'
      ? 'Rebuild the specimen composition'
      : 'Typeset the sample phrase';

  const submitLabel = technique === 'fix'
    ? 'Check repair'
    : technique === 'rebuild'
      ? 'Check reconstruction'
      : 'Check typesetting';

  return (
    <section className="wb-compose" data-technique={technique} data-sample={row?.id || ''}>
      <header className="wb-compose__head">
        <div>
          <p className="wb-compose__kicker">Studio drill · {technique}</p>
          <h3 className="wb-compose__title">{modeTitle}</h3>
        </div>
        {done && !submitted && <span className="wb-compose__done-tag">Completed previously</span>}
      </header>

      <div className="wb-compose__grid">
        <div className="wb-compose__panel">
          <p className="wb-compose__panel-label">Reference specimen</p>
          <Specimen row={row} model={technique==='fix'} patch={{repair:technique==='fix'}} />
        </div>

        <div className="wb-compose__panel">
          <div className="wb-compose__panel-head">
            <p className="wb-compose__panel-label">
              {technique === 'rebuild' ? 'Your workspace (drag stage or use arrow keys)' : 'Your live model'}
            </p>
            {technique === 'rebuild' && (
              <span className="wb-compose__coords">
                X {rebuildState.x} · Y {rebuildState.y}
              </span>
            )}
          </div>
          <div
            ref={stageWrapRef}
            className={`wb-compose__stage-wrap ${technique === 'rebuild' ? 'is-draggable' : ''}`}
            tabIndex={technique === 'rebuild' ? 0 : undefined}
            role={technique === 'rebuild' ? 'application' : undefined}
            aria-label={technique === 'rebuild' ? 'Draggable composition stage. Use arrow keys to position text.' : undefined}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerEnd}
            onPointerCancel={handleStagePointerEnd}
            onKeyDown={handleStageKeyDown}
          >
            <Specimen row={row} model={true} patch={activePatch} />
          </div>
        </div>
      </div>

      {technique === 'fix' && (
        <div className="wb-compose__controls">
          <label className="wb-compose__field">
            <span>Tilt <b>{fixState.tilt}°</b></span>
            <input
              type="range"
              min="-45"
              max="45"
              step="1"
              disabled={submitted}
              value={fixState.tilt}
              onChange={(event) => setFixState((prev) => ({ ...prev, tilt: Number(event.target.value) }))}
            />
          </label>

          {[['leading','Leading',1,2,.05],['hierarchy','Heading scale',1,2,.05],...(!rtlOrArabic?[['kerning','AV kerning',-10,15,1]]:[])].map(([key,title,min,max,step])=>
            <label key={key} className="wb-compose__field"><span>{title} <b>{fixState[key]}</b></span>
              <input type="range" min={min} max={max} step={step} disabled={submitted} value={fixState[key]}
                onChange={event=>setFixState(prev=>({...prev,[key]:Number(event.target.value)}))}/>
            </label>)}
          {!rtlOrArabic ? (
            <label className="wb-compose__field">
              <span>Letter-spacing <b>{fixState.tracking}px</b></span>
              <input
                type="range"
                min="-4"
                max="24"
                step="0.5"
                disabled={submitted}
                value={fixState.tracking}
                onChange={(event) => setFixState((prev) => ({ ...prev, tracking: Number(event.target.value) }))}
              />
            </label>
          ) : (
            <p className="wb-compose__note">
              Tracking is locked at 0px for Arabic / RTL specimens to preserve joined letterforms.
            </p>
          )}
        </div>
      )}

      {technique === 'rebuild' && (
        <div className="wb-compose__controls wb-compose__controls--rebuild">
          <div className="wb-compose__field">
            <span>Direction engine</span>
            <DirectionDial
              value={rebuildState.engine}
              disabled={submitted}
              onChange={(engine) => setRebuildState((prev) => ({ ...prev, engine }))}
            />
          </div>

          <div className="wb-compose__stack-fields">
            <div className="wb-compose__field">
              <span>Preset</span>
              <div className="wb-compose__seg" role="group" aria-label="Layout preset">
                {PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={submitted}
                    aria-pressed={rebuildState.preset === preset}
                    onClick={() => setRebuildState((prev) => ({ ...prev, preset }))}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <label className="wb-compose__field">
              <span>Typeface</span>
              <select
                disabled={submitted}
                value={rebuildState.family}
                onChange={(event) => {
                  const chosen = fontChoices.find((c) => c.family === event.target.value);
                  if (chosen) {
                    setRebuildState((prev) => ({ ...prev, family: chosen.family, font: chosen.font }));
                  }
                }}
              >
                {fontChoices.map((choice) => (
                  <option key={`${choice.family}-${choice.font || ''}`} value={choice.family}>
                    {choice.family}
                  </option>
                ))}
              </select>
            </label>

            <label className="wb-compose__field">
              <span>Tilt <b>{rebuildState.tilt}°</b></span>
              <input
                type="range"
                min="-45"
                max="45"
                step="1"
                disabled={submitted}
                value={rebuildState.tilt}
                onChange={(event) => setRebuildState((prev) => ({ ...prev, tilt: Number(event.target.value) }))}
              />
            </label>

            <div className="wb-compose__xy-row">
              <label className="wb-compose__field">
                <span>X <b>{rebuildState.x}</b></span>
                <input
                  type="range"
                  min="0"
                  max="600"
                  step="2"
                  disabled={submitted}
                  value={rebuildState.x}
                  onChange={(event) => setRebuildState((prev) => ({ ...prev, x: Number(event.target.value) }))}
                />
              </label>
              <label className="wb-compose__field">
                <span>Y <b>{rebuildState.y}</b></span>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="2"
                  disabled={submitted}
                  value={rebuildState.y}
                  onChange={(event) => setRebuildState((prev) => ({ ...prev, y: Number(event.target.value) }))}
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {technique === 'type' && (
        <div className="wb-compose__controls wb-compose__controls--type">
          <div className="wb-compose__target-phrase">
            <span>Target phrase ({typeState.dir.toUpperCase()} · {typeState.lang}):</span>
            <strong dir={typeState.dir} lang={typeState.lang}>{row?.phrase || ''}</strong>
          </div>

          <label className="wb-compose__field wb-compose__field--full">
            <span>
              Type the phrase
              <b>{isComposing ? 'Composing…' : `${typeState.dir.toUpperCase()} · ${typeState.lang}`}</b>
            </span>
            <textarea
              rows={2}
              dir={typeState.dir}
              lang={typeState.lang}
              disabled={submitted}
              spellCheck={false}
              value={typeState.text}
              placeholder={rtlOrArabic ? 'اكتب العبارة هنا…' : 'Type the sample phrase here…'}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(event) => {
                setIsComposing(false);
                setTypeState((prev) => ({ ...prev, text: event.currentTarget.value }));
              }}
              onChange={(event) => {
                const value = event.target.value;
                setTypeState((prev) => ({ ...prev, text: value }));
              }}
            />
          </label>

          <div className="wb-compose__type-row">
            <div className="wb-compose__field">
              <span>Alignment</span>
              <div className="wb-compose__seg" role="group" aria-label="Text alignment">
                {ALIGNS.map((align) => (
                  <button
                    key={align}
                    type="button"
                    disabled={submitted}
                    aria-pressed={typeState.align === align}
                    onClick={() => setTypeState((prev) => ({ ...prev, align }))}
                  >
                    {align}
                  </button>
                ))}
              </div>
            </div>

            <label className="wb-compose__field">
              <span>Typeface</span>
              <select
                disabled={submitted}
                value={typeState.family}
                onChange={(event) => {
                  const chosen = fontChoices.find((c) => c.family === event.target.value);
                  if (chosen) {
                    setTypeState((prev) => ({ ...prev, family: chosen.family, font: chosen.font }));
                  }
                }}
              >
                {fontChoices.map((choice) => (
                  <option key={`${choice.family}-${choice.font || ''}`} value={choice.family}>
                    {choice.family}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      <div className="wb-compose__actions">
        <button
          type="button"
          className="wb-compose__submit"
          disabled={submitted}
          onClick={handleSubmit}
        >
          {submitLabel}
        </button>
        <button
          type="button"
          className="wb-compose__retry"
          onClick={resetCurrent}
        >
          {submitted ? 'Retry' : 'Reset'}
        </button>
      </div>

      {feedback && (
        <div
          className={`wb-compose__feedback ${feedback.score >= 85 ? 'is-pass' : 'is-warn'}`}
          role="status"
          aria-live="polite"
        >
          <strong>Score: {feedback.score}/100</strong>
          <p>{feedback.why}</p>
        </div>
      )}
    </section>
  );
}
