// Bundled Resources tab (Tones · Learn · Credits) rendered with safe DOM nodes only.

import {
  BUILD_DISCLOSURE,
  LEARNING_GROUPS,
  SOFTWARE_AND_DATA_CREDITS,
  TRAINING_AND_LEARNING_LINKS,
} from '../data/references.js';
import { resolveResourceSubtab } from './nav.js';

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

export function mountReferencesView({ onSelectSubtab } = {}) {
  const section = document.getElementById('tab-resources');
  const segTabs = section ? Array.from(section.querySelectorAll('.seg-tab-btn[data-res-tab]')) : [];
  const panels = {
    tones: document.getElementById('resPanel-tones'),
    learn: document.getElementById('resPanel-learn'),
    credits: document.getElementById('resPanel-credits'),
  };
  const disclosureWrap = document.getElementById('refsDisclosure');
  const creditsWrap = document.getElementById('refsCredits');
  const trainingWrap = document.getElementById('refsTraining');

  let activeSubtab = 'tones';
  let learnRendered = false;
  let creditsRendered = false;

  function renderLearn() {
    if (learnRendered || !trainingWrap) return;
    learnRendered = true;
    trainingWrap.replaceChildren();
    for (const group of LEARNING_GROUPS) {
      const items = TRAINING_AND_LEARNING_LINKS.filter((item) => item.group === group);
      if (!items.length) continue;
      const card = el('div', 'card col');
      card.style.gap = '6px';
      card.append(el('h2', '', group));

      const list = el('div', 'ref-list');
      for (const item of items) {
        const row = el('div', 'ref-item col');
        const head = el('div', 'row between wrap');
        head.style.alignItems = 'flex-start';

        const titleWrap = el('div', 'col');
        titleWrap.style.gap = '4px';
        titleWrap.style.minWidth = '0';
        titleWrap.style.flex = '1';
        titleWrap.append(el('span', 'text-sm font-medium', item.name));
        const topicPill = el('span', 'tag-pill', item.topic);
        topicPill.style.alignSelf = 'flex-start';
        titleWrap.append(topicPill);

        head.append(titleWrap, externalLink(item.url, 'Open ↗'));
        row.append(head, el('p', 'text-xs muted', item.note));
        list.append(row);
      }
      card.append(list);
      trainingWrap.append(card);
    }
  }

  function renderCredits() {
    if (creditsRendered) return;
    creditsRendered = true;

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
  }

  function applySubtab(subtab) {
    activeSubtab = resolveResourceSubtab(subtab);
    for (const btn of segTabs) {
      const isActive = btn.dataset.resTab === activeSubtab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
    for (const [key, panel] of Object.entries(panels)) {
      panel?.classList.toggle('hidden', key !== activeSubtab);
    }
    if (activeSubtab === 'learn') renderLearn();
    if (activeSubtab === 'credits') renderCredits();
    onSelectSubtab?.(activeSubtab);
  }

  section?.querySelector('.seg-tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-res-tab]');
    if (btn) applySubtab(btn.dataset.resTab);
  });

  function draw() {
    applySubtab(activeSubtab);
  }

  return { render: draw, setSubtab: applySubtab };
}
