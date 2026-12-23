// Modular Canto Pocket Pals renderer (Editorial Paper-Cut SVG, strictly XSS-safe DOM).

const SVG_NS = 'http://www.w3.org/2000/svg';

export const MASCOT_IDS = Object.freeze(['lorikeet', 'cat', 'collie']);
export const MASCOT_MOODS = Object.freeze(['wave', 'listen', 'cheer', 'encourage']);
export const MASCOT_STYLE_NAME = 'Editorial Paper-Cut';

export const MASCOT_CATALOG = Object.freeze([
  Object.freeze({
    id: 'lorikeet',
    name: 'Rainbow Lorikeet',
    subtitle: 'Editorial Paper-Cut · Listening bird',
    available: true,
  }),
  Object.freeze({
    id: 'cat',
    name: 'Café Cat',
    subtitle: 'Editorial Paper-Cut · Study companion',
    available: true,
  }),
  Object.freeze({
    id: 'collie',
    name: 'Border Collie',
    subtitle: 'Editorial Paper-Cut · Attentive buddy',
    available: true,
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

export const CAT_PALETTE = Object.freeze({
  furTop: '#f6e2c6',
  furBottom: '#e5c191',
  gingerTop: '#ea580c',
  gingerBottom: '#d97706',
  innerEar: '#fb7185',
  nose: '#ef4444',
  muzzle: '#fff9f0',
  bookCover: '#1e3a8a',
  bookPage: '#fff9f0',
  bookLine: '#d6c2a5',
  bookmark: '#0d9488',
  ink: '#29201a',
  eyeRing: '#ffffff',
});

export const COLLIE_PALETTE = Object.freeze({
  coatTop: '#3b4a62',
  coatBottom: '#1e293b',
  coatSheen: '#475569',
  whiteTop: '#fbf8f3',
  whiteBottom: '#e5ddd0',
  collar: '#0d9488',
  bell: '#f4b942',
  bellRing: '#b45309',
  tongue: '#fb7185',
  ink: '#29201a',
  eyeRing: '#fbf8f3',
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

export function getMascotMeta(id) {
  const activeId = normaliseMascotId(id);
  return MASCOT_CATALOG.find((item) => item.id === activeId) || MASCOT_CATALOG[0];
}

function appendLinearGradient(doc, defs, id, stops, coords = { x1: 0, y1: 0, x2: 1, y2: 1 }) {
  const grad = svgNode(doc, 'linearGradient', { id, ...coords });
  for (const [offset, color] of stops) {
    grad.append(svgNode(doc, 'stop', { offset, 'stop-color': color }));
  }
  defs.append(grad);
}

function appendDropShadow(doc, defs, id, color = MASCOT_PALETTE.ink, opacity = 0.2) {
  const filter = svgNode(doc, 'filter', { id, x: '-12%', y: '-12%', width: '130%', height: '130%' });
  filter.append(
    svgNode(doc, 'feDropShadow', { dx: 1, dy: 1.5, stdDeviation: 1.3, 'flood-color': color, 'flood-opacity': opacity }),
  );
  defs.append(filter);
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

  appendLinearGradient(doc, defs, `${uid}-body`, [['0%', p.bodyTop], ['100%', p.bodyBottom]]);
  appendLinearGradient(
    doc,
    defs,
    `${uid}-chest`,
    [['0%', p.chestTop], ['55%', p.chestMid], ['100%', p.gold]],
    { x1: 0, y1: 0, x2: 0, y2: 1 },
  );
  appendLinearGradient(doc, defs, `${uid}-head`, [['0%', p.headTop], ['100%', p.headBottom]]);
  appendDropShadow(doc, defs, `${uid}-sh`, p.ink, 0.2);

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

function renderCat(doc, { mood, uid }) {
  const c = CAT_PALETTE;
  const defs = svgNode(doc, 'defs');

  appendLinearGradient(
    doc,
    defs,
    `${uid}-cat-fur`,
    [['0%', c.furTop], ['100%', c.furBottom]],
    { x1: 0, y1: 0, x2: 0, y2: 1 },
  );
  appendLinearGradient(doc, defs, `${uid}-cat-ginger`, [['0%', c.gingerTop], ['100%', c.gingerBottom]]);
  appendLinearGradient(doc, defs, `${uid}-cat-book`, [['0%', c.bookCover], ['100%', '#2b4cb8']]);
  appendDropShadow(doc, defs, `${uid}-sh`, c.ink, 0.2);

  const shadow = svgNode(doc, 'ellipse', { cx: 60, cy: 109, rx: 32, ry: 4.5, fill: 'var(--fg)', opacity: 0.12 });
  const animGroup = svgNode(doc, 'g', { class: `mascot-mood-${mood}` });
  const tilt = mood === 'encourage' ? 'rotate(-6 60 66)' : mood === 'listen' ? 'rotate(4 60 66)' : '';
  const bodyGroup = svgNode(doc, 'g', { transform: tilt });

  // Curling striped tabby tail
  bodyGroup.append(
    svgNode(doc, 'path', {
      d: 'M81 89 C99 86 107 67 99 56 C95 51 89 55 91 61 C94 68 87 77 77 79 Z',
      fill: `url(#${uid}-cat-ginger)`,
    }),
    svgNode(doc, 'path', {
      d: 'M92 66 L98 63 M91 74 L97 74 M85 80 L89 85',
      stroke: c.furTop,
      'stroke-width': 2.6,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
  );

  // Cream torso with ginger shoulder patches
  bodyGroup.append(
    svgNode(doc, 'path', {
      d: 'M36 92 C36 69 46 58 60 58 C74 58 84 69 84 92 Z',
      fill: `url(#${uid}-cat-fur)`,
    }),
    svgNode(doc, 'path', {
      d: 'M36 86 C38 72 44 65 51 64 C49 74 44 82 36 88 Z',
      fill: `url(#${uid}-cat-ginger)`,
      opacity: 0.88,
    }),
    svgNode(doc, 'path', {
      d: 'M84 86 C82 72 76 65 69 64 C71 74 76 82 84 88 Z',
      fill: `url(#${uid}-cat-ginger)`,
      opacity: 0.88,
    }),
  );

  // Pointed paper-cut ears
  bodyGroup.append(
    svgNode(doc, 'path', { d: 'M32 46 L35 19 L55 32 Z', fill: `url(#${uid}-cat-ginger)` }),
    svgNode(doc, 'path', { d: 'M36 41 L38 25 L49 33 Z', fill: c.innerEar, opacity: 0.9 }),
    svgNode(doc, 'path', { d: 'M88 46 L85 19 L65 32 Z', fill: `url(#${uid}-cat-ginger)` }),
    svgNode(doc, 'path', { d: 'M84 41 L82 25 L71 33 Z', fill: c.innerEar, opacity: 0.9 }),
  );

  // Rounded layered cat head
  const headLayer = svgNode(doc, 'g', { filter: `url(#${uid}-sh)` });
  headLayer.append(
    svgNode(doc, 'ellipse', { cx: 60, cy: 48, rx: 28, ry: 23, fill: `url(#${uid}-cat-fur)` }),
    svgNode(doc, 'path', {
      d: 'M46 29 C55 25 65 25 74 29 C70 36 50 36 46 29 Z',
      fill: `url(#${uid}-cat-ginger)`,
      opacity: 0.92,
    }),
    svgNode(doc, 'path', {
      d: 'M53 26 L53 33 M60 25 L60 35 M67 26 L67 33',
      stroke: c.furTop,
      'stroke-width': 2.2,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
    svgNode(doc, 'ellipse', { cx: 60, cy: 56, rx: 13.5, ry: 8.5, fill: c.muzzle, opacity: 0.78 }),
  );
  bodyGroup.append(headLayer);

  // Expressive mood eyes
  if (mood === 'cheer') {
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M41 47 Q46 40 51 47', stroke: c.ink, 'stroke-width': 2.8, 'stroke-linecap': 'round', fill: 'none' }),
      svgNode(doc, 'path', { d: 'M69 47 Q74 40 79 47', stroke: c.ink, 'stroke-width': 2.8, 'stroke-linecap': 'round', fill: 'none' }),
    );
  } else {
    const eyeRadius = mood === 'listen' ? 4.8 : 4.2;
    const pupilY = mood === 'encourage' ? 47.5 : 46.5;
    for (const cx of [46, 74]) {
      bodyGroup.append(
        svgNode(doc, 'circle', { cx, cy: 46.5, r: eyeRadius, fill: c.ink }),
        svgNode(doc, 'circle', { cx: cx - 1.3, cy: pupilY - 1.6, r: 1.5, fill: c.eyeRing }),
      );
    }
    if (mood === 'encourage') {
      bodyGroup.append(
        svgNode(doc, 'path', { d: 'M41 40 Q46 37.5 51 40.5', stroke: c.ink, 'stroke-width': 1.7, 'stroke-linecap': 'round', opacity: 0.75, fill: 'none' }),
        svgNode(doc, 'path', { d: 'M69 40.5 Q74 37.5 79 40', stroke: c.ink, 'stroke-width': 1.7, 'stroke-linecap': 'round', opacity: 0.75, fill: 'none' }),
      );
    }
  }

  // Nose, :3 mouth, and whiskers
  bodyGroup.append(
    svgNode(doc, 'path', { d: 'M56.5 52 L63.5 52 L60 56 Z', fill: c.nose }),
    svgNode(doc, 'path', { d: 'M53.5 58 Q56.8 62.5 60 57 Q63.2 62.5 66.5 58', stroke: c.ink, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }),
    svgNode(doc, 'path', { d: 'M30 51 L41 53 M29 56 L41 56 M32 61 L42 59', stroke: c.ink, 'stroke-width': 1.5, 'stroke-linecap': 'round', opacity: 0.55, fill: 'none' }),
    svgNode(doc, 'path', { d: 'M90 51 L79 53 M91 56 L79 56 M88 61 L78 59', stroke: c.ink, 'stroke-width': 1.5, 'stroke-linecap': 'round', opacity: 0.55, fill: 'none' }),
  );

  // Open Harbour Indigo study notebook across lower foreground
  const bookLayer = svgNode(doc, 'g', { filter: `url(#${uid}-sh)` });
  bookLayer.append(
    svgNode(doc, 'polygon', { points: '19,86 60,92 60,106 23,100', fill: `url(#${uid}-cat-book)` }),
    svgNode(doc, 'polygon', { points: '101,86 60,92 60,106 97,100', fill: `url(#${uid}-cat-book)` }),
    svgNode(doc, 'path', { d: 'M24 83 C36 80 48 82 60 88 L60 101 C48 96 36 94 24 96 Z', fill: c.bookPage }),
    svgNode(doc, 'path', { d: 'M96 83 C84 80 72 82 60 88 L60 101 C72 96 84 94 96 96 Z', fill: c.bookPage }),
    svgNode(doc, 'line', { x1: 60, y1: 88, x2: 60, y2: 103, stroke: c.bookLine, 'stroke-width': 1.6 }),
    svgNode(doc, 'path', { d: 'M31 88 L50 90 M31 92 L48 94', stroke: c.bookLine, 'stroke-width': 1.5, 'stroke-linecap': 'round', fill: 'none' }),
    svgNode(doc, 'path', { d: 'M89 88 L70 90 M89 92 L72 94', stroke: c.bookLine, 'stroke-width': 1.5, 'stroke-linecap': 'round', fill: 'none' }),
    svgNode(doc, 'path', { d: 'M65 89 L69 88 L69 107 L67 104 L65 107 Z', fill: c.bookmark }),
  );
  bodyGroup.append(bookLayer);

  // Mood-reactive paws
  const pawLeft = () => svgNode(doc, 'ellipse', { cx: 43, cy: 84, rx: 8, ry: 5.5, fill: c.furTop, filter: `url(#${uid}-sh)` });
  const pawRight = () => svgNode(doc, 'ellipse', { cx: 77, cy: 84, rx: 8, ry: 5.5, fill: c.furTop, filter: `url(#${uid}-sh)` });

  if (mood === 'wave') {
    bodyGroup.append(
      pawLeft(),
      svgNode(doc, 'path', { d: 'M81 66 C87 57 96 60 94 70 C92 76 84 77 79 72 Z', fill: c.furTop, filter: `url(#${uid}-sh)` }),
      svgNode(doc, 'circle', { cx: 88.5, cy: 66.5, r: 2.3, fill: c.innerEar, opacity: 0.85 }),
    );
  } else if (mood === 'cheer') {
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M39 66 C33 57 24 60 26 70 C28 76 36 77 41 72 Z', fill: c.furTop, filter: `url(#${uid}-sh)` }),
      svgNode(doc, 'circle', { cx: 31.5, cy: 66.5, r: 2.3, fill: c.innerEar, opacity: 0.85 }),
      svgNode(doc, 'path', { d: 'M81 66 C87 57 96 60 94 70 C92 76 84 77 79 72 Z', fill: c.furTop, filter: `url(#${uid}-sh)` }),
      svgNode(doc, 'circle', { cx: 88.5, cy: 66.5, r: 2.3, fill: c.innerEar, opacity: 0.85 }),
    );
  } else {
    bodyGroup.append(pawLeft(), pawRight());
  }

  animGroup.append(bodyGroup);
  appendMoodProps(doc, animGroup, mood);
  return [defs, shadow, animGroup];
}

function renderCollie(doc, { mood, uid }) {
  const d = COLLIE_PALETTE;
  const defs = svgNode(doc, 'defs');

  appendLinearGradient(
    doc,
    defs,
    `${uid}-col-coat`,
    [['0%', d.coatTop], ['100%', d.coatBottom]],
    { x1: 0, y1: 0, x2: 1, y2: 1 },
  );
  appendLinearGradient(
    doc,
    defs,
    `${uid}-col-white`,
    [['0%', d.whiteTop], ['100%', d.whiteBottom]],
    { x1: 0, y1: 0, x2: 0, y2: 1 },
  );
  appendDropShadow(doc, defs, `${uid}-sh`, d.ink, 0.22);

  const shadow = svgNode(doc, 'ellipse', { cx: 60, cy: 109, rx: 30, ry: 4.5, fill: 'var(--fg)', opacity: 0.12 });
  const animGroup = svgNode(doc, 'g', { class: `mascot-mood-${mood}` });
  const tilt = mood === 'encourage' ? 'rotate(-7 60 64)' : mood === 'listen' ? 'rotate(5 60 64)' : '';
  const bodyGroup = svgNode(doc, 'g', { transform: tilt });

  // Fluffy tail with warm ivory tip
  bodyGroup.append(
    svgNode(doc, 'path', {
      d: 'M76 89 C94 86 103 70 99 58 C94 64 89 72 78 76 Z',
      fill: `url(#${uid}-col-coat)`,
    }),
    svgNode(doc, 'path', {
      d: 'M91 69 C97 66 100 62 99 58 C95 60 91 64 88 68 Z',
      fill: `url(#${uid}-col-white)`,
    }),
  );

  // Sitting slate-charcoal body
  bodyGroup.append(
    svgNode(doc, 'path', {
      d: 'M34 104 C33 78 44 63 60 63 C76 63 87 78 86 104 Z',
      fill: `url(#${uid}-col-coat)`,
    }),
    svgNode(doc, 'path', {
      d: 'M39 79 C43 72 49 69 54 71 C49 80 43 87 36 93 Z',
      fill: d.coatSheen,
      opacity: 0.45,
    }),
  );

  // Fluffy scalloped warm-ivory chest ruff
  const ruffLayer = svgNode(doc, 'g', { filter: `url(#${uid}-sh)` });
  ruffLayer.append(
    svgNode(doc, 'path', {
      d: 'M42 64 C49 61 71 61 78 64 C81 74 74 88 60 93 C46 88 39 74 42 64 Z',
      fill: `url(#${uid}-col-white)`,
    }),
    svgNode(doc, 'path', {
      d: 'M49 76 C53 84 67 84 71 76 C67 88 63 92 60 93 C57 92 53 88 49 76 Z',
      fill: d.whiteBottom,
      opacity: 0.75,
    }),
  );
  bodyGroup.append(ruffLayer);

  // Neat ivory front legs & paws
  const pawsLayer = svgNode(doc, 'g', { filter: `url(#${uid}-sh)` });
  pawsLayer.append(
    svgNode(doc, 'path', { d: 'M43 85 L41 105 C41 108 50 108 51 105 L53 86 Z', fill: `url(#${uid}-col-white)` }),
    svgNode(doc, 'path', { d: 'M77 85 L79 105 C79 108 70 108 69 105 L67 86 Z', fill: `url(#${uid}-col-white)` }),
    svgNode(doc, 'path', { d: 'M44.5 104 L44.5 107 M48 104 L48 107 M72 104 L72 107 M75.5 104 L75.5 107', stroke: d.coatTop, 'stroke-width': 1.2, 'stroke-linecap': 'round', opacity: 0.35, fill: 'none' }),
  );
  bodyGroup.append(pawsLayer);

  // Café Tile Teal collar + Pineapple Bun Gold bell
  bodyGroup.append(
    svgNode(doc, 'path', {
      d: 'M41 62 Q60 72 79 62 L77 68 Q60 78 43 68 Z',
      fill: d.collar,
    }),
    svgNode(doc, 'circle', { cx: 60, cy: 73.5, r: 5.2, fill: d.bell, filter: `url(#${uid}-sh)` }),
    svgNode(doc, 'circle', { cx: 60, cy: 73.5, r: 2.1, fill: d.bellRing, opacity: 0.45 }),
    svgNode(doc, 'circle', { cx: 58.5, cy: 71.8, r: 1.1, fill: d.whiteTop, opacity: 0.85 }),
  );

  // Signature Border Collie ears (both perked when listening, relaxed when encouraging, asymmetric otherwise)
  if (mood === 'listen') {
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M37 42 L29 14 L52 28 Z', fill: `url(#${uid}-col-coat)` }),
      svgNode(doc, 'path', { d: 'M39 38 L34 21 L47 30 Z', fill: d.coatSheen, opacity: 0.6 }),
      svgNode(doc, 'path', { d: 'M83 42 L91 14 L68 28 Z', fill: `url(#${uid}-col-coat)` }),
      svgNode(doc, 'path', { d: 'M81 38 L86 21 L73 30 Z', fill: d.coatSheen, opacity: 0.6 }),
    );
  } else if (mood === 'encourage') {
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M49 28 C37 22 24 27 25 45 C31 40 38 38 44 41 Z', fill: `url(#${uid}-col-coat)` }),
      svgNode(doc, 'path', { d: 'M71 28 C83 22 96 27 95 45 C89 40 82 38 76 41 Z', fill: `url(#${uid}-col-coat)` }),
    );
  } else {
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M37 42 L31 15 L52 29 Z', fill: `url(#${uid}-col-coat)` }),
      svgNode(doc, 'path', { d: 'M39 38 L35 22 L47 30 Z', fill: d.coatSheen, opacity: 0.6 }),
      svgNode(doc, 'path', { d: 'M70 29 C81 21 92 26 90 42 C85 37 80 35 76 38 Z', fill: `url(#${uid}-col-coat)` }),
      svgNode(doc, 'path', { d: 'M77 32 C84 29 90 32 90 42 C85 39 81 39 78 41 Z', fill: d.coatSheen, opacity: 0.55 }),
    );
  }

  // Head with crisp vertical ivory facial blaze
  const headLayer = svgNode(doc, 'g', { filter: `url(#${uid}-sh)` });
  headLayer.append(
    svgNode(doc, 'path', {
      d: 'M34 49 C33 28 46 21 60 21 C74 21 87 28 86 49 C86 64 74 71 60 71 C46 71 34 64 34 49 Z',
      fill: `url(#${uid}-col-coat)`,
    }),
    svgNode(doc, 'path', {
      d: 'M40 28 C47 22 54 22 58 24 C50 27 43 32 39 39 Z',
      fill: d.coatSheen,
      opacity: 0.45,
    }),
    svgNode(doc, 'path', {
      d: 'M56 21 C60 20 64 21 64 21 L65 44 C73 46 77 52 74 61 C69 68 51 68 46 61 C43 52 47 46 55 44 Z',
      fill: `url(#${uid}-col-white)`,
    }),
  );
  bodyGroup.append(headLayer);

  // Mood-reactive eyes
  if (mood === 'cheer') {
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M42 46 Q47 39 52 46', stroke: d.eyeRing, 'stroke-width': 2.8, 'stroke-linecap': 'round', fill: 'none' }),
      svgNode(doc, 'path', { d: 'M68 46 Q73 39 78 46', stroke: d.eyeRing, 'stroke-width': 2.8, 'stroke-linecap': 'round', fill: 'none' }),
    );
  } else {
    const rOuter = mood === 'listen' ? 5.1 : 4.6;
    const pupilY = mood === 'encourage' ? 46.5 : 45.5;
    for (const cx of [47, 73]) {
      bodyGroup.append(
        svgNode(doc, 'circle', { cx, cy: 45.5, r: rOuter, fill: d.eyeRing }),
        svgNode(doc, 'circle', { cx, cy: pupilY, r: 2.7, fill: d.ink }),
        svgNode(doc, 'circle', { cx: cx + 1, cy: pupilY - 1.2, r: 1, fill: d.eyeRing }),
      );
    }
    if (mood === 'encourage') {
      bodyGroup.append(
        svgNode(doc, 'path', { d: 'M42 39.2 Q47 36.8 52 39.8', stroke: d.eyeRing, 'stroke-width': 1.7, 'stroke-linecap': 'round', opacity: 0.85, fill: 'none' }),
        svgNode(doc, 'path', { d: 'M68 39.8 Q73 36.8 78 39.2', stroke: d.eyeRing, 'stroke-width': 1.7, 'stroke-linecap': 'round', opacity: 0.85, fill: 'none' }),
      );
    }
  }

  // Expressive nose, smile, and tongue peek
  bodyGroup.append(
    svgNode(doc, 'path', { d: 'M54 51 Q60 47 66 51 Q65 57 60 58 Q55 57 54 51 Z', fill: d.ink }),
    svgNode(doc, 'circle', { cx: 58.2, cy: 50.8, r: 1.1, fill: d.whiteTop, opacity: 0.7 }),
  );
  if (mood === 'cheer' || mood === 'wave') {
    const tongueBottom = mood === 'cheer' ? 70 : 67.5;
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M53 60 Q60 66 67 60', stroke: d.ink, 'stroke-width': 2, 'stroke-linecap': 'round', fill: 'none' }),
      svgNode(doc, 'path', { d: `M57 62 Q60 ${tongueBottom} 63 62 Z`, fill: d.tongue }),
    );
  } else {
    bodyGroup.append(
      svgNode(doc, 'path', { d: 'M54 60 Q60 64 66 60', stroke: d.ink, 'stroke-width': 2, 'stroke-linecap': 'round', fill: 'none' }),
    );
  }

  animGroup.append(bodyGroup);
  appendMoodProps(doc, animGroup, mood);
  return [defs, shadow, animGroup];
}

const MASCOT_RENDERERS = {
  lorikeet: renderLorikeet,
  cat: renderCat,
  collie: renderCollie,
};

export function createMascotSvg({
  mascotId = 'lorikeet',
  mood = 'wave',
  size = 64,
  label,
  doc = globalThis.document,
} = {}) {
  const id = normaliseMascotId(mascotId);
  const meta = getMascotMeta(id);
  const activeMood = normaliseMascotMood(mood);
  const uid = `cps-pal-${++instanceSeq}`;
  const ariaLabel = label || `Canto Pocket Pal: ${meta.name} (${activeMood})`;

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
