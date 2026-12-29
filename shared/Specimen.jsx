import React, { useEffect, useMemo, useRef, useState } from 'react';
import './specimen.css';

const h = React.createElement;
const FONT_PROMISES = new Map();
const FONT_FAMILIES = new Map();
const STAGE_WIDTH = 600;
const STAGE_HEIGHT = 360;

export function webURL(path) {
  if (!path) return '';
  const cleaned = String(path).replace(/^\/+/, '').replace(/^web\//, '');
  const configured = typeof document !== 'undefined'
    ? document.querySelector('meta[name="web-base"]')?.content
    : '';
  const base = configured || 'web/';
  return new URL(`${base.replace(/\/?$/, '/')}${cleaned}`, document.baseURI).href;
}

function familyFor(row) {
  const source = row?.family || row?.font?.split('/').pop()?.replace(/\.(woff2?|ttf|otf)$/i, '') || 'Specimen';
  return `web-specimen-${String(source).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

export function ready(row) {
  if (!row?.font) return Promise.reject(new Error('This sample has no bundled font face.'));
  const url = webURL(row.font);
  const family = familyFor(row);
  const cacheKey = `${url}::${family}`;
  if (FONT_FAMILIES.has(cacheKey)) return Promise.resolve(FONT_FAMILIES.get(cacheKey));
  if (FONT_PROMISES.has(cacheKey)) return FONT_PROMISES.get(cacheKey);
  const load = (async () => {
    if (typeof FontFace === 'undefined' || !document.fonts) throw new Error('This browser cannot load specimen fonts.');
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Font request failed (${response.status}).`);
    const bytes = await response.arrayBuffer();
    if (!bytes.byteLength) throw new Error('The specimen font file is empty.');
    const face = new FontFace(family, bytes);
    await face.load();
    document.fonts.add(face);
    FONT_FAMILIES.set(cacheKey, family);
    return family;
  })();
  FONT_PROMISES.set(cacheKey, load);
  load.catch(() => FONT_PROMISES.delete(cacheKey));
  return load;
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function getTextSize(text, family, width, height, preset, engine) {
  const presetSize = preset === 'caption' ? 34 : preset === 'stack' ? 62 : 82;
  const isVertical = engine === 'vertical';
  const availableWidth = Math.max(50, width - 80);
  const availableHeight = Math.max(42, height - 60);
  if (typeof document === 'undefined') return presetSize;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return presetSize;
  let size = presetSize;
  for (; size >= 8; size -= 1) {
    ctx.font = `700 ${size}px "${family}"`;
    const metrics = ctx.measureText(text || ' ');
    const asc = metrics.actualBoundingBoxAscent || size * 0.74;
    const desc = metrics.actualBoundingBoxDescent || size * 0.22;
    const clearance = Math.max(size * 0.16, 5); // reserve room for accents and Arabic marks
    const textWidth = metrics.width + Math.max(0, Array.from(text || '').length - 1) * 0;
    if (isVertical ? textWidth <= availableHeight && asc + desc + clearance <= availableWidth
      : textWidth <= availableWidth && asc + desc + clearance <= availableHeight) return size;
  }
  return 8;
}

function presetPosition(preset, engine) {
  if (engine === 'vertical') return { x: 300, y: 180 };
  if (preset === 'caption') return { x: 300, y: 278 };
  if (preset === 'stack') return { x: 300, y: 170 };
  return { x: 300, y: 180 };
}

