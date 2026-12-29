import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ready, webURL } from '../../shared/Specimen.jsx';
import {
  DEFAULT_TRACE_RADIUS,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  analyzeMask,
  backingMetrics,
  clamp,
  deriveMeasureTasks,
  drawFittedText,
  fitSampleText,
  rasterizeStrokes,
  rasterizeTargetMask,
  renderOverlayToCanvas,
  scaledStrokeWidth,
  scoreMeasure,
  scoreTrace,
  toStagePoint,
} from './geometry.js';
import './pointer.css';

const h = React.createElement;

// Integrate ink along opposite rays through the O, smoothing over five degrees.
function contrastAxis({mask,layout}){
  const {bounds}=analyzeMask(mask,STAGE_WIDTH,STAGE_HEIGHT)
  if(!bounds)return null
  const x=(bounds.minX+bounds.maxX)/2,y=(bounds.minY+bounds.maxY)/2
  const widths=Array.from({length:180},(_,i)=>{
    const a=(i-90)*Math.PI/180
    let width=0
    for(let d=-150;d<=150;d+=.5){
      if(mask[Math.round(y-d*Math.cos(a))*STAGE_WIDTH+Math.round(x+d*Math.sin(a))])width+=.5
    }
    return width
  })
  const smooth=widths.map((_,i)=>[-2,-1,0,1,2].reduce((s,j)=>s+widths[(i+j+180)%180],0)/5)
  const min=Math.min(...smooth)
  if(!min||Math.max(...smooth)<min*1.12)return null
  return {x,y,layout,angle:smooth.indexOf(min)-90}
}

