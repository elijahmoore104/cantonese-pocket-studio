// Client-side CC-Canto and Words.hk dictionary parsers plus format detection.

import {
  normalisePosList,
  resolveUnitAlias,
} from '../schema/taxonomy.js';

const CC_CANTO_RE = /^([^\s[{/]+)(?:\s+([^\s[{/]+))?(?:\s+\[([^\]]*)\])?\s+\{([^}]+)\}(?:\s+\/(.*)\/)?(?:\s+#.*)?$/;
const CC_CANTO_POS_RE = /[[(]\s*(final\s+particle|measure\s+word|noun|verb|adj(?:ective)?\.?|adv(?:erb)?\.?|pron(?:oun)?\.?|part(?:icle)?\.?|clf\.?|classifier|interj(?:ection)?\.?)\s*[\])]/gi;
const CC_CANTO_DETECT_RE = /\S+\s+\{[a-z0-9\s,'-]+\}/i;
const CSV_HEADER_DETECT_RE = /(traditional|hanzi|headword|jyutping|english|meaning|詞頭|粵拼)/i;
const HANZI_RE = /\p{Script=Han}/u;
const JYUTPING_TOKEN_RE = /[a-z]+[1-6]/i;
const TAB_HEADERS = new Set(['traditional', 'hanzi', 'headword']);
const POS_TAG_RE = /\(pos:([^)]+)\)/gi;
const LABEL_TAG_RE = /\(label:([^)]+)\)/gi;

const CSV_HEADER_ALIASES = {
  hanzi: ['hanzi', 'traditional', 'trad', 'headword', 'word', 'tc', 'cantonese', 'phrase', '詞頭', '詞彙', '詞語'],
  jyutping: ['jyutping', 'jp', 'pronunciation', 'reading', 'pron', '粵拼'],
  meaning: ['meaning', 'english', 'eng', 'en', 'definition', 'def', 'gloss', '英文', '英文解釋'],
  literal: ['literal', 'lit', 'direct'],
  notes: ['notes', 'note', 'yue', 'explanation', 'yueexplanation', 'cantoneseexplanation', 'comment', '粵語解釋', '解釋'],
  pos: ['pos', 'partofspeech', '詞性'],
  unit: ['unit', 'granularity', 'type'],
  register: ['register', 'label', '語域', '標籤'],
  content: ['content'],
};

function stripBom(text) {
  return String(text ?? '').replace(/^\uFEFF/, '');
}

function splitHeadwordVariant(rawHanzi, rawJyutping) {
  const hanzi = String(rawHanzi ?? '').trim();
  const jyutping = String(rawJyutping ?? '').trim();
  if (!jyutping && hanzi.includes(':')) {
    const firstVariant = hanzi.split(',')[0].trim();
    const sepIdx = firstVariant.indexOf(':');
    if (sepIdx > 0) {
      return {
        hanzi: firstVariant.slice(0, sepIdx).trim(),
        jyutping: firstVariant.slice(sepIdx + 1).trim(),
      };
    }
  }
  return { hanzi, jyutping };
}

function pickString(item, keys) {
  for (const key of keys) {
    const val = item?.[key];
    if (Array.isArray(val)) {
      const joined = val.map((v) => String(v ?? '').trim()).filter(Boolean).join(' / ');
      if (joined) return joined;
    } else if (val !== undefined && val !== null) {
      const str = String(val).trim();
      if (str) return str;
    }
  }
  return '';
}

function mergeTaxonomy(rawPos, rawRegister, rawUnit, contentInfo = {}) {
  const pos = normalisePosList([
    ...(Array.isArray(rawPos) ? rawPos : rawPos ? [rawPos] : []),
    ...(contentInfo.posTokens || []),
    ...(rawRegister ? [rawRegister] : []),
  ]);
  const unit =
    resolveUnitAlias(rawUnit) ||
    contentInfo.unitHint ||
    resolveUnitAlias(rawPos) ||
    resolveUnitAlias(rawRegister) ||
    '';
  const register = rawRegister || (contentInfo.labelTokens || []).join(', ');
  return { pos, unit, register };
}

function extractWordsHkContent(content) {
  const lines = String(content ?? '').split(/\r?\n/);
  const eng = [];
  const yue = [];
  const posTokens = [];
  const labelTokens = [];
  let unitHint = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    for (const match of line.matchAll(POS_TAG_RE)) {
      const raw = match[1].trim();
      if (!raw) continue;
      posTokens.push(raw);
      if (!unitHint) unitHint = resolveUnitAlias(raw) || '';
    }
    for (const match of line.matchAll(LABEL_TAG_RE)) {
      const raw = match[1].trim();
      if (raw && !labelTokens.includes(raw)) labelTokens.push(raw);
    }

    const engMatch = line.match(/^(?:eng:|<eng>)\s*(.+)$/i);
    if (engMatch) {
      eng.push(engMatch[1].replace(/<\/eng>$/i, '').trim());
      continue;
    }
    const yueMatch = line.match(/^(?:yue:|<yue>)\s*(.+)$/i);
    if (yueMatch) {
      yue.push(yueMatch[1].replace(/<\/yue>$/i, '').trim());
    }
  }
  return {
    meaning: eng.join(' / ') || String(content ?? '').trim().slice(0, 160),
    notes: yue.join(' '),
    posTokens,
    labelTokens,
    unitHint,
  };
}

export function parseCsvRows(text) {
  const input = stripBom(text);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

function extractCcCantoPos(meaning) {
  const tokens = [];
  for (const match of String(meaning ?? '').matchAll(CC_CANTO_POS_RE)) {
    const raw = match[1].replace(/\s+/g, ' ').trim().toLowerCase();
    tokens.push(raw === 'final particle' ? 'particle' : raw);
  }
  return normalisePosList(tokens);
}

export function createCcCantoAdapter() {
  return {
    id: 'cc-canto',
    label: 'CC-Canto (.txt / .u8 / .cedict)',
    extensions: ['.txt', '.u8', '.cedict'],
    parseText(text) {
      const lines = stripBom(text).split(/\r?\n/);
      const entries = [];

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;

        const match = line.match(CC_CANTO_RE);
        if (match) {
          const hanzi = match[1].trim();
          const simplified = (match[2] || '').trim();
          const jyutping = match[4].trim();
          const meaning = match[5]
            ? match[5].replace(/\/+$/, '').split('/').map((s) => s.trim()).filter(Boolean).join(' / ')
            : '';
          const notes = simplified && simplified !== hanzi ? `Simplified: ${simplified}` : '';
          const pos = extractCcCantoPos(meaning);
          entries.push({ hanzi, jyutping, meaning, notes, ...(pos.length ? { pos } : {}) });
          continue;
        }

        if (line.includes('\t')) {
          const parts = line.split('\t').map((p) => p.trim());
          if (TAB_HEADERS.has(parts[0].toLowerCase())) continue;
          if (parts.length >= 3 && parts[0] && (parts[1] || parts[2])) {
            entries.push({
              hanzi: parts[0],
              jyutping: parts[1],
              meaning: parts[2],
              notes: parts[3] || '',
            });
          }
        }
      }

      return entries;
    },
  };
}

function mapHeaderIndices(headerRow) {
  const normHeaders = headerRow.map((h) => h.trim().toLowerCase().replace(/[\s_-]+/g, ''));
  const indices = {};
  let matched = false;
  for (const [field, aliases] of Object.entries(CSV_HEADER_ALIASES)) {
    const idx = normHeaders.findIndex((h) => aliases.includes(h));
    indices[field] = idx;
    if (idx !== -1) matched = true;
  }
  return { indices, matched };
}

export function createWordsHkAdapter() {
  return {
    id: 'words-hk',
    label: 'Words.hk (.csv / .json)',
    extensions: ['.csv', '.json'],
    parseText(text) {
      const clean = stripBom(text).trim();
      if (!clean) return [];

      if (clean.startsWith('[') || clean.startsWith('{')) {
        let parsed;
        try {
          parsed = JSON.parse(clean);
        } catch {
          return [];
        }
        const list = Array.isArray(parsed)
          ? parsed
          : parsed.entries || parsed.data || parsed.words || parsed.items || parsed.cards || [];
        if (!Array.isArray(list)) return [];

        return list
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const rawHanzi =
              pickString(item, ['hanzi', 'traditional', 'trad', 'headword', 'word', 'tc', '詞頭']) ||
              String(item.variants?.[0]?.w ?? '').trim();
            const rawJyutping =
              pickString(item, ['jyutping', 'jp', 'pronunciation', 'reading', 'pron', '粵拼']) ||
              String(item.variants?.[0]?.p ?? '').trim();
            const { hanzi, jyutping } = splitHeadwordVariant(rawHanzi, rawJyutping);
            const meaning = pickString(item, ['meaning', 'english', 'eng', 'en', 'definition', 'def', 'gloss', '英文']);
            const literal = pickString(item, ['literal', 'lit']);
            const notes = pickString(item, ['notes', 'note', 'yue', 'explanation', 'yue_explanation', '粵語解釋']);
            const registerRaw = pickString(item, ['register', 'label', '語域', '標籤']);
            const posRaw = item.pos ?? pickString(item, ['partofspeech', 'part_of_speech', '詞性']);
            const unitRaw = pickString(item, ['unit', 'granularity', 'type']);
            const contentInfo = item.content ? extractWordsHkContent(item.content) : {};
            const { pos, unit, register } = mergeTaxonomy(posRaw, registerRaw, unitRaw, contentInfo);
            if (!hanzi || (!jyutping && !meaning)) return null;
            return { hanzi, jyutping, meaning, literal, notes, register, pos, unit };
          })
          .filter(Boolean);
      }

      const rows = parseCsvRows(clean);
      if (!rows.length) return [];

      let { indices, matched } = mapHeaderIndices(rows[0]);
      let startRow = 1;

      if (!matched) {
        const first = rows[0];
        if (first.length >= 3 && HANZI_RE.test(first[0]) && JYUTPING_TOKEN_RE.test(first[1])) {
          indices = { hanzi: 0, jyutping: 1, meaning: 2, literal: 3, notes: 4, pos: -1, unit: -1, register: -1, content: -1 };
          startRow = 0;
        } else {
          return [];
        }
      }

      const read = (row, idx) => (idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '');
      const entries = [];

      for (let i = startRow; i < rows.length; i += 1) {
        const row = rows[i];
        const { hanzi, jyutping } = splitHeadwordVariant(read(row, indices.hanzi), read(row, indices.jyutping));
        let meaning = read(row, indices.meaning);
        const literal = read(row, indices.literal);
        let notes = read(row, indices.notes);
        const rawPos = read(row, indices.pos);
        const rawUnit = read(row, indices.unit);
        const rawRegister = read(row, indices.register);

        let contentInfo = {};
        if (indices.content >= 0) {
          const contentRaw = read(row, indices.content);
          if (contentRaw) {
            contentInfo = extractWordsHkContent(contentRaw);
            if (!meaning) meaning = contentInfo.meaning;
            if (!notes) notes = contentInfo.notes;
          }
        }

        const { pos, unit, register } = mergeTaxonomy(rawPos, rawRegister, rawUnit, contentInfo);
        if (!hanzi || (!jyutping && !meaning)) continue;
        entries.push({ hanzi, jyutping, meaning, literal, notes, register, pos, unit });
      }

      return entries;
    },
  };
}

export function detectDictionaryAdapterId(filename = '', sampleText = '') {
  const lowerName = String(filename ?? '').trim().toLowerCase();
  if (lowerName.endsWith('.json') || lowerName.endsWith('.csv')) return 'words-hk';
  if (lowerName.endsWith('.u8') || lowerName.endsWith('.cedict')) return 'cc-canto';

  const clean = stripBom(sampleText).trim();
  if (clean.startsWith('[') || clean.startsWith('{')) return 'words-hk';
  if (CC_CANTO_DETECT_RE.test(clean)) return 'cc-canto';

  const firstLine = clean.split(/\r?\n/).find((line) => line.trim().length > 0) || '';
  if (firstLine.includes(',') && CSV_HEADER_DETECT_RE.test(firstLine)) return 'words-hk';

  return 'cc-canto';
}
