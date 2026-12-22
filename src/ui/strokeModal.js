// Zero-dependency SVG stroke order animator and guided touch trace pad modal.

import {
  STROKE_VIEWBOX_SIZE,
  STROKE_Y_OFFSET,
  buildStrokeDurations,
  clientToStrokePoint,
  matchUserStroke,
  medianToSvgPath,
  polylineLength,
} from '../plugins/strokeMatcher.js';
import { StrokeOfflineError } from '../plugins/strokeProvider.js';
import { extractHanziChars } from '../schema/tones.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TRANSFORM = `scale(1, -1) translate(0, -${STROKE_Y_OFFSET})`;

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountStrokeModal({ plugins, audio, onBlockedAudio }) {
  const backdrop = document.getElementById('strokeModal');
  const titleEl = document.getElementById('strokeModalTitle');
  const subEl = document.getElementById('strokeModalSub');
  const closeBtn = document.getElementById('strokeCloseBtn');
  const chipsWrap = document.getElementById('strokeCharChips');
  const svg = document.getElementById('strokeSvg');
  const statusEl = document.getElementById('strokeStatus');
  const fallbackLink = document.getElementById('strokeWordsHkLink');
  const animateBtn = document.getElementById('strokeAnimateBtn');
  const stepBtn = document.getElementById('strokeStepBtn');
  const clearBtn = document.getElementById('strokeClearBtn');
  const outlineBtn = document.getElementById('strokeOutlineBtn');
  const speakBtn = document.getElementById('strokeSpeakBtn');
  const cacheBtn = document.getElementById('strokeCachePhraseBtn');

  const provider = plugins.strokes;
  let activeCard = null;
  let chars = [];
  let activeChar = '';
  let charData = null;
  let fallbackMode = false;
  let showOutline = true;
  let completedCount = 0;
  let missesOnStroke = 0;
  let animToken = 0;
  let drawing = false;
  let activePointerId = null;
  let currentPoints = [];
  let liveInkPath = null;
  let layers = null;
  const cachedSet = new Set();

  function setStatus(msg, tone = '') {
    statusEl.textContent = msg;
    statusEl.className = `stroke-status text-xs${tone ? ` ${tone}` : ''}`;
  }

  function updateWordsHkLink(ch) {
    const encoded = encodeURIComponent(ch || '');
    fallbackLink.href = `https://words.hk/zidin/${encoded}`;
  }

  function cancelAnimation() {
    animToken += 1;
    if (layers?.animGroup) layers.animGroup.replaceChildren();
  }

  function buildGrid(root) {
    root.append(
      svgEl('rect', {
        x: 12,
        y: 12,
        width: STROKE_VIEWBOX_SIZE - 24,
        height: STROKE_VIEWBOX_SIZE - 24,
        rx: 28,
        fill: 'none',
        stroke: 'var(--border)',
        'stroke-width': 6,
      }),
      svgEl('line', {
        x1: 512, y1: 12, x2: 512, y2: 1012,
        stroke: 'var(--border)', 'stroke-width': 4, 'stroke-dasharray': '16 14',
      }),
      svgEl('line', {
        x1: 12, y1: 512, x2: 1012, y2: 512,
        stroke: 'var(--border)', 'stroke-width': 4, 'stroke-dasharray': '16 14',
      }),
      svgEl('line', {
        x1: 12, y1: 12, x2: 1012, y2: 1012,
        stroke: 'var(--border)', 'stroke-width': 3, 'stroke-dasharray': '14 18', opacity: 0.65,
      }),
      svgEl('line', {
        x1: 1012, y1: 12, x2: 12, y2: 1012,
        stroke: 'var(--border)', 'stroke-width': 3, 'stroke-dasharray': '14 18', opacity: 0.65,
      }),
    );
  }

  function initStage() {
    svg.replaceChildren();
    buildGrid(svg);
    const defs = svgEl('defs');
    const fallbackGroup = svgEl('g');
    const flipped = svgEl('g', { transform: TRANSFORM });
    const outlineGroup = svgEl('g');
    const completedGroup = svgEl('g');
    const animGroup = svgEl('g');
    const hintGroup = svgEl('g');
    const inkGroup = svgEl('g');

    flipped.append(outlineGroup, completedGroup, animGroup, hintGroup, inkGroup);
    svg.append(defs, fallbackGroup, flipped);
    layers = { defs, fallbackGroup, outlineGroup, completedGroup, animGroup, hintGroup, inkGroup };
  }

  function renderChips() {
    chipsWrap.replaceChildren();
    for (const ch of chars) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `char-chip${ch === activeChar ? ' active' : ''}`;
      btn.textContent = ch;
      if (cachedSet.has(ch)) {
        const dot = document.createElement('span');
        dot.className = 'char-cached-dot';
        dot.title = 'Cached offline';
        btn.append(dot);
      }
      btn.addEventListener('click', () => loadChar(ch));
      chipsWrap.append(btn);
    }
  }

  function renderGlyphLayers() {
    if (!layers) initStage();
    layers.defs.replaceChildren();
    layers.fallbackGroup.replaceChildren();
    layers.outlineGroup.replaceChildren();
    layers.completedGroup.replaceChildren();
    layers.animGroup.replaceChildren();
    layers.hintGroup.replaceChildren();
    layers.inkGroup.replaceChildren();

    outlineBtn.textContent = `Outline: ${showOutline ? 'On' : 'Off'}`;

    if (fallbackMode || !charData) {
      if (showOutline && activeChar) {
        layers.fallbackGroup.append(
          svgEl('text', {
            x: 512,
            y: 720,
            'text-anchor': 'middle',
            'font-size': 680,
            class: 'stroke-fallback-glyph',
          }, activeChar),
        );
      }
      animateBtn.disabled = true;
      stepBtn.disabled = true;
      return;
    }

    animateBtn.disabled = false;
    stepBtn.disabled = false;

    charData.strokes.forEach((d, idx) => {
      const clip = svgEl('clipPath', { id: `stroke-clip-${idx}` });
      clip.append(svgEl('path', { d }));
      layers.defs.append(clip);

      if (showOutline) {
        layers.outlineGroup.append(svgEl('path', { d, fill: 'var(--border)', opacity: 0.72 }));
      }
      if (idx < completedCount) {
        layers.completedGroup.append(svgEl('path', { d, fill: 'var(--fg)' }));
      }
    });

    if (completedCount < charData.medians.length) {
      const startPt = charData.medians[completedCount][0];
      if (Array.isArray(startPt)) {
        layers.hintGroup.append(
          svgEl('circle', {
            cx: startPt[0],
            cy: startPt[1],
            r: 22,
            fill: 'var(--primary)',
            opacity: 0.45,
          }),
        );
      }
    }
  }

  function animateSingleStroke(idx, token, durationMs, strokeColor = 'var(--primary)') {
    return new Promise((resolve) => {
      if (!charData || idx >= charData.medians.length || token !== animToken) {
        resolve(false);
        return;
      }
      const d = medianToSvgPath(charData.medians[idx]);
      const len = Math.max(1, polylineLength(charData.medians[idx]));
      const path = svgEl('path', {
        d,
        fill: 'none',
        stroke: strokeColor,
        'stroke-width': 140,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'clip-path': `url(#stroke-clip-${idx})`,
        'stroke-dasharray': len,
        'stroke-dashoffset': len,
      });
      layers.animGroup.append(path);

      const start = performance.now();
      const tick = (now) => {
        if (token !== animToken) {
          resolve(false);
          return;
        }
        const progress = Math.min(1, (now - start) / durationMs);
        path.setAttribute('stroke-dashoffset', String(len * (1 - progress)));
        if (progress < 1) {
          requestAnimationFrame(tick);
        } else {
          resolve(true);
        }
      };
      requestAnimationFrame(tick);
    });
  }

  async function animateAll() {
    if (!charData || fallbackMode) return;
    cancelAnimation();
    const token = animToken;
    layers.completedGroup.replaceChildren();
    layers.hintGroup.replaceChildren();
    layers.inkGroup.replaceChildren();
    const timings = buildStrokeDurations(charData.medians);

    for (let i = 0; i < charData.medians.length; i += 1) {
      setStatus(`Animating stroke ${i + 1} / ${charData.medians.length}`);
      const ok = await animateSingleStroke(i, token, timings[i].durationMs, 'var(--fg)');
      if (!ok) return;
      await new Promise((r) => setTimeout(r, 110));
    }

    if (token !== animToken) return;
    layers.animGroup.replaceChildren();
    completedCount = 0;
    missesOnStroke = 0;
    renderGlyphLayers();
    setStatus(`Trace stroke 1 / ${charData.medians.length} (start at the blue dot).`);
  }

  async function stepNextStroke() {
    if (!charData || fallbackMode) return;
    if (completedCount >= charData.medians.length) {
      setStatus(`Completed! ${charData.medians.length} / ${charData.medians.length} strokes ✓`, 'ok');
      return;
    }
    cancelAnimation();
    const token = animToken;
    const idx = completedCount;
    const timings = buildStrokeDurations(charData.medians);
    setStatus(`Showing stroke ${idx + 1} / ${charData.medians.length}`);
    const ok = await animateSingleStroke(idx, token, timings[idx].durationMs, 'var(--primary)');
    if (!ok || token !== animToken) return;
    completedCount += 1;
    missesOnStroke = 0;
    renderGlyphLayers();
    if (completedCount >= charData.medians.length) {
      setStatus(`Completed! ${charData.medians.length} / ${charData.medians.length} strokes ✓`, 'ok');
    } else {
      setStatus(`Stroke ${completedCount} / ${charData.medians.length} — trace the next one.`);
    }
  }

  async function loadChar(ch) {
    cancelAnimation();
    activeChar = ch;
    charData = null;
    fallbackMode = false;
    completedCount = 0;
    missesOnStroke = 0;
    updateWordsHkLink(ch);
    fallbackLink.classList.add('hidden');
    renderChips();
    initStage();
    setStatus(`Loading stroke data for ${ch}…`);

    try {
      const data = await provider.getCharStrokes(ch);
      if (activeChar !== ch) return;
      if (!data) {
        fallbackMode = true;
        renderGlyphLayers();
        fallbackLink.classList.remove('hidden');
        setStatus(`Stroke animation unavailable for ${ch} — trace freely or view on Words.hk.`, 'warn');
        return;
      }
      charData = data;
      cachedSet.add(ch);
      renderChips();
      renderGlyphLayers();
      setStatus(`Trace stroke 1 / ${data.medians.length} (${data.fromCache ? 'offline cache' : 'cached offline'}).`);
    } catch (err) {
      if (activeChar !== ch) return;
      fallbackMode = true;
      renderGlyphLayers();
      fallbackLink.classList.remove('hidden');
      const offline = err instanceof StrokeOfflineError;
      setStatus(
        offline
          ? `Offline — connect once to cache ${ch}, or trace freely.`
          : `Could not load stroke data for ${ch} — trace freely.`,
        'warn',
      );
    }
  }

  function finishStroke() {
    if (!drawing) return;
    drawing = false;
    const pts = currentPoints;
    const ink = liveInkPath;
    currentPoints = [];
    liveInkPath = null;
    activePointerId = null;

    if (fallbackMode || !charData) return;
    if (completedCount >= charData.medians.length) {
      ink?.remove();
      return;
    }

    const res = matchUserStroke(pts, charData.medians[completedCount]);
    ink?.remove();

    if (res.matched) {
      completedCount += 1;
      missesOnStroke = 0;
      renderGlyphLayers();
      if (completedCount >= charData.medians.length) {
        setStatus(`Completed! ${charData.medians.length} / ${charData.medians.length} strokes ✓`, 'ok');
      } else {
        setStatus(`Stroke ${completedCount} / ${charData.medians.length} ✓`);
      }
      return;
    }

    missesOnStroke += 1;
    const hintMsg =
      res.reason === 'wrong-direction'
        ? 'Wrong direction — start at the blue dot.'
        : res.reason === 'too-short'
          ? 'Too short — trace the full stroke.'
          : 'Follow the outline closely.';
    setStatus(hintMsg, 'warn');

    if (missesOnStroke >= 2) {
      const token = animToken;
      const timings = buildStrokeDurations(charData.medians);
      animateSingleStroke(completedCount, token, timings[completedCount].durationMs, 'var(--warning)')
        .then(() => {
          if (token === animToken) layers?.animGroup?.replaceChildren();
        });
    }
  }

  svg.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    cancelAnimation();
    drawing = true;
    activePointerId = e.pointerId;
    svg.setPointerCapture?.(e.pointerId);
    const pt = clientToStrokePoint(e.clientX, e.clientY, svg.getBoundingClientRect());
    currentPoints = [pt];
    liveInkPath = svgEl('path', {
      d: medianToSvgPath(currentPoints),
      fill: 'none',
      stroke: fallbackMode ? 'var(--fg)' : 'var(--primary)',
      'stroke-width': 36,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: fallbackMode ? 0.9 : 0.78,
    });
    layers.inkGroup.append(liveInkPath);
  });

  svg.addEventListener('pointermove', (e) => {
    if (!drawing || e.pointerId !== activePointerId) return;
    const pt = clientToStrokePoint(e.clientX, e.clientY, svg.getBoundingClientRect());
    currentPoints.push(pt);
    liveInkPath?.setAttribute('d', medianToSvgPath(currentPoints));
  });

  svg.addEventListener('pointerup', (e) => {
    if (e.pointerId === activePointerId) finishStroke();
  });
  svg.addEventListener('pointercancel', (e) => {
    if (e.pointerId === activePointerId) finishStroke();
  });

  function clearPad() {
    cancelAnimation();
    completedCount = 0;
    missesOnStroke = 0;
    renderGlyphLayers();
    if (fallbackMode || !charData) {
      setStatus(`Trace ${activeChar} freely.`);
    } else {
      setStatus(`Trace stroke 1 / ${charData.medians.length}.`);
    }
  }

  function close() {
    cancelAnimation();
    backdrop.classList.add('hidden');
    activeCard = null;
  }

  async function refreshCacheBadges() {
    if (!provider?.isCached) return;
    for (const ch of chars) {
      if (await provider.isCached(ch)) cachedSet.add(ch);
    }
    renderChips();
    const allCached = chars.length > 0 && chars.every((ch) => cachedSet.has(ch));
    cacheBtn.textContent = allCached ? 'Cached offline ✓' : 'Cache phrase';
  }

  async function open(card) {
    if (!card || !provider?.enabled) return;
    activeCard = card;
    const extracted = Array.isArray(card.strokes?.chars) && card.strokes.chars.length
      ? card.strokes.chars
      : extractHanziChars(card.hanzi);
    chars = extracted;
    if (!chars.length) return;

    titleEl.textContent = card.hanzi;
    subEl.textContent = card.jyutping || '';
    cacheBtn.textContent = 'Cache phrase';
    cachedSet.clear();
    backdrop.classList.remove('hidden');
    renderChips();
    await loadChar(chars[0]);
    refreshCacheBadges();
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !backdrop.classList.contains('hidden')) close();
  });
  animateBtn.addEventListener('click', animateAll);
  stepBtn.addEventListener('click', stepNextStroke);
  clearBtn.addEventListener('click', clearPad);
  outlineBtn.addEventListener('click', () => {
    showOutline = !showOutline;
    renderGlyphLayers();
  });
  speakBtn.addEventListener('click', () => {
    if (!activeChar) return;
    if (!audio.speak(activeChar) && typeof onBlockedAudio === 'function') onBlockedAudio();
  });
  cacheBtn.addEventListener('click', async () => {
    if (!activeCard) return;
    cacheBtn.disabled = true;
    cacheBtn.textContent = 'Caching…';
    const res = await provider.prefetchPhrase(activeCard.hanzi);
    cacheBtn.disabled = false;
    await refreshCacheBadges();
    const totalOk = res.cached + res.alreadyCached;
    if (res.failed > 0) {
      cacheBtn.textContent = `Cached ${totalOk}/${chars.length}`;
      setStatus(`Cached ${totalOk} char(s); ${res.failed} failed (offline?).`, 'warn');
    } else if (res.missing > 0) {
      cacheBtn.textContent = `Cached ${totalOk}/${chars.length}`;
      setStatus(`Cached ${totalOk} char(s); ${res.missing} unavailable in dataset.`);
    } else {
      cacheBtn.textContent = 'Cached offline ✓';
      setStatus(`All ${totalOk} character(s) cached offline ✓`, 'ok');
    }
  });

  return { open, close };
}
