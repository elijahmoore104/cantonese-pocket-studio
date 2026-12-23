// Modular Canto Pocket Pals renderer (Editorial Paper-Cut SVG, strictly XSS-safe DOM).

const SVG_NS = 'http://www.w3.org/2000/svg';

export const MASCOT_IDS = Object.freeze(['lorikeet']);
export const MASCOT_MOODS = Object.freeze(['wave', 'listen', 'cheer', 'encourage']);
export const MASCOT_STYLE_NAME = 'Editorial Paper-Cut';

export const MASCOT_CATALOG = Object.freeze([
  Object.freeze({
    id: 'lorikeet',
    name: 'Rainbow Lorikeet',
    subtitle: 'Editorial Paper-Cut · Trial Pal',
    available: true,
  }),
  Object.freeze({
    id: 'cat',
    name: 'Café Cat',
    subtitle: 'Editorial Paper-Cut · Next slot',
    available: false,
  }),
  Object.freeze({
    id: 'collie',
    name: 'Border Collie',
    subtitle: 'Editorial Paper-Cut · Next slot',
    available: false,
  }),
]);

// Rich indigo head keeps strong contrast against the warm Milk Tea & Neon theme.
export const MASCOT_PALETTE = Object.freeze({
  headTop: '#1e3a8a',
  headBottom: '#2b4cb8',
  headHighlight: '#0e7490',
  headShadow: '#172554',
  belly: '#1e3a8a',
  chestTop: '#ef4444',
  chestMid: '#f97316',
  gold: '#f4b942',
  bodyTop: '#15803d',
  bodyBottom: '#0f766e',
  mint: '#2dd4bf',
  beakLight: '#fb923c',
  beakDark: '#c2410c',
  ink: '#29201a',
  eyeRing: '#ffffff',
});

let instanceSeq = 0;

function svgNode(doc, tag, attrs = {}) {
  const node = typeof doc.createElementNS === 'function'
    ? doc.createElementNS(SVG_NS, tag)
    : doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === '') continue;
    if (typeof node.setAttribute === 'function') {
      node.setAttribute(k, String(v));
    } else {
      node[k] = String(v);
    }
  }
  return node;
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function normaliseMascotId(id) {
  return MASCOT_IDS.includes(id) ? id : 'lorikeet';
}

export function normaliseMascotMood(mood) {
  return MASCOT_MOODS.includes(mood) ? mood : 'wave';
}

function appendMoodProps(doc, group, mood) {
  const p = MASCOT_PALETTE;
  if (mood === 'wave') {
    group.append(
      svgNode(doc, 'path', {
        d: 'M101 26 L107 20 M106 34 L113 31',
        stroke: p.gold,
        'stroke-width': 2.8,
        'stroke-linecap': 'round',
        fill: 'none',
      }),
    );
  } else if (mood === 'listen') {
    group.append(
      svgNode(doc, 'path', {
        class: 'mascot-arc-1',
        d: 'M95 28 C102 35 102 47 95 54',
        stroke: p.mint,
        'stroke-width': 3,
        'stroke-linecap': 'round',
        fill: 'none',
      }),
      svgNode(doc, 'path', {
        class: 'mascot-arc-2',
        d: 'M104 22 C113 33 113 49 104 60',
        stroke: p.gold,
        'stroke-width': 2.6,
        'stroke-linecap': 'round',
        fill: 'none',
      }),
    );
  } else if (mood === 'cheer') {
    group.append(
      svgNode(doc, 'path', {
        d: 'M18 24 L20 18 L22 24 L28 26 L22 28 L20 34 L18 28 L12 26 Z',
        fill: p.gold,
      }),
      svgNode(doc, 'path', {
        d: 'M102 18 L103.5 14 L105 18 L109 19.5 L105 21 L103.5 25 L102 21 L98 19.5 Z',
        fill: p.chestTop,
      }),
      svgNode(doc, 'circle', { cx: 95, cy: 34, r: 3, fill: p.mint }),
    );
  } else if (mood === 'encourage') {
    group.append(
      svgNode(doc, 'path', {
        d: 'M98 28 C98 23 92 22 92 27 C92 31 98 35 98 35 C98 35 104 31 104 27 C104 22 98 23 98 28 Z',
        fill: p.chestTop,
        opacity: 0.92,
      }),
    );
  }
}

