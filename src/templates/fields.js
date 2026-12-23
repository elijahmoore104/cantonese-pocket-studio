// Atomic DOM renderers (textContent-safe) and pure text/HTML export field renderers.

import { extractBreakdownTerms } from '../plugins/segmenter.js';
import { FREQ_TIER_LABELS } from '../schema/frequency.js';
import { formatCardGloss } from '../schema/gloss.js';
import { formatProvenanceParts } from '../schema/provenance.js';
import { POS_LABELS, UNIT_LABELS } from '../schema/taxonomy.js';
import { TONE_MAP, extractContours } from '../schema/tones.js';
import { escapeHtml, getPrimaryTerm } from './registry.js';

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function buildContourPills(value, limit, doc) {
  const items = extractContours(value).slice(0, limit || 14);
  if (!items.length) return null;
  const wrap = el(doc, 'div', 'row wrap');
  wrap.style.gap = '5px';
  for (const it of items) {
    const pill = el(doc, 'span', 'pill');
    pill.title = `Tone ${it.tone}: ${TONE_MAP[it.tone].label}`;
    const dot = el(doc, 'span', 'dot');
    dot.style.background = it.color;
    pill.append(dot, el(doc, 'span', '', it.syl), el(doc, 'span', 'muted', it.code));
    wrap.append(pill);
  }
  return wrap;
}

