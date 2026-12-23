// Interactive App Guide & Find Materials modal (strictly XSS-safe DOM nodes).

import {
  MATERIAL_DIRECTORY,
  MATERIAL_GROUPS,
  TUTORIAL_MODES,
  TUTORIAL_STEPS,
} from '../data/tutorial.js';
import { createMascotSvg } from './mascot.js';

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function filterMaterials(query, items = MATERIAL_DIRECTORY) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) =>
    [item.title, item.location, item.summary, item.group]
      .some((val) => String(val || '').toLowerCase().includes(q)),
  );
}

export function mountTutorialModal({
  onNavigate,
  onComplete,
  getMascotId = () => 'lorikeet',
  doc = document,
  win = globalThis.window,
} = {}) {
  const modal = doc.getElementById('tutorialModal');
  const closeBtn = doc.getElementById('tutorialCloseBtn');
  const bodyEl = doc.getElementById('tutorialModalBody');

  let mode = 'tour';
  let stepIndex = 0;
  let searchQuery = '';
  let opened = false;
  let listWrapEl = null;

  function isOpen() {
    return opened;
  }

  function close() {
    opened = false;
    modal?.classList?.add('hidden');
  }

  function navigateAndClose(target) {
    close();
    onNavigate?.(target);
  }

  function renderMaterialsList() {
    if (!listWrapEl) return;
    listWrapEl.replaceChildren();
    const matches = filterMaterials(searchQuery);
    if (!matches.length) {
      const empty = el(doc, 'div', 'note-box text-xs muted', `No materials matching "${searchQuery}".`);
      listWrapEl.append(empty);
      return;
    }

    for (const group of MATERIAL_GROUPS) {
      const groupItems = matches.filter((item) => item.group === group);
      if (!groupItems.length) continue;

      const section = el(doc, 'div', 'col');
      section.style.gap = '6px';
      section.append(el(doc, 'div', 'text-xs font-semibold muted', group));

      for (const item of groupItems) {
        const row = el(doc, 'div', 'material-row');
        const main = el(doc, 'div', 'col');
        main.style.gap = '3px';
        main.style.minWidth = '0';
        main.style.flex = '1';

        const titleLine = el(doc, 'div', 'row wrap');
        titleLine.style.gap = '5px';
        titleLine.append(
          el(doc, 'span', 'text-sm font-medium', item.title),
          el(doc, 'span', 'tag-pill pill-unit', item.location),
        );
        main.append(titleLine, el(doc, 'p', 'text-xs muted', item.summary));

        const goBtn = el(doc, 'button', 'btn-sm btn-primary', item.actionLabel || 'Go →');
        goBtn.type = 'button';
        goBtn.dataset.materialTarget = item.id;
        goBtn.addEventListener?.('click', () => navigateAndClose(item.target));

        row.append(main, goBtn);
        section.append(row);
      }
      listWrapEl.append(section);
    }
  }

  function renderTourPanel() {
    const step = TUTORIAL_STEPS[stepIndex] || TUTORIAL_STEPS[0];
    const isFirst = stepIndex <= 0;
    const isLast = stepIndex >= TUTORIAL_STEPS.length - 1;

    const panel = el(doc, 'div', 'col');
    panel.style.gap = '10px';

    const metaRow = el(doc, 'div', 'row between');
    metaRow.style.alignItems = 'center';
    metaRow.append(el(doc, 'span', 'text-xs muted tabular', `Step ${stepIndex + 1} of ${TUTORIAL_STEPS.length}`));

    const dots = el(doc, 'div', 'tutorial-dots');
    dots.setAttribute?.('aria-label', 'Tour progress');
    for (let i = 0; i < TUTORIAL_STEPS.length; i += 1) {
      const dot = el(doc, 'button', `tutorial-dot${i === stepIndex ? ' active' : ''}`);
      dot.type = 'button';
      dot.title = TUTORIAL_STEPS[i].title;
      dot.setAttribute?.('aria-label', `Go to step ${i + 1}: ${TUTORIAL_STEPS[i].title}`);
      dot.dataset.tutorialStep = String(i);
      dot.addEventListener?.('click', () => {
        stepIndex = i;
        renderBody();
      });
      dots.append(dot);
    }
    metaRow.append(dots);
    panel.append(metaRow);

    const card = el(doc, 'div', 'note-box col');
    card.style.gap = '8px';
    const tourMood = isLast ? 'cheer' : stepIndex === 2 ? 'listen' : 'wave';
    const headRow = el(doc, 'div', 'mascot-tour-head');
    const headText = el(doc, 'div', 'col');
    headText.style.gap = '3px';
    headText.style.minWidth = '0';
    headText.style.flex = '1';
    headText.append(
      el(doc, 'h3', '', step.title),
      el(doc, 'p', 'text-xs muted', step.summary),
    );
    headRow.append(
      createMascotSvg({ mascotId: getMascotId(), mood: tourMood, size: 52, doc }),
      headText,
    );
    card.append(headRow);
    const ul = el(doc, 'ul', 'tutorial-bullets text-xs');
    for (const line of step.bullets) {
      ul.append(el(doc, 'li', '', line));
    }
    card.append(ul);

    const ctaBtn = el(doc, 'button', 'btn btn-primary', step.ctaLabel);
    ctaBtn.type = 'button';
    ctaBtn.dataset.tutorialCta = step.id;
    ctaBtn.addEventListener?.('click', () => navigateAndClose(step.target));
    card.append(ctaBtn);
    panel.append(card);

    const footer = el(doc, 'div', 'row between');
    footer.style.gap = '8px';

    const backBtn = el(doc, 'button', 'btn', '← Back');
    backBtn.type = 'button';
    backBtn.disabled = isFirst;
    backBtn.dataset.tutorialNav = 'prev';
    backBtn.addEventListener?.('click', () => {
      if (stepIndex > 0) {
        stepIndex -= 1;
        renderBody();
      }
    });

    const nextBtn = el(doc, 'button', `btn${isLast ? ' btn-primary' : ''}`, isLast ? 'Finish tour' : 'Next →');
    nextBtn.type = 'button';
    nextBtn.dataset.tutorialNav = isLast ? 'finish' : 'next';
    nextBtn.addEventListener?.('click', () => {
      if (isLast) {
        onComplete?.();
        close();
      } else {
        stepIndex += 1;
        renderBody();
      }
    });

    footer.append(backBtn, nextBtn);
    panel.append(footer);
    return panel;
  }

  function renderMaterialsPanel() {
    const panel = el(doc, 'div', 'col');
    panel.style.gap = '10px';

    const input = el(doc, 'input', 'input');
    input.type = 'search';
    input.placeholder = 'Filter materials (e.g. dictionary, tones, anki, lessons)…';
    input.value = searchQuery;
    input.setAttribute?.('aria-label', 'Filter materials');
    input.addEventListener?.('input', () => {
      searchQuery = input.value;
      renderMaterialsList();
    });

    listWrapEl = el(doc, 'div', 'col');
    listWrapEl.style.gap = '10px';
    renderMaterialsList();

    panel.append(input, listWrapEl);
    return panel;
  }

  function renderBody() {
    if (!bodyEl) return;
    bodyEl.replaceChildren();
    listWrapEl = null;

    const tabs = el(doc, 'div', 'seg-tabs seg-tabs-2');
    tabs.setAttribute?.('role', 'tablist');
    tabs.setAttribute?.('aria-label', 'App guide sections');

    const tabDefs = [
      { id: 'tour', label: 'Quick Tour' },
      { id: 'materials', label: 'Find Materials' },
    ];
    for (const def of tabDefs) {
      const btn = el(doc, 'button', `seg-tab-btn${mode === def.id ? ' active' : ''}`, def.label);
      btn.type = 'button';
      btn.setAttribute?.('role', 'tab');
      btn.setAttribute?.('aria-selected', String(mode === def.id));
      btn.dataset.tutorialMode = def.id;
      btn.addEventListener?.('click', () => {
        mode = def.id;
        renderBody();
      });
      tabs.append(btn);
    }

    bodyEl.append(tabs, mode === 'materials' ? renderMaterialsPanel() : renderTourPanel());
  }

  function open(initialMode = 'tour', initialStep = 0) {
    mode = TUTORIAL_MODES.includes(initialMode) ? initialMode : 'tour';
    const clamped = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, Number(initialStep) || 0));
    stepIndex = clamped;
    opened = true;
    renderBody();
    modal?.classList?.remove('hidden');
  }

  closeBtn?.addEventListener?.('click', close);
  modal?.addEventListener?.('click', (e) => {
    if (e.target === modal) close();
  });
  win?.addEventListener?.('keydown', (e) => {
    if (e.key === 'Escape' && opened) close();
  });

  return { open, close, isOpen };
}