function renderLorikeet(doc, { mood, uid }) {
  const p = MASCOT_PALETTE;
  const defs = svgNode(doc, 'defs');

  const bodyGrad = svgNode(doc, 'linearGradient', { id: `${uid}-body`, x1: 0, y1: 0, x2: 1, y2: 1 });
  bodyGrad.append(
    svgNode(doc, 'stop', { offset: '0%', 'stop-color': p.bodyTop }),
    svgNode(doc, 'stop', { offset: '100%', 'stop-color': p.bodyBottom }),
  );

  const chestGrad = svgNode(doc, 'linearGradient', { id: `${uid}-chest`, x1: 0, y1: 0, x2: 0, y2: 1 });
  chestGrad.append(
    svgNode(doc, 'stop', { offset: '0%', 'stop-color': p.chestTop }),
    svgNode(doc, 'stop', { offset: '55%', 'stop-color': p.chestMid }),
    svgNode(doc, 'stop', { offset: '100%', 'stop-color': p.gold }),
  );

  const headGrad = svgNode(doc, 'linearGradient', { id: `${uid}-head`, x1: 0, y1: 0, x2: 1, y2: 1 });
  headGrad.append(
    svgNode(doc, 'stop', { offset: '0%', 'stop-color': p.headTop }),
    svgNode(doc, 'stop', { offset: '100%', 'stop-color': p.headBottom }),
  );

  const shadowFilter = svgNode(doc, 'filter', { id: `${uid}-sh`, x: '-12%', y: '-12%', width: '130%', height: '130%' });
  shadowFilter.append(
    svgNode(doc, 'feDropShadow', { dx: 1, dy: 1.5, stdDeviation: 1.3, 'flood-color': p.ink, 'flood-opacity': 0.2 }),
  );

  defs.append(bodyGrad, chestGrad, headGrad, shadowFilter);

  const shadow = svgNode(doc, 'ellipse', { cx: 61, cy: 109, rx: 26, ry: 4.5, fill: 'var(--fg)', opacity: 0.12 });
  const animGroup = svgNode(doc, 'g', { class: `mascot-mood-${mood}` });
  const tilt = mood === 'encourage' ? 'rotate(-7 60 68)' : mood === 'listen' ? 'rotate(4 60 68)' : '';
  const bodyGroup = svgNode(doc, 'g', { transform: tilt });

  // Tail wedges & sleek legs
  bodyGroup.append(
    svgNode(doc, 'polygon', { points: '62,79 102,108 90,109 53,84', fill: p.mint }),
    svgNode(doc, 'polygon', { points: '60,82 95,103 83,104 51,86', fill: p.gold }),
    svgNode(doc, 'path', { d: 'M52 93 L50 106 L44 106 M50 106 L55 106', stroke: 'var(--muted)', 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' }),
    svgNode(doc, 'path', { d: 'M64 93 L63 106 L58 106 M63 106 L68 106', stroke: 'var(--muted)', 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' }),
  );

  // Silhouette body
  bodyGroup.append(
    svgNode(doc, 'path', {
      d: 'M40 31 C42 18 59 15 67 27 C75 40 83 62 79 81 C74 96 50 99 42 86 C35 74 37 49 40 31 Z',
      fill: `url(#${uid}-body)`,
    }),
  );

  // Layered paper-cut chest scallops
  const chestLayer = svgNode(doc, 'g', { filter: `url(#${uid}-sh)` });
  chestLayer.append(
    svgNode(doc, 'path', { d: 'M39 43 C48 41 62 46 66 59 C68 68 61 78 46 77 C39 67 37 54 39 43 Z', fill: `url(#${uid}-chest)` }),
    svgNode(doc, 'path', { d: 'M42 47 C51 46 60 51 62 59 C54 62 44 60 40 55 Z', fill: p.chestTop }),
    svgNode(doc, 'path', { d: 'M41 59 C50 61 59 60 64 56 C65 65 59 71 45 70 Z', fill: p.gold }),
  );
  bodyGroup.append(chestLayer);

  // Deep indigo belly band + Pineapple Bun Gold collar
  bodyGroup.append(
    svgNode(doc, 'path', { d: 'M43 72 C53 75 63 73 70 68 C71 80 63 90 50 88 C44 84 42 78 43 72 Z', fill: p.belly, opacity: 0.94 }),
    svgNode(doc, 'path', { d: 'M41 39 C49 45 64 41 69 32 L71 39 C64 48 48 50 40 44 Z', fill: p.gold }),
  );

  // Deep indigo face/head cap (high contrast against Milk Tea & Neon surfaces)
  bodyGroup.append(
    svgNode(doc, 'path', {
      d: 'M39 34 C38 20 55 15 66 25 C69 30 67 36 62 39 C53 43 42 41 39 34 Z',
      fill: `url(#${uid}-head)`,
    }),
    svgNode(doc, 'path', {
      d: 'M43 22 C50 17 59 19 64 26 C57 25 49 27 43 32 Z',
      fill: p.headHighlight,
      opacity: 0.55,
    }),
    svgNode(doc, 'path', {
      d: 'M41 35 C47 39 58 40 65 34 C62 39 51 43 41 38 Z',
      fill: p.headShadow,
      opacity: 0.45,
    }),
  );

  // Curved layered paper-cut wing
  const wingTransform = mood === 'cheer' ? 'rotate(-26 60 52)' : mood === 'listen' ? 'rotate(-10 60 52)' : '';
  const wingGroup = svgNode(doc, 'g', { filter: `url(#${uid}-sh)`, transform: wingTransform });
  wingGroup.append(
    svgNode(doc, 'path', { d: 'M58 49 C74 49 87 64 93 89 C79 84 65 76 58 63 C55 57 55 52 58 49 Z', fill: p.bodyTop }),
    svgNode(doc, 'path', { d: 'M61 53 C72 54 81 62 84 72 C73 69 63 63 60 56 Z', fill: p.gold }),
    svgNode(doc, 'path', { d: 'M68 68 C77 70 84 76 89 85 C78 82 70 76 66 70 Z', fill: p.headTop, opacity: 0.92 }),
  );
  bodyGroup.append(wingGroup);

  // Curved editorial orange beak
  bodyGroup.append(
    svgNode(doc, 'path', { d: 'M40 27 C31 28 27 35 31 40 C34 40 37 36 42 35 Z', fill: p.beakLight }),
    svgNode(doc, 'path', { d: 'M31 40 C34 39 37 36 42 35 L40 32 C35 33 32 36 31 40 Z', fill: p.beakDark }),
  );

  // Mood-reactive eye
  if (mood === 'cheer') {
    bodyGroup.append(
      svgNode(doc, 'path', {
        d: 'M44 31 Q49 25 54 31',
        stroke: p.eyeRing,
        'stroke-width': 2.8,
        'stroke-linecap': 'round',
        fill: 'none',
      }),
    );
  } else {
    bodyGroup.append(
      svgNode(doc, 'circle', { cx: 49, cy: 30, r: 4.2, fill: p.eyeRing }),
      svgNode(doc, 'circle', { cx: 48.5, cy: mood === 'encourage' ? 31 : 30, r: 2.5, fill: p.ink }),
      svgNode(doc, 'circle', { cx: 49.4, cy: 29, r: 0.95, fill: p.eyeRing }),
    );
    if (mood === 'encourage') {
      bodyGroup.append(
        svgNode(doc, 'path', {
          d: 'M44.5 24.5 Q49 22.2 53.5 25',
          stroke: p.eyeRing,
          'stroke-width': 1.6,
          'stroke-linecap': 'round',
          opacity: 0.85,
          fill: 'none',
        }),
      );
    }
  }

  animGroup.append(bodyGroup);
  appendMoodProps(doc, animGroup, mood);
  return [defs, shadow, animGroup];
}

const MASCOT_RENDERERS = {
  lorikeet: renderLorikeet,
};

export function createMascotSvg({
  mascotId = 'lorikeet',
  mood = 'wave',
  size = 64,
  label,
  doc = globalThis.document,
} = {}) {
  const id = normaliseMascotId(mascotId);
  const activeMood = normaliseMascotMood(mood);
  const uid = `cps-pal-${++instanceSeq}`;
  const ariaLabel = label || `Canto Pocket Pal: Rainbow Lorikeet (${activeMood})`;

  const svg = svgNode(doc, 'svg', {
    viewBox: '0 0 120 120',
    width: size,
    height: size,
    class: 'mascot-svg',
    role: label === '' ? undefined : 'img',
    'aria-label': label === '' ? undefined : ariaLabel,
    'aria-hidden': label === '' ? 'true' : undefined,
  });

  const renderer = MASCOT_RENDERERS[id] || MASCOT_RENDERERS.lorikeet;
  const parts = renderer(doc, { mood: activeMood, uid });
  svg.append(...parts);
  return svg;
}

export function createMascotCallout({
  mascotId = 'lorikeet',
  mood = 'wave',
  text = '',
  size = 48,
  compact = false,
  doc = globalThis.document,
} = {}) {
  const wrap = el(doc, 'div', compact ? 'mascot-reaction-strip' : 'mascot-reaction-row');
  wrap.append(createMascotSvg({ mascotId, mood, size, doc }));
  if (text) {
    wrap.append(el(doc, 'span', compact ? 'text-xs font-medium' : 'mascot-bubble text-xs font-medium', text));
  }
  return wrap;
}
