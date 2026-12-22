// Tone Guide tab rendering Chao pitch chart SVG and interactive tone cards from TONE_MAP.

import { TONE_MAP } from '../schema/tones.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, String(val));
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountToneGuideView({ audio, onBlockedAudio }) {
  const svg = document.getElementById('toneChart');
  const cardsWrap = document.getElementById('toneCards');
  let rendered = false;

  function draw() {
    if (rendered) return;
    rendered = true;
    const yFor = (lvl) => 22 + (5 - lvl) * 30;

    svg.replaceChildren();
    for (const lvl of [5, 4, 3, 2, 1]) {
      svg.append(
        svgEl('line', {
          x1: 28,
          y1: yFor(lvl),
          x2: 345,
          y2: yFor(lvl),
          stroke: 'var(--border)',
          'stroke-dasharray': lvl === 3 ? 'none' : '3 3',
          'stroke-width': 1,
        }),
        svgEl('text', {
          x: 14,
          y: yFor(lvl) + 4,
          'text-anchor': 'middle',
          fill: 'var(--muted)',
          'font-size': 12,
        }, lvl),
      );
    }

    const segments = [
      { t: 1, x1: 42, y1: yFor(5), x2: 82, y2: yFor(5), label: 'T1 · 55' },
      { t: 2, x1: 94, y1: yFor(2), x2: 134, y2: yFor(5), label: 'T2 · 25' },
      { t: 3, x1: 146, y1: yFor(3), x2: 186, y2: yFor(3), label: 'T3 · 33' },
      { t: 4, x1: 198, y1: yFor(2), x2: 238, y2: yFor(1), label: 'T4 · 21' },
      { t: 5, x1: 250, y1: yFor(2), x2: 290, y2: yFor(3), label: 'T5 · 23' },
      { t: 6, x1: 302, y1: yFor(2), x2: 342, y2: yFor(2), label: 'T6 · 22' },
    ];

    for (const seg of segments) {
      const color = TONE_MAP[seg.t].color;
      svg.append(
        svgEl('line', {
          x1: seg.x1,
          y1: seg.y1,
          x2: seg.x2,
          y2: seg.y2,
          stroke: color,
          'stroke-width': 4,
          'stroke-linecap': 'round',
        }),
        svgEl('circle', { cx: seg.x1, cy: seg.y1, r: 3.5, fill: color }),
        svgEl('circle', { cx: seg.x2, cy: seg.y2, r: 3.5, fill: color }),
        svgEl('text', {
          x: (seg.x1 + seg.x2) / 2,
          y: 166,
          'text-anchor': 'middle',
          fill: 'var(--fg)',
          'font-size': 12,
          'font-weight': 500,
        }, seg.label),
      );
    }

    cardsWrap.replaceChildren();
    for (const [num, info] of Object.entries(TONE_MAP)) {
      const card = document.createElement('div');
      card.className = 'card row';
      card.style.alignItems = 'flex-start';
      card.style.gap = '10px';
      card.style.padding = '12px';

      const box = document.createElement('div');
      box.className = 'tone-box';
      box.style.color = info.color;
      box.textContent = info.code;

      const body = document.createElement('div');
      body.className = 'col';
      body.style.gap = '3px';
      body.style.fontSize = '12px';
      body.style.minWidth = '0';

      const title = document.createElement('div');
      title.className = 'font-semibold';
      title.textContent = `Tone ${num} — ${info.label}`;

      const desc = document.createElement('div');
      desc.className = 'muted';
      desc.textContent = info.desc;

      const row = document.createElement('div');
      row.className = 'row';
      row.style.gap = '8px';
      row.style.paddingTop = '2px';

      const ex = document.createElement('span');
      ex.className = 'mono';
      ex.textContent = info.example;

      const listen = document.createElement('button');
      listen.type = 'button';
      listen.className = 'link-plain';
      listen.style.color = 'var(--link)';
      listen.textContent = 'Listen';
      listen.addEventListener('click', () => {
        const char = info.example.split(' ')[0];
        if (!audio.speak(char) && typeof onBlockedAudio === 'function') onBlockedAudio();
      });

      row.append(ex, listen);
      body.append(title, desc, row);
      card.append(box, body);
      cardsWrap.append(card);
    }
  }

  return { render: draw };
}
