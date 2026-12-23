// Browse tab view rendering category chips, taxonomy/frequency/tag filters, grouping, and pairings shelf.

import {
  extractPairingTarget,
  findCommonPairings,
  renderPairingsShelf,
} from '../plugins/pairings.js';
import { DEFAULT_CATEGORIES } from '../schema/card.js';
import {
  FREQ_TIERS,
  FREQ_TIER_LABELS,
  compareFreqRank,
} from '../schema/frequency.js';
import { listDeckTagGroups } from '../schema/studyGroups.js';
import {
  CARD_POS_TAGS,
  CARD_UNITS,
  POS_LABELS,
  UNIT_LABELS,
} from '../schema/taxonomy.js';
import { renderBrowseCard } from '../templates/renderer.js';
import { copyText } from './syncView.js';
import { renderVisibilityButton } from './visibilityToggle.js';

const CHIP_CATEGORIES = ['All', ...DEFAULT_CATEGORIES];

function populateSelect(select, values, labels, allLabel) {
  if (!select) return;
  select.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = allLabel;
  select.append(allOpt);
  for (const val of values) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = labels[val] || val;
    select.append(opt);
  }
}

export function mountBrowseView({ app, audio, onBlockedAudio, onOpenStrokes }) {
  const searchInput = document.getElementById('searchInput');
  const togglePasteBtn = document.getElementById('togglePasteBtn');
  const toggleAddBtn = document.getElementById('toggleAddBtn');
  const chipsWrap = document.getElementById('categoryChips');
  const unitSelect = document.getElementById('unitFilterSelect');
  const posSelect = document.getElementById('posFilterSelect');
  const freqSelect = document.getElementById('freqFilterSelect');
  const tagSelect = document.getElementById('tagFilterSelect');
  const groupFreqBtn = document.getElementById('groupFreqToggle');
  const phraseCountEl = document.getElementById('phraseCount');
  const masteredCountEl = document.getElementById('masteredCount');
  const privacyBtn = document.getElementById('browsePrivacyToggle');
  const noticeEl = document.getElementById('browseStatus');
  const listEl = document.getElementById('phraseList');

  let pairingSeq = 0;
  let activePairings = [];
  let activePairingRoot = '';
  let activePairingCardCategory = 'Core 500';

  populateSelect(unitSelect, CARD_UNITS, UNIT_LABELS, 'All units');
  populateSelect(posSelect, CARD_POS_TAGS, POS_LABELS, 'All POS');
  populateSelect(freqSelect, FREQ_TIERS, FREQ_TIER_LABELS, 'All tiers');

  searchInput.addEventListener('input', () => app.setSearch(searchInput.value));
  unitSelect?.addEventListener('change', () => app.setUnitFilter(unitSelect.value));
  posSelect?.addEventListener('change', () => app.setPosFilter(posSelect.value));
  freqSelect?.addEventListener('change', () => app.setFreqTierFilter(freqSelect.value));
  tagSelect?.addEventListener('change', () => app.setTagFilter(tagSelect.value));
  groupFreqBtn?.addEventListener('click', () => app.toggleBrowseGroupByFreq());
  togglePasteBtn?.addEventListener('click', () => app.togglePaste());
  toggleAddBtn.addEventListener('click', () => {
    if (app.getState().formOpen && !app.getState().editingId) app.closeForm();
    else app.startAdd();
  });
  privacyBtn.addEventListener('click', () => app.toggleShowPrivate());

  chipsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-cat]');
    if (btn) app.setCategory(btn.dataset.cat);
  });

  // Single delegated handler covers all card actions without per-card listeners.
  listEl.addEventListener('click', (e) => {
    const pairBtn = e.target.closest('button[data-pairing-action]');
    if (pairBtn) {
      e.stopPropagation();
      const item = activePairings[Number(pairBtn.dataset.pairingIndex)];
      if (!item) return;
      if (pairBtn.dataset.pairingAction === 'speak') {
        const played = audio.speak(item.hanzi);
        if (!played && typeof onBlockedAudio === 'function') onBlockedAudio();
      } else if (pairBtn.dataset.pairingAction === 'add') {
        app.addPairingCard(item.entry, { category: activePairingCardCategory || 'Core 500' });
      }
      return;
    }

    const wordLink = e.target.closest('a[data-action="lookupWord"][data-term]');
    if (wordLink) {
      if (app.getState().dictReady) {
        e.preventDefault();
        app.openDictLookup(wordLink.dataset.term);
      }
      return;
    }

    const target = e.target.closest('[data-action][data-card-id]');
    if (!target) return;
    const { action, cardId } = target.dataset;
    const card = app.getState().cards.find((c) => c.id === cardId);
    if (!card) return;

    if (action === 'expand') {
      app.setExpanded(cardId);
    } else if (action === 'speak') {
      e.stopPropagation();
      const played = audio.speak(card.hanzi, card.audioRef?.rate);
      if (!played && typeof onBlockedAudio === 'function') onBlockedAudio();
    } else if (action === 'strokePad') {
      if (typeof onOpenStrokes === 'function') onOpenStrokes(card);
    } else if (action === 'toggleMastered') {
      app.toggleMastered(cardId);
    } else if (action === 'toggleVisibility') {
      app.toggleCardVisibility(cardId);
    } else if (action === 'copyHanzi') {
      copyText(card.hanzi, target, 'Copied!');
    } else if (action === 'edit') {
      app.startEdit(cardId);
      document.getElementById('addForm')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (action === 'delete') {
      app.deleteCard(cardId);
    }
  });

  function filterCards(visibleCards, state) {
    const q = state.searchQuery.trim().toLowerCase();
    return visibleCards.filter((card) => {
      if (state.activeCategory !== 'All' && card.category !== state.activeCategory) return false;
      if (state.activeUnit && state.activeUnit !== 'all' && card.unit !== state.activeUnit) return false;
      if (
        state.activePos &&
        state.activePos !== 'all' &&
        (!Array.isArray(card.pos) || !card.pos.includes(state.activePos))
      ) {
        return false;
      }
      if (state.activeFreqTier && state.activeFreqTier !== 'all') {
        if (app.getCardFrequency(card).tier !== state.activeFreqTier) return false;
      }
      if (state.activeTag && state.activeTag !== 'all') {
        if (!Array.isArray(card.tags) || !card.tags.includes(state.activeTag)) return false;
      }
      if (!q) return true;
      const fields = [
        card.hanzi,
        card.jyutping,
        card.meaning,
        card.literal,
        card.phonetic,
        card.notes,
        card.unit,
        ...(Array.isArray(card.pos) ? card.pos : []),
        ...(Array.isArray(card.tags) ? card.tags : []),
      ];
      return fields.some((v) => String(v || '').toLowerCase().includes(q));
    });
  }

  function syncTagOptions(select, cards, selectedTag) {
    if (!select) return 'all';
    const groups = listDeckTagGroups(cards);
    const active = selectedTag && groups.some((g) => g.tag === selectedTag) ? selectedTag : 'all';
    select.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All groups';
    select.append(allOpt);
    for (const group of groups) {
      const opt = document.createElement('option');
      opt.value = group.tag;
      opt.textContent = `${group.label} (${group.count})`;
      select.append(opt);
    }
    select.value = active;
    return active;
  }

  function hydratePairingsSlot(card, article, state, seq) {
    const rootChar = extractPairingTarget(card.hanzi);
    if (!rootChar) return;
    const details = article.querySelector('.phrase-details');
    if (!details) return;
    const slot = document.createElement('div');
    slot.className = 'pairings-slot';
    const actionsRow = details.lastElementChild;
    if (actionsRow) details.insertBefore(slot, actionsRow);
    else details.append(slot);

    findCommonPairings(card.hanzi, {
      rootJyutping: card.jyutping,
      frequency: state.plugins?.frequency,
      dictionary: state.plugins?.dictionary,
      deckCards: state.cards,
      limit: 6,
    }).then((pairings) => {
      if (seq !== pairingSeq) return;
      activePairings = pairings;
      activePairingRoot = rootChar;
      activePairingCardCategory = card.category || 'Core 500';
      slot.replaceChildren();
      const shelf = renderPairingsShelf(pairings, {
        rootChar: activePairingRoot,
        hkAudioReady: state.hkAudioReady,
        doc: document,
      });
      if (shelf) slot.append(shelf);
    });
  }

  function renderCard(card, state, seq) {
    const node = renderBrowseCard(card, {
      isExpanded: state.expandedId === card.id,
      isMastered: app.isMastered(card.id),
      isLearned: app.isLearned(card.id),
      wordMastery: app.getWordMastery(card.id),
      hkAudioReady: state.hkAudioReady,
      dictReady: state.dictReady,
      plugins: state.plugins,
    });
    if (state.expandedId === card.id && extractPairingTarget(card.hanzi)) {
      hydratePairingsSlot(card, node, state, seq);
    }
    return node;
  }

  return {
    render(state) {
      const visible = app.getVisibleCards();
      const filtered = filterCards(visible, state);
      const seq = ++pairingSeq;
      activePairings = [];
      activePairingRoot = '';

      if (unitSelect && unitSelect.value !== state.activeUnit) unitSelect.value = state.activeUnit;
      if (posSelect && posSelect.value !== state.activePos) posSelect.value = state.activePos;
      if (freqSelect && freqSelect.value !== state.activeFreqTier) {
        freqSelect.value = state.activeFreqTier;
      }
      syncTagOptions(tagSelect, visible, state.activeTag);
      if (groupFreqBtn) {
        groupFreqBtn.classList.toggle('active', Boolean(state.browseGroupByFreq));
        groupFreqBtn.setAttribute('aria-pressed', String(Boolean(state.browseGroupByFreq)));
      }

      chipsWrap.replaceChildren();
      for (const cat of CHIP_CATEGORIES) {
        const count = cat === 'All'
          ? visible.length
          : visible.filter((c) => c.category === cat).length;
        if (cat === 'Custom' && count === 0) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.cat = cat;
        btn.className = `chip${state.activeCategory === cat ? ' active' : ''}`;
        btn.textContent = `${cat} `;
        const num = document.createElement('span');
        num.className = 'muted tabular';
        num.textContent = String(count);
        btn.append(num);
        chipsWrap.append(btn);
      }

      phraseCountEl.textContent = `${filtered.length} of ${visible.length} phrases`;
      masteredCountEl.textContent = `${app.getMasteredCount()} mastered`;
      renderVisibilityButton(privacyBtn, {
        showPrivate: state.showPrivate,
        privateCount: app.getPrivateCount(),
      });

      if (state.browseNotice) {
        noticeEl.textContent = state.browseNotice;
        noticeEl.classList.remove('hidden');
      } else {
        noticeEl.classList.add('hidden');
      }

      listEl.replaceChildren();
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'card text-xs muted';
        empty.style.textAlign = 'center';
        empty.style.padding = '24px';
        empty.textContent = 'No matching phrases. Try clearing your filters or tapping + Add.';
        listEl.append(empty);
        return;
      }

      const frag = document.createDocumentFragment();
      if (state.browseGroupByFreq) {
        const buckets = new Map(FREQ_TIERS.map((tier) => [tier, []]));
        for (const card of filtered) {
          const info = app.getCardFrequency(card);
          buckets.get(FREQ_TIERS.includes(info.tier) ? info.tier : 'rare').push({
            card,
            rank: info.rank,
          });
        }
        for (const tier of FREQ_TIERS) {
          const items = buckets.get(tier);
          if (!items.length) continue;
          items.sort((a, b) => compareFreqRank(a.rank, b.rank));
          const head = document.createElement('div');
          head.className = 'freq-group-head';
          const label = document.createElement('span');
          label.textContent = FREQ_TIER_LABELS[tier];
          const count = document.createElement('span');
          count.className = 'tabular';
          count.textContent = String(items.length);
          head.append(label, count);
          frag.append(head);
          for (const item of items) frag.append(renderCard(item.card, state, seq));
        }
      } else {
        for (const card of filtered) frag.append(renderCard(card, state, seq));
      }
      listEl.append(frag);
    },
  };
}