export const DOM_FIELD_RENDERERS = Object.freeze({
  heading: (value, _card, _spec, _ctx, doc) =>
    el(doc, 'span', 'text-lg font-semibold', String(value ?? '')),

  privateBadge: (_value, _card, _spec, _ctx, doc) =>
    el(doc, 'span', 'badge private', 'Private'),

  masteredBadge: (_value, _card, _spec, _ctx, doc) => {
    const badge = el(doc, 'span', 'badge ok', '✓');
    badge.style.padding = '1px 6px';
    return badge;
  },

  monoMuted: (value, _card, _spec, _ctx, doc) =>
    value ? el(doc, 'div', 'text-xs mono muted', String(value)) : null,

  bodyText: (value, card, spec, _ctx, doc) => {
    const text = spec?.field === 'meaning' && card ? formatCardGloss(card).primary : value;
    return text ? el(doc, 'div', 'text-sm', String(text)) : null;
  },

  contourPills: (value, _card, spec, _ctx, doc) =>
    buildContourPills(value, spec.limit, doc),

  taxonomyPills: (_value, card, _spec, ctx, doc) => {
    const unit = card?.unit;
    const posList = Array.isArray(card?.pos) ? card.pos : [];
    const freqPlugin = ctx?.plugins?.frequency;
    const freqReady =
      typeof freqPlugin?.scoreCard === 'function' &&
      (typeof freqPlugin.getMeta !== 'function' || freqPlugin.getMeta()?.wordCount > 0);
    const freq = freqReady ? freqPlugin.scoreCard(card) : null;
    const mastery = ctx?.wordMastery?.learned ? ctx.wordMastery : null;
    if (!freq && !unit && !posList.length && !mastery) return null;
    const wrap = el(doc, 'div', 'row wrap');
    wrap.style.gap = '4px';
    if (mastery) {
      const scorePill = el(doc, 'span', `tag-pill mastery-tier-${mastery.tier} tabular`, `${mastery.score}/100`);
      scorePill.title = `${mastery.label} · ${mastery.distinctDaysCount}/3 days · ${mastery.reps}/5 recalls`;
      wrap.append(scorePill);
    }
    if (freq && FREQ_TIER_LABELS[freq.tier]) {
      const freqPill = el(doc, 'span', `tag-pill pill-freq-${freq.tier}`, FREQ_TIER_LABELS[freq.tier]);
      freqPill.title = freq.rank
        ? `Spoken HK rank #${freq.rank} · ${FREQ_TIER_LABELS[freq.tier]}`
        : 'Outside Top 3k spoken HK words';
      wrap.append(freqPill);
    }
    if (unit && UNIT_LABELS[unit]) {
      wrap.append(el(doc, 'span', 'tag-pill pill-unit', UNIT_LABELS[unit]));
    }
    for (const pos of posList) {
      if (POS_LABELS[pos]) wrap.append(el(doc, 'span', 'tag-pill', POS_LABELS[pos]));
    }
    return wrap;
  },

  componentWords: (_value, card, _spec, ctx, doc) => {
    const terms =
      typeof ctx?.plugins?.segmenter?.getCardTerms === 'function'
        ? ctx.plugins.segmenter.getCardTerms(card)
        : extractBreakdownTerms(card);
    if (!terms.length) return null;

    const wrap = el(doc, 'div', 'col');
    wrap.style.gap = '5px';
    wrap.append(el(doc, 'div', 'muted', ctx?.dictReady ? 'Words (tap for offline lookup)' : 'Words (Words.hk lookup)'));

    const row = el(doc, 'div', 'row wrap');
    row.style.gap = '5px';
    for (const term of terms) {
      const link = el(doc, 'a', 'btn-sm btn-link', term);
      link.href = `https://words.hk/zidin/${encodeURIComponent(term)}`;
      link.target = '_blank';
      link.rel = 'noopener';
      link.dataset.action = 'lookupWord';
      link.dataset.term = term;
      row.append(link);
    }
    wrap.append(row);
    return wrap;
  },

  speakButton: (_value, card, _spec, ctx, doc) => {
    const btn = el(doc, 'button', 'speak-btn', ctx?.hkAudioReady ? '🔊' : '🔇');
    btn.type = 'button';
    btn.title = 'Speak Cantonese (zh-HK only)';
    btn.dataset.action = 'speak';
    btn.dataset.cardId = card.id;
    return btn;
  },

  labeledEm: (value, _card, spec, _ctx, doc) => {
    if (!value) return null;
    const row = el(doc, 'div');
    if (spec.label) row.append(el(doc, 'span', 'muted', `${spec.label}: `));
    row.append(el(doc, 'em', '', String(value)));
    return row;
  },

  labeledText: (value, _card, spec, _ctx, doc) => {
    if (!value) return null;
    const row = el(doc, 'div');
    if (spec.label) row.append(el(doc, 'span', 'muted', `${spec.label}: `));
    row.append(doc.createTextNode(String(value)));
    return row;
  },

  noteBox: (value, _card, _spec, _ctx, doc) =>
    value ? el(doc, 'div', 'note-box', String(value)) : null,

  exampleList: (value, _card, _spec, _ctx, doc) => {
    if (!Array.isArray(value) || !value.length) return null;
    const wrap = el(doc, 'div', 'col');
    wrap.style.gap = '6px';
    wrap.append(el(doc, 'div', 'muted', 'Example'));
    for (const ex of value) {
      const box = el(doc, 'div', 'example-box');
      if (ex.hanzi) box.append(el(doc, 'div', 'text-sm font-medium', ex.hanzi));
      if (ex.jyutping) box.append(el(doc, 'div', 'text-xs mono muted', ex.jyutping));
      if (ex.meaning) box.append(el(doc, 'div', 'text-xs', ex.meaning));
      wrap.append(box);
    }
    return wrap;
  },

  tagPills: (value, _card, _spec, _ctx, doc) => {
    if (!Array.isArray(value) || !value.length) return null;
    const wrap = el(doc, 'div', 'row wrap');
    wrap.style.gap = '5px';
    for (const tag of value) wrap.append(el(doc, 'span', 'tag-pill', `#${tag}`));
    return wrap;
  },

  provenanceNote: (value, _card, _spec, _ctx, doc) => {
    const parts = formatProvenanceParts(value);
    if (!parts) return null;
    const wrap = el(doc, 'div', 'provenance-note text-xs muted');
    wrap.append(doc.createTextNode('Base: '));
    if (parts.upstreamUrl) {
      const link = el(doc, 'a', 'provenance-link', parts.sourceText);
      link.href = parts.upstreamUrl;
      link.target = '_blank';
      link.rel = 'noopener';
      wrap.append(link);
    } else {
      wrap.append(el(doc, 'span', 'font-medium', parts.sourceText));
    }
    if (parts.editedText) {
      wrap.append(doc.createTextNode(' · Edited: '));
      wrap.append(el(doc, 'span', '', parts.editedText));
    }
    if (parts.addedText) {
      wrap.append(doc.createTextNode(' · Added: '));
      wrap.append(el(doc, 'span', '', parts.addedText));
    }
    return wrap;
  },

  fullGloss: (_value, card, _spec, _ctx, doc) => {
    const gloss = formatCardGloss(card);
    if (!gloss.isSimplified || !gloss.full) return null;
    const details = el(doc, 'details', 'full-gloss');
    const summary = el(doc, 'summary', 'full-gloss-summary text-xs muted', 'Full dictionary gloss');
    const body = el(doc, 'div', 'full-gloss-body text-xs muted', gloss.full);
    details.append(summary, body);
    return details;
  },

  fcMain: (value, card, spec, _ctx, doc) => {
    const text = spec?.field === 'meaning' && card ? formatCardGloss(card).primary : value;
    return el(doc, 'div', 'fc-main', String(text ?? ''));
  },

  fcJyutping: (value, _card, _spec, _ctx, doc) =>
    el(doc, 'div', 'text-base mono font-medium', String(value ?? '')),

  fcMeaning: (value, card, spec, _ctx, doc) => {
    const text = spec?.field === 'meaning' && card ? formatCardGloss(card).primary : value;
    return el(doc, 'div', 'text-base font-semibold', String(text ?? ''));
  },

  italicLine: (value, _card, _spec, _ctx, doc) => {
    if (!value) return null;
    const div = el(doc, 'div');
    div.append(el(doc, 'em', '', String(value)));
    return div;
  },

  labeledLine: (value, _card, spec, _ctx, doc) =>
    value ? el(doc, 'div', '', spec.label ? `${spec.label}: ${value}` : String(value)) : null,

  plainLine: (value, _card, _spec, _ctx, doc) =>
    value ? el(doc, 'div', '', String(value)) : null,
});

