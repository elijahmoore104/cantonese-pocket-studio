// Declarative card view templates shared by DOM rendering, AnkiDroid TSV, and Gemini sync.

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function getPrimaryTerm(hanzi) {
  const raw = String(hanzi ?? '').trim();
  return raw.split(/[/！!？?…\s]+/).filter(Boolean)[0] || raw;
}

export const CARD_TEMPLATES = Object.freeze({
  browseCompact: {
    header: [
      { field: 'hanzi', as: 'heading' },
      { field: 'visibility', as: 'privateBadge', when: (c) => c.visibility === 'private' },
      { field: '_review', as: 'masteredBadge', when: (_c, ctx) => Boolean(ctx?.isMastered) },
    ],
    body: [
      { field: 'jyutping', as: 'monoMuted' },
      { field: 'meaning', as: 'bodyText' },
      { field: 'jyutping', as: 'contourPills', limit: 14 },
      { field: 'pos', as: 'taxonomyPills' },
    ],
    trailingAction: { field: 'hanzi', as: 'speakButton' },
  },

  browseExpanded: {
    sections: [
      { field: 'meaning', as: 'fullGloss' },
      { field: 'phonetic', as: 'labeledEm', label: 'Sounds like' },
      { field: 'literal', as: 'labeledText', label: 'Literal' },
      { field: 'notes', as: 'noteBox' },
      { field: 'examples', as: 'exampleList' },
      { field: 'hanzi', as: 'componentWords', when: (c) => c.unit !== 'word' },
      { field: 'tags', as: 'tagPills' },
      { field: 'provenance', as: 'provenanceNote' },
    ],
    actions: [
      { action: 'strokePad', label: 'Strokes', when: (_c, ctx) => Boolean(ctx?.plugins?.strokes?.enabled) },
      { action: 'wordsHk', label: 'Words.hk ↗', when: (c) => c.unit !== 'sentence' },
      { action: 'cantoDict', label: 'CantoDict ↗', when: (c) => c.unit !== 'sentence' },
      { action: 'toggleMastered' },
      { action: 'toggleVisibility' },
      { action: 'copyHanzi', label: 'Copy 漢字' },
      { action: 'edit', label: 'Edit' },
      { action: 'delete', label: 'Delete', danger: true },
    ],
  },

  flashcardFront: {
    hanzi: [{ field: 'hanzi', as: 'fcMain' }],
    meaning: [{ field: 'meaning', as: 'fcMain' }],
  },

  flashcardBack: {
    common: [
      { field: 'jyutping', as: 'fcJyutping' },
      { field: 'jyutping', as: 'contourPills', limit: 12 },
    ],
    revealForHanziFront: [{ field: 'meaning', as: 'fcMeaning' }],
    revealForMeaningFront: [{ field: 'hanzi', as: 'fcMeaning' }],
    meta: [
      { field: 'phonetic', as: 'italicLine' },
      { field: 'literal', as: 'labeledLine', label: 'Literal' },
      { field: 'notes', as: 'plainLine' },
      { field: 'meaning', as: 'fullGloss' },
    ],
  },

  ankiTsv: {
    includePrivateByDefault: false,
    headers: ['#separator:Tab', '#html:true', '#tags column:3'],
    front: [{ field: 'hanzi', as: 'plain' }],
    back: [
      { field: 'jyutping', as: 'ankiMono' },
      { field: 'jyutping', as: 'ankiContours' },
      { field: 'meaning', as: 'ankiBold' },
      { field: 'phonetic', as: 'ankiItalic' },
      { field: 'literal', as: 'ankiSmallLabeled', label: 'Literal' },
      { field: 'notes', as: 'ankiSmallNote' },
    ],
    tagFields: ['category', 'unit', 'pos', 'tags'],
  },

  // Shared by Gemini tutor prompt instructions and Phase 2 paste-to-card importer.
  geminiLine: {
    includePrivateByDefault: false,
    delimiter: ' | ',
    fields: ['hanzi', 'jyutping', 'meaning', 'literal', 'notes'],
  },

  geminiCompactList: {
    includePrivateByDefault: false,
    header: 'My known Cantonese vocab (do not re-teach from scratch; build on these):',
    fields: ['hanzi', 'jyutping', 'meaning'],
  },
});