export default function Specimen({ row, model = false, patch = {} }) {
  const stageRef = useRef(null);
  const [scale, setScale] = useState(1);
  const [fontState, setFontState] = useState('idle');
  const [loadedFamily, setLoadedFamily] = useState(null);
  const [fontError, setFontError] = useState('');
  const [imageState, setImageState] = useState('idle');
  const [imageError, setImageError] = useState(false);
  const [intersectionVersion, setIntersectionVersion] = useState(0);

  const phrase = model ? (patch.phrase ?? row?.phrase ?? '') : (row?.phrase ?? '');
  const family = model ? (patch.family ?? row?.family ?? '') : (row?.family ?? '');
  const font = model ? (patch.font ?? row?.font ?? null) : (row?.font ?? null);
  const engine = model ? (patch.engine ?? row?.engine ?? 'ltr') : (row?.engine ?? 'ltr');
  const align = model ? (patch.align ?? row?.align ?? 'center') : (row?.align ?? 'center');
  const preset = model ? (patch.preset ?? row?.preset ?? 'headline') : (row?.preset ?? 'headline');
  const tilt = model ? clamp(patch.tilt ?? row?.tilt ?? 0, -45, 45, 0) : clamp(row?.tilt, -45, 45, 0);
  const tracking = engine === 'rtl' || row?.script === 'Arabic'
    ? 0
    : (model ? clamp(patch.tracking ?? 0, -4, 24, 0) : 0);
  const position = presetPosition(preset, engine);
  const x = model ? clamp(patch.x ?? position.x, 0, STAGE_WIDTH, position.x) : position.x;
  const y = model ? clamp(patch.y ?? position.y, 0, STAGE_HEIGHT, position.y) : position.y;
  const dir = engine === 'rtl' || row?.script === 'Arabic' ? 'rtl' : 'ltr';
  const lang = dir === 'rtl' ? 'ar' : 'en';
  const imageURL = !model && row?.image ? webURL(row.image) : '';
  const fontRow = { ...row, family, font };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => setScale(Math.min(el.clientWidth / STAGE_WIDTH, el.clientHeight / STAGE_HEIGHT) || 1);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (imageURL) {
      setImageState('loading');
      setImageError(false);
    }
  }, [imageURL]);

  useEffect(() => {
    if (imageURL || !stageRef.current || !font) return undefined;
    const target = stageRef.current;
    let active = true;
    const load = () => {
      setLoadedFamily(null);
      setFontState('loading');
      setFontError('');
      ready(fontRow).then((actualFamily) => {
        if (active) {
          setLoadedFamily(actualFamily);
          setFontState('ready');
        }
      }, (error) => {
        if (active) {
          setFontError(error?.message || 'Could not load this font.');
          setFontState('error');
        }
      });
    };
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => { active = false; };
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    }, { rootMargin: '160px' });
    observer.observe(target);
    return () => { active = false; observer.disconnect(); };
  }, [font, family, row, intersectionVersion]);

  const displayFamily = loadedFamily || family || 'serif';
  const textSize = useMemo(() => getTextSize(phrase, displayFamily, STAGE_WIDTH, STAGE_HEIGHT, preset, engine), [phrase, displayFamily, preset, engine]);
  const layoutClass = `wb-specimen--${preset} wb-specimen--${engine}`;
  const vertical = engine === 'vertical';
  const textStyle = {
    left: `${vertical ? x : x - 260}px`, top: `${y}px`, width: '520px', fontFamily: `"${displayFamily}", serif`, fontSize: `${textSize}px`,
    letterSpacing: `${tracking}px`, textAlign: align,
    transform: `translateY(-50%) rotate(${tilt + (engine === 'diagonal' ? -12 : 0)}deg)`,
    writingMode: vertical ? 'vertical-rl' : 'horizontal-tb',
  };

  let content = phrase;
  if(patch.repair){
    const scale=patch.hierarchy??1.6
    const heading=dir==='rtl'?'الحرف':h(React.Fragment,null,'A',h('span',{style:{marginLeft:(patch.kerning??0)+'px'}},'V'))
    content=h(React.Fragment,null,h('div',{style:{fontSize:scale+'em'}},heading),phrase)
    Object.assign(textStyle,{fontSize:Math.min(textSize,26)+'px',lineHeight:patch.leading??1.3,top:'180px'})
  }
  const retryFont = () => {
    if (font) {
      const key = `${webURL(font)}::${familyFor(fontRow)}`;
      FONT_PROMISES.delete(key);
      FONT_FAMILIES.delete(key);
    }
    setFontState('idle');
    setIntersectionVersion((value) => value + 1);
  };

  return h('figure', { className: 'wb-specimen', 'data-kind': row?.kind || 'study', 'data-engine': engine },
    h('div', { className: `wb-specimen__stage ${layoutClass}`, ref: stageRef, role: 'group', 'aria-label': `${row?.title || 'Typography'} specimen preview` },
      h('div', { className: 'wb-specimen__logical', style: { transform: `translate(-50%, -50%) scale(${scale})` } },
        h('div', { className: 'wb-specimen__paper', 'aria-hidden': 'true' }),
        imageURL && h('div', { className: 'wb-specimen__plate' },
          !imageError && h('img', {
            src: imageURL, alt: '', loading: 'lazy', decoding: 'async',
            onLoad: (event) => { setImageState('ready'); event.currentTarget.decode?.().catch(() => {}); },
            onError: () => { setImageError(true); setImageState('error'); },
          }),
          h('span', { className: 'wb-specimen__plate-label' }, row?.kind === 'archive' ? 'Archive plate' : 'Source image')
        ),
        !imageURL && h('div', { className: `wb-specimen__text ${fontState === 'error' ? 'is-font-error' : ''}`, style: textStyle, dir, lang, 'aria-hidden': 'true' }, content),
        engine === 'diagonal' && h('span', { className: 'wb-specimen__engine-mark', 'aria-hidden': 'true' }, '↗')
      ),
      fontState === 'error' && h('div', { className: 'wb-specimen__load-error', role: 'alert' },
        h('span', null, `Font unavailable: ${fontError}`), h('button', { type: 'button', onClick: retryFont }, 'Retry font')
      ),
      font && fontState === 'loading' && h('span', { className: 'wb-specimen__loading', 'aria-live': 'polite' }, 'Loading specimen font…'),
      imageState === 'error' && h('span', { className: 'wb-specimen__image-error', role: 'status' }, 'Source image unavailable')
    ),
    h('figcaption', { className: 'wb-specimen__caption' },
      h('span', null, row?.title || 'Typography study'),
      h('span', { className: row?.kind === 'archive' ? 'wb-specimen__badge is-archive' : 'wb-specimen__badge' }, imageURL ? 'Source image' : 'Specimen preview')
    )
  );
}