export const DOM_FIELDS = DOM_FIELD_RENDERERS;

function actionButton(doc, action, cardId, label, extraClass = '') {
  const btn = el(doc, 'button', `btn-sm${extraClass ? ` ${extraClass}` : ''}`, label);
  btn.type = 'button';
  btn.dataset.action = action;
  btn.dataset.cardId = cardId;
  return btn;
}

function externalLink(doc, href, label) {
  const a = el(doc, 'a', 'btn-sm btn-link', label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

export const DOM_ACTION_RENDERERS = Object.freeze({
  strokePad: (card, spec, _ctx, doc) =>
    actionButton(doc, 'strokePad', card.id, spec.label || 'Strokes'),

  wordsHk: (card, spec, _ctx, doc) => {
    const term = encodeURIComponent(getPrimaryTerm(card.hanzi));
    return externalLink(doc, `https://words.hk/zidin/${term}`, spec.label || 'Words.hk ↗');
  },

  cantoDict: (card, spec, _ctx, doc) => {
    const term = encodeURIComponent(getPrimaryTerm(card.hanzi));
    return externalLink(
      doc,
      `https://www.cantonese.sheik.co.uk/dictionary/search/?searchtype=1&text=${term}`,
      spec.label || 'CantoDict ↗',
    );
  },

  toggleMastered: (card, _spec, ctx, doc) =>
    actionButton(
      doc,
      'toggleMastered',
      card.id,
      ctx?.isMastered ? 'Unmark mastered' : ctx?.isLearned ? 'Reset score' : '+ Add to vocab',
    ),

  toggleVisibility: (card, _spec, _ctx, doc) =>
    actionButton(
      doc,
      'toggleVisibility',
      card.id,
      card.visibility === 'private' ? 'Make public' : 'Make private',
    ),

  copyHanzi: (card, spec, _ctx, doc) =>
    actionButton(doc, 'copyHanzi', card.id, spec.label || 'Copy 漢字'),

  edit: (card, spec, _ctx, doc) =>
    actionButton(doc, 'edit', card.id, spec.label || 'Edit'),

  delete: (card, spec, _ctx, doc) =>
    actionButton(
      doc,
      'delete',
      card.id,
      spec.label || 'Delete',
      `muted${spec.danger ? ' btn-danger' : ''} action-push-end`,
    ),
});

// Pure string/HTML renderers used by AnkiDroid export and Node tests (no DOM required).
export const TEXT_FIELD_RENDERERS = Object.freeze({
  plain: (value) => String(value ?? ''),

  ankiMono: (value) =>
    value ? `<div style="font-family:monospace;font-size:1.1em">${escapeHtml(value)}</div>` : '',

  ankiContours: (value) => {
    const contours = extractContours(value).map((c) => c.code).join(' ');
    return contours ? `<div style="color:#64748b;font-size:0.9em">${escapeHtml(contours)}</div>` : '';
  },

  ankiBold: (value, card, spec) => {
    const text = spec?.field === 'meaning' && card ? formatCardGloss(card).primary : value;
    return text ? `<div style="margin-top:6px"><b>${escapeHtml(text)}</b></div>` : '';
  },

  ankiItalic: (value) =>
    value ? `<div><i>${escapeHtml(value)}</i></div>` : '',

  ankiSmallLabeled: (value, _card, spec) =>
    value ? `<div style="font-size:0.85em">${escapeHtml(spec.label ? `${spec.label}: ` : '')}${escapeHtml(value)}</div>` : '',

  ankiSmallNote: (value) =>
    value ? `<div style="font-size:0.85em;margin-top:4px">${escapeHtml(value)}</div>` : '',
});
