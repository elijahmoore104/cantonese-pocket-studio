// Generic slot/spec template interpreter producing DOM nodes or export strings.

import { DOM_ACTION_RENDERERS, DOM_FIELDS, TEXT_FIELD_RENDERERS } from './fields.js';
import { CARD_TEMPLATES } from './registry.js';

export function evaluateSpecs(specs, card, ctx = {}) {
  if (!Array.isArray(specs)) return [];
  return specs.filter((spec) => !spec.when || Boolean(spec.when(card, ctx)));
}

export function renderTextSpecs(specs, card, ctx = {}, separator = '') {
  const parts = [];
  for (const spec of evaluateSpecs(specs, card, ctx)) {
    const renderer = TEXT_FIELD_RENDERERS[spec.as];
    if (!renderer) continue;
    const out = renderer(card?.[spec.field], card, spec, ctx);
    if (out) parts.push(out);
  }
  return parts.join(separator);
}

export function renderDomSlot(specs, card, ctx = {}, doc = document) {
  const frag = doc.createDocumentFragment();
  for (const spec of evaluateSpecs(specs, card, ctx)) {
    const renderer = DOM_FIELDS[spec.as];
    if (!renderer) continue;
    const node = renderer(card?.[spec.field], card, spec, ctx, doc);
    if (node) frag.append(node);
  }
  return frag;
}

export function renderBrowseCard(card, ctx = {}, doc = document, templates = CARD_TEMPLATES) {
  const article = doc.createElement('article');
  article.className = 'card';

  const stack = doc.createElement('div');
  stack.className = 'col';
  stack.style.gap = '8px';

  const compact = templates.browseCompact;
  const topRow = doc.createElement('div');
  topRow.className = 'row between';
  topRow.style.alignItems = 'flex-start';

  const toggleBtn = doc.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'phrase-toggle';
  toggleBtn.dataset.action = 'expand';
  toggleBtn.dataset.cardId = card.id;

  const headingRow = doc.createElement('div');
  headingRow.className = 'row wrap';
  headingRow.style.gap = '6px';
  headingRow.append(renderDomSlot(compact.header, card, ctx, doc));
  toggleBtn.append(headingRow);

  // Split pill rows below the header so they span full card width cleanly on phones.
  const fullWidthTypes = new Set(['contourPills', 'taxonomyPills']);
  const inlineBody = compact.body.filter((s) => !fullWidthTypes.has(s.as));
  const fullWidthBody = compact.body.filter((s) => fullWidthTypes.has(s.as));
  toggleBtn.append(renderDomSlot(inlineBody, card, ctx, doc));
  topRow.append(toggleBtn);

  if (compact.trailingAction) {
    const trailing = renderDomSlot([compact.trailingAction], card, ctx, doc);
    topRow.append(trailing);
  }
  stack.append(topRow);

  if (fullWidthBody.length) {
    stack.append(renderDomSlot(fullWidthBody, card, ctx, doc));
  }

  if (ctx.isExpanded) {
    const details = doc.createElement('div');
    details.className = 'phrase-details';
    details.append(renderDomSlot(templates.browseExpanded.sections, card, ctx, doc));

    const actions = doc.createElement('div');
    actions.className = 'row wrap';
    actions.style.gap = '6px';
    actions.style.paddingTop = '2px';
    for (const spec of evaluateSpecs(templates.browseExpanded.actions, card, ctx)) {
      const renderAction = DOM_ACTION_RENDERERS[spec.action];
      if (renderAction) actions.append(renderAction(card, spec, ctx, doc));
    }
    details.append(actions);
    stack.append(details);
  } else {
    const footer = doc.createElement('div');
    footer.className = 'row between card-footer-row';

    const hint = doc.createElement('button');
    hint.type = 'button';
    hint.className = 'link-plain';
    hint.dataset.action = 'expand';
    hint.dataset.cardId = card.id;
    hint.textContent = 'Tap for strokes, notes & links ▾';
    footer.append(hint);

    if (ctx?.plugins?.strokes?.enabled && card.strokes?.chars?.length) {
      const strokesBtn = doc.createElement('button');
      strokesBtn.type = 'button';
      strokesBtn.className = 'btn-sm';
      strokesBtn.dataset.action = 'strokePad';
      strokesBtn.dataset.cardId = card.id;
      strokesBtn.textContent = 'Strokes';
      footer.append(strokesBtn);
    }

    stack.append(footer);
  }

  article.append(stack);
  return article;
}

export function renderFlashcardFace(specs, card, ctx = {}, doc = document) {
  return renderDomSlot(specs, card, ctx, doc);
}
