// Lazy-rendered References, Credits & Learning Resources view (safe DOM nodes only).

import {
  BUILD_DISCLOSURE,
  SOFTWARE_AND_DATA_CREDITS,
  TRAINING_AND_LEARNING_LINKS,
} from '../data/references.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function externalLink(href, label) {
  const a = el('a', 'btn-sm btn-link', label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

export function mountReferencesView() {
  const disclosureWrap = document.getElementById('refsDisclosure');
  const creditsWrap = document.getElementById('refsCredits');
  const trainingWrap = document.getElementById('refsTraining');
  let rendered = false;

  function draw() {
    if (rendered) return;
    rendered = true;

    if (disclosureWrap) {
      disclosureWrap.replaceChildren();
      disclosureWrap.append(
        el('h2', '', BUILD_DISCLOSURE.title),
        el('p', 'text-xs muted', BUILD_DISCLOSURE.summary),
      );
      const list = el('ul', 'ref-points text-xs muted');
      for (const point of BUILD_DISCLOSURE.points) {
        list.append(el('li', '', point));
      }
      disclosureWrap.append(list);
    }

    if (creditsWrap) {
      creditsWrap.replaceChildren();
      for (const item of SOFTWARE_AND_DATA_CREDITS) {
        const row = el('div', 'ref-item col');
        const head = el('div', 'row between wrap');
        head.style.alignItems = 'flex-start';

        const titleWrap = el('div', 'col');
        titleWrap.style.gap = '4px';
        titleWrap.style.minWidth = '0';
        titleWrap.style.flex = '1';
        titleWrap.append(el('span', 'text-sm font-medium', item.name));

        const pills = el('div', 'row wrap');
        pills.style.gap = '4px';
        pills.append(
          el('span', 'tag-pill pill-unit', item.category),
          el('span', 'tag-pill', item.licence),
        );
        titleWrap.append(pills);

        head.append(titleWrap, externalLink(item.url, 'Open ↗'));
        row.append(head, el('p', 'text-xs muted', item.role));
        creditsWrap.append(row);
      }
    }

    if (trainingWrap) {
      trainingWrap.replaceChildren();
      for (const item of TRAINING_AND_LEARNING_LINKS) {
        const row = el('div', 'ref-item col');
        const head = el('div', 'row between wrap');
        head.style.alignItems = 'flex-start';

        const titleWrap = el('div', 'col');
        titleWrap.style.gap = '4px';
        titleWrap.style.minWidth = '0';
        titleWrap.style.flex = '1';
        titleWrap.append(el('span', 'text-sm font-medium', item.name));
        titleWrap.append(el('span', 'tag-pill', item.topic));
        titleWrap.lastChild.style.alignSelf = 'flex-start';

        head.append(titleWrap, externalLink(item.url, 'Open ↗'));
        row.append(head, el('p', 'text-xs muted', item.note));
        trainingWrap.append(row);
      }
    }
  }

  return { render: draw };
}
