// Add/Edit phrase form controller with live non-blocking LSHK Jyutping linting.

import { formatProvenanceParts } from '../schema/provenance.js';
import {
  CARD_POS_TAGS,
  POS_LABELS,
  inferCardUnit,
  normalisePosList,
} from '../schema/taxonomy.js';
import { lintJyutping } from '../schema/tones.js';

export function mountCardForm({ app }) {
  const form = document.getElementById('addForm');
  const titleEl = document.getElementById('formTitle');
  const cancelBtn = document.getElementById('cancelAddBtn');
  const fHanzi = document.getElementById('fHanzi');
  const fJyutping = document.getElementById('fJyutping');
  const lintEl = document.getElementById('jyutpingLint');
  const fMeaning = document.getElementById('fMeaning');
  const fLiteral = document.getElementById('fLiteral');
  const fPhonetic = document.getElementById('fPhonetic');
  const fCategory = document.getElementById('fCategory');
  const fUnit = document.getElementById('fUnit');
  const fPosPills = document.getElementById('fPosPills');
  const fVisibility = document.getElementById('fVisibility');
  const fTags = document.getElementById('fTags');
  const fNotes = document.getElementById('fNotes');
  const saveBtn = document.getElementById('saveCardBtn');
  const provenanceHintEl = document.getElementById('formProvenanceHint');

  let lastEditingId = undefined;
  let lastDraftCard = null;
  let lastOpen = false;
  let unitTouched = false;
  const selectedPos = new Set();

  if (fPosPills) {
    for (const pos of CARD_POS_TAGS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.pos = pos;
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = POS_LABELS[pos] || pos;
      fPosPills.append(btn);
    }
    fPosPills.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-pos]');
      if (!btn) return;
      const pos = btn.dataset.pos;
      if (selectedPos.has(pos)) selectedPos.delete(pos);
      else selectedPos.add(pos);
      syncPosButtons();
    });
  }

  function syncPosButtons() {
    if (!fPosPills) return;
    for (const btn of fPosPills.querySelectorAll('button[data-pos]')) {
      const active = selectedPos.has(btn.dataset.pos);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function updateLint() {
    const val = fJyutping.value.trim();
    if (!val) {
      lintEl.textContent = '';
      lintEl.classList.add('hidden');
      return;
    }
    const res = lintJyutping(val);
    if (!res.warnings.length) {
      lintEl.textContent = '';
      lintEl.classList.add('hidden');
      return;
    }
    lintEl.textContent = res.warnings[0];
    lintEl.classList.remove('hidden');
  }

  fJyutping.addEventListener('input', updateLint);
  fUnit?.addEventListener('change', () => {
    unitTouched = true;
  });
  fHanzi.addEventListener('input', () => {
    if (fUnit && !unitTouched) {
      fUnit.value = inferCardUnit(fHanzi.value);
    }
  });
  cancelBtn.addEventListener('click', () => app.closeForm());

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    app.saveCard({
      hanzi: fHanzi.value.trim(),
      jyutping: fJyutping.value.trim(),
      meaning: fMeaning.value.trim(),
      literal: fLiteral.value.trim(),
      phonetic: fPhonetic.value.trim(),
      category: fCategory.value,
      unit: fUnit ? fUnit.value : inferCardUnit(fHanzi.value),
      pos: Array.from(selectedPos),
      visibility: fVisibility.value,
      tags: fTags.value,
      notes: fNotes.value.trim(),
    });
    form.reset();
    fVisibility.value = 'public';
    selectedPos.clear();
    syncPosButtons();
    unitTouched = false;
    if (provenanceHintEl) {
      provenanceHintEl.textContent = '';
      provenanceHintEl.classList.add('hidden');
    }
    updateLint();
  });

  function updateProvenanceHint(card, { isEdit = false, isDraft = false } = {}) {
    if (!provenanceHintEl) return;
    const parts = (isEdit || isDraft) ? formatProvenanceParts(card?.provenance) : null;
    if (!parts) {
      provenanceHintEl.textContent = '';
      provenanceHintEl.classList.add('hidden');
      return;
    }
    if (isDraft) {
      provenanceHintEl.textContent = `Base: ${parts.sourceText} — fields you add or edit are tracked automatically.`;
    } else {
      const extras = [];
      if (parts.editedText) extras.push(`Edited: ${parts.editedText}`);
      if (parts.addedText) extras.push(`Added: ${parts.addedText}`);
      provenanceHintEl.textContent = extras.length
        ? `Base: ${parts.sourceText} · ${extras.join(' · ')}`
        : `Base: ${parts.sourceText}`;
    }
    provenanceHintEl.classList.remove('hidden');
  }

  function populate(card, { isEdit = false, isDraft = false } = {}) {
    titleEl.textContent = isEdit
      ? 'Edit Phrase'
      : isDraft
        ? (card?.fromJournal ? 'Add Word from Journal' : 'Enrich Dictionary Entry')
        : 'Add a New Phrase';
    saveBtn.textContent = isEdit ? 'Update' : 'Save';
    fHanzi.value = card?.hanzi || '';
    fJyutping.value = card?.jyutping || '';
    fMeaning.value = card?.meaning || '';
    fLiteral.value = card?.literal || '';
    fPhonetic.value = card?.phonetic || '';
    fCategory.value = card?.category || 'Custom';
    if (fUnit) {
      fUnit.value = card?.unit || inferCardUnit(card?.hanzi || '');
    }
    unitTouched = Boolean(isEdit || isDraft);
    selectedPos.clear();
    for (const pos of normalisePosList(card?.pos)) selectedPos.add(pos);
    syncPosButtons();
    fVisibility.value = card?.visibility === 'private' ? 'private' : 'public';
    fTags.value = Array.isArray(card?.tags) ? card.tags.join(', ') : '';
    fNotes.value = card?.notes || '';
    updateProvenanceHint(card, { isEdit, isDraft });
    updateLint();
  }

  return {
    render(state) {
      form.classList.toggle('hidden', !state.formOpen);
      if (
        state.formOpen &&
        (state.editingId !== lastEditingId || state.draftCard !== lastDraftCard || !lastOpen)
      ) {
        if (state.editingId) {
          const card = state.cards.find((c) => c.id === state.editingId) || null;
          populate(card, { isEdit: Boolean(card) });
        } else if (state.draftCard) {
          populate(state.draftCard, { isDraft: true });
        } else {
          populate(null);
        }
      }
      lastOpen = state.formOpen;
      lastEditingId = state.editingId;
      lastDraftCard = state.draftCard;
    },
  };
}
