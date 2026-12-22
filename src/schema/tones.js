/**
 * Cantonese tone map (Chao pitch contours), contour extraction,
 * non-blocking LSHK Jyutping linting, and Traditional Hanzi extraction.
 */

export const TONE_MAP = Object.freeze({
  1: Object.freeze({
    tone: 1,
    code: '55',
    label: 'High flat',
    desc: 'Steady high note — like holding "sing" on a high pitch.',
    color: 'var(--c1)',
    example: '詩 si1 (55) · poem',
  }),
  2: Object.freeze({
    tone: 2,
    code: '25',
    label: 'High rising',
    desc: 'Quick upward bounce — like asking "huh?" in surprise.',
    color: 'var(--c2)',
    example: '史 si2 (25) · history',
  }),
  3: Object.freeze({
    tone: 3,
    code: '33',
    label: 'Mid flat',
    desc: 'Calm, flat middle pitch — neutral speaking voice.',
    color: 'var(--c3)',
    example: '試 si3 (33) · try',
  }),
  4: Object.freeze({
    tone: 4,
    code: '21',
    label: 'Low falling',
    desc: 'Drops low and relaxed — like a soft sigh "oh…".',
    color: 'var(--c4)',
    example: '時 si4 (21) · time',
  }),
  5: Object.freeze({
    tone: 5,
    code: '23',
    label: 'Low rising',
    desc: 'Starts low, gently lifts to mid — never as high as Tone 2.',
    color: 'var(--c5)',
    example: '市 si5 (23) · market',
  }),
  6: Object.freeze({
    tone: 6,
    code: '22',
    label: 'Low flat',
    desc: 'Steady low pitch — noticeably lower than Tone 3 (33).',
    color: 'var(--c6)',
    example: '事 si6 (22) · matter',
  }),
});

const SYLLABLE_RE = /([a-z]+)([1-6])/i;
const NON_LSHK_EU_RE = /\b[a-z]*eu[a-z]*[1-6]\b/gi;
const INVALID_TONE_RE = /\b[a-z]+[0789]\b/gi;
const HANZI_CHAR_RE = /\p{Script=Han}/gu;

/**
 * Extract Chao pitch contour metadata for each Jyutping syllable.
 * Non-Jyutping tokens (punctuation, Konglish words without tone digits) are skipped.
 */
export function extractContours(jyutping) {
  const input = String(jyutping ?? '');
  return input
    .split(/[\s/]+/)
    .filter(Boolean)
    .map((tok) => {
      const m = tok.match(SYLLABLE_RE);
      if (!m) return null;
      const base = m[1].toLowerCase();
      const tone = Number.parseInt(m[2], 10);
      const info = TONE_MAP[tone];
      return {
        syl: `${base}${tone}`,
        base,
        tone,
        code: info.code,
        color: info.color,
        label: info.label,
        entering: /[ptk]$/.test(base),
      };
    })
    .filter(Boolean);
}

/**
 * Non-blocking LSHK Jyutping linter.
 * Flags common non-LSHK "eu" spellings and invalid tone digits (0, 7, 8, 9),
 * without penalising HK Konglish words alongside valid Jyutping syllables.
 */
export function lintJyutping(jyutping) {
  const input = String(jyutping ?? '').trim();
  const warnings = [];

  if (!input) {
    return { valid: false, warnings };
  }

  const euMatches = input.match(NON_LSHK_EU_RE) || [];
  for (const token of new Set(euMatches.map((t) => t.toLowerCase()))) {
    warnings.push(
      `Non-LSHK spelling "${token}" detected — use standard Jyutping "oe" or "eo" (e.g. neoi2, geoi2, ceoi1).`,
    );
  }

  const badToneMatches = input.match(INVALID_TONE_RE) || [];
  for (const token of new Set(badToneMatches.map((t) => t.toLowerCase()))) {
    warnings.push(
      `Invalid Cantonese tone digit in "${token}" — LSHK Jyutping uses tones 1–6.`,
    );
  }

  if (extractContours(input).length === 0) {
    warnings.push('No valid Jyutping syllables with tones 1–6 were found.');
  }

  return {
    valid: warnings.length === 0,
    warnings,
  };
}

/**
 * Extract unique Traditional Hanzi characters in first-appearance order.
 */
export function extractHanziChars(hanzi) {
  const matches = String(hanzi ?? '').match(HANZI_CHAR_RE) || [];
  return Array.from(new Set(matches));
}