function drawGridGuides(ctx, layout) {
  ctx.save();
  ctx.strokeStyle = 'rgba(21, 21, 19, 0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(22.5, 22.5, STAGE_WIDTH - 45, STAGE_HEIGHT - 45);
  if (layout?.baselineY) {
    ctx.strokeStyle = 'rgba(255, 83, 37, 0.28)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(28, layout.baselineY + 0.5);
    ctx.lineTo(STAGE_WIDTH - 28, layout.baselineY + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawUserStrokes(ctx, strokes) {
  if (!strokes || strokes.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#151513';
  ctx.fillStyle = '#151513';
  for (const stroke of strokes) {
    const pts = stroke?.points;
    if (!pts || pts.length === 0) continue;
    const width = (stroke.radius || DEFAULT_TRACE_RADIUS) * 2;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export default function Pointer({ row, technique = 'trace', done = false, onGrade }) {
  const isMeasure = technique === 'measure';
  const stageRef = useRef(null);
  const guideCanvasRef = useRef(null);
  const inkCanvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);

  const [loadedFamily, setLoadedFamily] = useState(row?.family || 'serif');
  const [fontStatus, setFontStatus] = useState(row?.font ? 'loading' : 'ready');
  const [showPlate, setShowPlate] = useState(Boolean(row?.image));
  const [plateError, setPlateError] = useState(false);

  // Target mask & derived measure tasks
  const [targetData, setTargetData] = useState(() => ({
    mask: new Uint8Array(STAGE_WIDTH * STAGE_HEIGHT),
    layout: fitSampleText(null, row, row?.family || 'serif'),
    metrics: {},
    analysis: null,
    tasks: [],
  }));

  // Trace state
  const [strokes, setStrokes] = useState([]);
  const activeStrokeRef = useRef(null);
  const activePointerIdRef = useRef(null);
  const [traceResult, setTraceResult] = useState(null);

  // Measure state
  const [angle,setAngle]=useState(25)
  const [taskIndex, setTaskIndex] = useState(0);
  const [callipers, setCallipers] = useState({ c1: 90, c2: 240 });
  const [measureResult, setMeasureResult] = useState(null);
  const dragCalliperRef = useRef(null);
  const submittedRef = useRef(false);

  const plateUrl = row?.image ? webURL(row.image) : '';
  const modelName = row?.title || 'Typography specimen';
  const modelFamily = row?.family || row?.style || 'Specimen';
  const isArabic = row?.script === 'Arabic' || row?.engine === 'rtl';

  // Load specimen font via shared/Specimen.jsx ready()
  useEffect(() => {
    let active = true;
    setPlateError(false);
    setShowPlate(Boolean(row?.image));
    setStrokes([]);
    setTraceResult(null);
    setMeasureResult(null);
    setTaskIndex(0);
    submittedRef.current = false;

    if (!row?.font) {
      setLoadedFamily(row?.family || 'serif');
      setFontStatus('ready');
      return () => { active = false; };
    }

    setFontStatus('loading');
    ready(row).then(
      (actualFamily) => {
        if (active) {
          setLoadedFamily(actualFamily || row?.family || 'serif');
          setFontStatus('ready');
        }
      },
      () => {
        if (active) {
          setLoadedFamily(row?.family || 'serif');
          setFontStatus('fallback');
        }
      },
    );
    return () => { active = false; };
  }, [row, technique]);

  // Rasterize fitted sample & derive measurable tasks whenever font/row changes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const offscreen = document.createElement('canvas');
    const { mask, layout, metrics } = rasterizeTargetMask(offscreen, row, loadedFamily);
    const analysis = analyzeMask(mask, STAGE_WIDTH, STAGE_HEIGHT, metrics);
    if(isMeasure && !isArabic){
      const oval=rasterizeTargetMask(offscreen,{...row,phrase:'O',tilt:0,engine:'ltr'},loadedFamily)
      metrics.contrast=contrastAxis(oval)
    }
    const tasks = deriveMeasureTasks(row, analysis, metrics);
    setTargetData({ mask, layout, metrics, analysis, tasks });

    setTaskIndex(0);
    if (tasks.length > 0) {
      const first = tasks[0];
      const maxVal = first.axis === 'x' ? STAGE_WIDTH : STAGE_HEIGHT;
      const spread = Math.max(40, Math.round(first.target * 0.65));
      const mid = Math.round(maxVal / 2);
      setCallipers({
        c1: clamp(mid - Math.round(spread / 2), 16, maxVal - 16, 80),
        c2: clamp(mid + Math.round(spread / 2), 16, maxVal - 16, 220),
      });
    }
  }, [row, loadedFamily, isArabic, isMeasure]);

  const activeTask = useMemo(() => {
    if (!targetData.tasks.length) return null;
    return targetData.tasks[clamp(taskIndex, 0, targetData.tasks.length - 1, 0)];
  }, [targetData.tasks, taskIndex]);

  const angular=activeTask?.axis==='angle'
  const oval=targetData.metrics.contrast
  // Paint guide canvas (DPR-scaled)
  useEffect(() => {
    const canvas = guideCanvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const metrics = backingMetrics(dpr);
    canvas.width = metrics.width;
    canvas.height = metrics.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(metrics.dpr, metrics.dpr);
    ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    if(angular){
      drawFittedText(ctx,oval.layout,'#151513')
      ctx.translate(oval.x,oval.y)
      ctx.rotate(angle*Math.PI/180)
      ctx.fillStyle='#ff5325'
      ctx.fillRect(-1,-130,2,260)
      ctx.restore()
      return
    }
    drawGridGuides(ctx, targetData.layout);
    const guideColor = isMeasure ? 'rgba(21, 21, 19, 0.88)' : 'rgba(21, 21, 19, 0.22)';
    drawFittedText(ctx, targetData.layout, guideColor);
    ctx.restore();
  }, [targetData.layout, isMeasure,angular,oval,angle]);

  // Paint ink canvas (DPR-scaled) for trace mode
  const repaintInk = useCallback((strokeList, pendingStroke = null) => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const metrics = backingMetrics(dpr);
    if (canvas.width !== metrics.width || canvas.height !== metrics.height) {
      canvas.width = metrics.width;
      canvas.height = metrics.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(metrics.dpr, metrics.dpr);
    ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    const all = pendingStroke ? [...strokeList, pendingStroke] : strokeList;
    drawUserStrokes(ctx, all);
    ctx.restore();
  }, []);

  useEffect(() => {
    if (!isMeasure) repaintInk(strokes, activeStrokeRef.current);
  }, [strokes, isMeasure, repaintInk]);

  // Paint/clear overlay canvas
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    if (!traceResult?.overlay) {
      canvas.width = STAGE_WIDTH;
      canvas.height = STAGE_HEIGHT;
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      return;
    }
    renderOverlayToCanvas(canvas, traceResult.overlay, STAGE_WIDTH, STAGE_HEIGHT);
  }, [traceResult]);

  // Pointer handlers for Trace
  const commitActiveStroke = useCallback(() => {
    const pending = activeStrokeRef.current;
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    if (pending && pending.points.length > 0) {
      setStrokes((prev) => [...prev, pending]);
    }
  }, []);

  const handleTracePointerDown = (e) => {
    if (isMeasure) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    const canvas = e.currentTarget;
    if (typeof canvas.setPointerCapture === 'function') {
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }
    const rect = canvas.getBoundingClientRect();
    const pt = toStagePoint(e.clientX, e.clientY, rect);
    const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const radius = Math.max(4, scaledStrokeWidth(DEFAULT_TRACE_RADIUS * 2, rect, dpr) / 2);
    activePointerIdRef.current = e.pointerId;
    activeStrokeRef.current = { points: [pt], radius };
    setTraceResult(null);
    submittedRef.current = false;
    repaintInk(strokes, activeStrokeRef.current);
  };

  const handleTracePointerMove = (e) => {
    if (isMeasure || activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = toStagePoint(e.clientX, e.clientY, rect);
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
      pts.push(pt);
      repaintInk(strokes, activeStrokeRef.current);
    }
  };

  const handleTracePointerEnd = (e) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const canvas = e.currentTarget;
    if (typeof canvas.hasPointerCapture === 'function' && canvas.hasPointerCapture(e.pointerId)) {
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
    }
    commitActiveStroke();
  };

  const handleUndo = () => {
    setTraceResult(null);
    submittedRef.current = false;
    setStrokes((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    setTraceResult(null);
    submittedRef.current = false;
    setStrokes([]);
  };

  const handleSubmitTrace = () => {
    if (!strokes.length) return;
    if (submittedRef.current) return;
    const userMask = rasterizeStrokes(strokes, STAGE_WIDTH, STAGE_HEIGHT, DEFAULT_TRACE_RADIUS);
    const result = scoreTrace(targetData.mask, userMask, {
      width: STAGE_WIDTH,
      height: STAGE_HEIGHT,
      tolerance: 8,
      script: row?.script || 'Latin',
    });
    setTraceResult(result);
    submittedRef.current = true;
    onGrade?.({ score: result.score, why: result.why });
  };

  // Calliper handlers for Measure
  const maxAxisVal = activeTask?.axis === 'x' ? STAGE_WIDTH : STAGE_HEIGHT;

  const updateCalliper = useCallback((key, nextVal) => {
    setMeasureResult(null);
    submittedRef.current = false;
    setCallipers((prev) => ({
      ...prev,
      [key]: Math.round(clamp(nextVal, 0, maxAxisVal, prev[key])),
    }));
  }, [maxAxisVal]);

  const handleCalliperPointerDown = (key) => (e) => {
    if (!isMeasure) return;
    e.preventDefault();
    const target = e.currentTarget;
    if (typeof target.setPointerCapture === 'function') {
      try { target.setPointerCapture(e.pointerId); } catch {}
    }
    dragCalliperRef.current = { key, pointerId: e.pointerId };
  };

  const handleCalliperPointerMove = (e) => {
    const drag = dragCalliperRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !stageRef.current) return;
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const pt = toStagePoint(e.clientX, e.clientY, rect);
    updateCalliper(drag.key, activeTask?.axis === 'x' ? pt.x : pt.y);
  };

  const handleCalliperPointerEnd = (e) => {
    const drag = dragCalliperRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const target = e.currentTarget;
    if (typeof target.hasPointerCapture === 'function' && target.hasPointerCapture(e.pointerId)) {
      try { target.releasePointerCapture(e.pointerId); } catch {}
    }
    dragCalliperRef.current = null;
  };

  const handleCalliperKeyDown = (key) => (e) => {
    const step = e.shiftKey ? 10 : 1;
    const isX = activeTask?.axis === 'x';
    if ((isX && e.key === 'ArrowRight') || (!isX && e.key === 'ArrowDown')) {
      e.preventDefault();
      updateCalliper(key, callipers[key] + step);
    } else if ((isX && e.key === 'ArrowLeft') || (!isX && e.key === 'ArrowUp')) {
      e.preventDefault();
      updateCalliper(key, callipers[key] - step);
    }
  };

  const handleSubmitMeasure = () => {
    if (submittedRef.current) return;
    const result = scoreMeasure(activeTask, callipers.c1, angular?angle:callipers.c2);
    setMeasureResult(result);
    submittedRef.current = true;
    onGrade?.({ score: result.score, why: result.why });
  };

  const deltaPx = Math.round(Math.abs(callipers.c2 - callipers.c1));

  return h('section', {
    className: 'wb-pointer',
    'data-technique': technique,
    'data-script': isArabic ? 'Arabic' : 'Latin',
  },
    h('header', { className: 'wb-pointer__head' },
      h('div', { className: 'wb-pointer__model' },
        h('span', { className: 'wb-pointer__kicker' }, isMeasure ? 'Measure · قِس' : 'Trace · تتبّع'),
        h('h3', { className: 'wb-pointer__title' }, modelName),
        h('p', { className: 'wb-pointer__meta' },
          `${modelFamily} · ${row?.script || 'Latin'}`,
          targetData.layout?.text ? ` · Model: "${targetData.layout.text}"` : '',
          fontStatus === 'loading' ? ' · Loading font…' : ''
        )
      ),
      plateUrl && h('button', {
        type: 'button',
        className: 'wb-pointer__plate-toggle',
        'aria-pressed': String(showPlate),
        onClick: () => setShowPlate((v) => !v),
      }, showPlate ? 'Hide reference plate' : 'Show reference plate')
    ),

    isMeasure && activeTask && h('div', { className: 'wb-pointer__taskbar' },
      h('div', { className: 'wb-pointer__task-prompt' },
        h('strong', null, activeTask.label),
        h('span', null, angular?' — Rotate the line to join the thinnest strokes (±6°).':` — Align both callipers to measure in px (tolerance ±${activeTask.tolerance}px).`)
      ),
      targetData.tasks.length > 1 && h('div', { className: 'wb-pointer__task-tabs', role: 'tablist', 'aria-label': 'Measurable features' },
        targetData.tasks.map((task, idx) => h('button', {
          key: task.id,
          type: 'button',
          role: 'tab',
          'aria-selected': String(idx === taskIndex),
          className: `wb-pointer__tab ${idx === taskIndex ? 'is-active' : ''}`,
          onClick: () => {
            setTaskIndex(idx);
            const extent = task.axis === 'x' ? STAGE_WIDTH : STAGE_HEIGHT;
            setCallipers({c1:extent/3,c2:extent*2/3});
            setMeasureResult(null);
            submittedRef.current = false;
          },
        }, task.label))
      )
    ),

    h('div', {
      ref: stageRef,
      className: `wb-pointer__stage ${isMeasure ? 'is-measure' : 'is-trace'}`,
      role: 'group',
      'aria-label': isMeasure ? `Measurement stage for ${modelName}` : `Tracing stage for ${modelName}`,
    },
      plateUrl && showPlate && !plateError && h('img', {
        className: 'wb-pointer__plate',
        src: plateUrl,
        alt: `Reference plate for ${modelName}`,
        onError: () => setPlateError(true),
      }),
      h('canvas', { ref: guideCanvasRef, className: 'wb-pointer__canvas wb-pointer__canvas--guide', 'aria-hidden': 'true' }),
      !isMeasure && h('canvas', { ref: overlayCanvasRef, className: 'wb-pointer__canvas wb-pointer__canvas--overlay', 'aria-hidden': 'true' }),
      !isMeasure && h('canvas', {
        ref: inkCanvasRef,
        className: 'wb-pointer__canvas wb-pointer__canvas--ink',
        onPointerDown: handleTracePointerDown,
        onPointerMove: handleTracePointerMove,
        onPointerUp: handleTracePointerEnd,
        onPointerCancel: handleTracePointerEnd,
        onLostPointerCapture: handleTracePointerEnd,
      }),
      isMeasure && !angular && activeTask && ['c1', 'c2'].map((key, idx) => {
        const isX = activeTask.axis === 'x';
        const pct = (callipers[key] / maxAxisVal) * 100;
        const posStyle = isX ? { left: `${pct}%` } : { top: `${pct}%` };
        return h('div', {
          key,
          role: 'slider',
          tabIndex: 0,
          'aria-label': `Calliper ${idx + 1} (${isX ? 'X' : 'Y'} position)`,
          'aria-valuemin': 0,
          'aria-valuemax': maxAxisVal,
          'aria-valuenow': callipers[key],
          className: `wb-pointer__calliper wb-pointer__calliper--${isX ? 'x' : 'y'} is-${key}`,
          style: posStyle,
          onPointerDown: handleCalliperPointerDown(key),
          onPointerMove: handleCalliperPointerMove,
          onPointerUp: handleCalliperPointerEnd,
          onPointerCancel: handleCalliperPointerEnd,
          onLostPointerCapture: handleCalliperPointerEnd,
          onKeyDown: handleCalliperKeyDown(key),
        },
          h('span', { className: 'wb-pointer__calliper-tag' }, `C${idx + 1}: ${callipers[key]}px`)
        );
      }),
      isMeasure && !angular && measureResult && activeTask && h('div', {
        className: `wb-pointer__target-band wb-pointer__target-band--${activeTask.axis}`,
        style: activeTask.axis === 'x'
          ? {
            left: `${(Math.min(activeTask.anchorA, activeTask.anchorB) / STAGE_WIDTH) * 100}%`,
            width: `${(Math.abs(activeTask.anchorB - activeTask.anchorA) / STAGE_WIDTH) * 100}%`,
          }
          : {
            top: `${(Math.min(activeTask.anchorA, activeTask.anchorB) / STAGE_HEIGHT) * 100}%`,
            height: `${(Math.abs(activeTask.anchorB - activeTask.anchorA) / STAGE_HEIGHT) * 100}%`,
          },
        'aria-hidden': 'true',
      })
    ),

    angular && h('label',null,'Axis '+angle+'° ',h('input',{type:'range',min:-90,max:90,value:angle,onChange:e=>{setAngle(Number(e.target.value));setMeasureResult(null);submittedRef.current=false}})),
    isMeasure && !angular && h('div', { className: 'wb-pointer__readouts' },
      ['c1', 'c2'].map((key, idx) => h('div', { key, className: 'wb-pointer__nudge-group' },
        h('label', { htmlFor: `wb-cal-${key}` }, `C${idx + 1}`),
        h('button', {
          type: 'button',
          className: 'wb-pointer__nudge-btn',
          'aria-label': `Decrease calliper ${idx + 1}`,
          onClick: () => updateCalliper(key, callipers[key] - 1),
        }, '−'),
        h('input', {
          id: `wb-cal-${key}`,
          type: 'number',
          min: 0,
          max: maxAxisVal,
          value: callipers[key],
          onChange: (e) => updateCalliper(key, Number(e.target.value)),
        }),
        h('button', {
          type: 'button',
          className: 'wb-pointer__nudge-btn',
          'aria-label': `Increase calliper ${idx + 1}`,
          onClick: () => updateCalliper(key, callipers[key] + 1),
        }, '+')
      )),
      h('div', { className: 'wb-pointer__delta', 'aria-live': 'polite' },
        h('span', null, 'Distance'),
        h('strong', null, `${deltaPx} px`)
      )
    ),

    h('div', { className: 'wb-pointer__actions' },
      !isMeasure && h(React.Fragment, null,
        h('button', {
          type: 'button',
          className: 'wb-pointer__btn wb-pointer__btn--ghost',
          disabled: strokes.length === 0,
          onClick: handleUndo,
        }, 'Undo'),
        h('button', {
          type: 'button',
          className: 'wb-pointer__btn wb-pointer__btn--ghost',
          disabled: strokes.length === 0 && !traceResult,
          onClick: handleClear,
        }, 'Clear'),
        h('button', {
          type: 'button',
          className: 'wb-pointer__btn wb-pointer__btn--primary',
          disabled: !strokes.length || Boolean(done && traceResult),
          onClick: handleSubmitTrace,
        }, 'Check trace')
      ),
      isMeasure && h('button', {
        type: 'button',
        className: 'wb-pointer__btn wb-pointer__btn--primary',
        disabled: !activeTask || Boolean(done && measureResult),
        onClick: handleSubmitMeasure,
      }, 'Check measurement')
    ),

    traceResult && h('div', { className: 'wb-pointer__feedback', role: 'status', 'aria-live': 'polite' },
      h('div', { className: 'wb-pointer__legend' },
        h('span', { className: 'wb-pointer__swatch is-matched' }, `Matched ${Math.round(traceResult.precision * 100)}%`),
        h('span', { className: 'wb-pointer__swatch is-missed' }, `Missed (${traceResult.missedCount}px)`),
        h('span', { className: 'wb-pointer__swatch is-stray' }, `Stray (${traceResult.strayCount}px)`)
      ),
      h('p', { className: 'wb-pointer__why' }, `${traceResult.score}% — ${traceResult.why}`)
    ),

    measureResult && h('div', { className: 'wb-pointer__feedback', role: 'status', 'aria-live': 'polite' },
      h('p', { className: 'wb-pointer__why' }, `${measureResult.score}% — ${measureResult.why}`)
    )
  );
}
