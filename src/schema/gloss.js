// Non-destructive, beginner-friendly spoken HK Cantonese gloss cleaner for dictionary cards.

const HANZI_ALL_RE = /\p{Script=Han}/gu;
const JYUTPING_SYL_RE = /[a-z]+[1-6]/i;

const NOISE_SEGMENT_RE =
  /^(?:Mandarin equivalent|see also|(?:old |archaic |dated )?variant of|CL:|M:|(?:a )?surname\b|surname\b)/i;
const ARCHAIC_OR_OFFTOPIC_RE = /courtesy or style name|dynastic China|\b(?:heroin|a disco)\b/i;
const NOISE_PAREN_PREFIX_RE =
  /^\((?:phonetic|literary|archaic|old|classical|dialect|Taiwan|PRC|fig\.)[^)]*\)/i;
const INLINE_CLASSIFIER_RE = /\b(?:CL|M):\s*[^/;,]+/gi;
const INLINE_MANDARIN_RE = /\b(?:Mandarin equivalent|see also):?\s*[^/;,]+/gi;
const INLINE_BRACKET_CITE_RE =
  /[\u4e00-\u9fff\u3400-\u4dbf]+[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü0-9]*\s*\[[^\]]*\]/gi;
const LEADING_TAG_RE =
  /^(?:\((?:Cantonese|Cant\.|colloquial|informal|verb|noun|adjective|adj\.?|adverb|adv\.?|phrase|pronoun|particle|classifier|conjunction|preposition|interjection|numeral|determiner|slang|grammar|esp\.?|usually|lit\.?|often|also|used|fig\.?)(?:\s*[/,;]\s*[a-z. ]+)*\)\s*)+/i;
const LEADING_BRACKET_TAG_RE = /^\[[^\]]*(?:measure word|verb|noun|adj|adv|particle|classifier|pronoun|phrase)[^\]]*\]\s*/i;
const LEADING_NUMBER_RE = /^\d+\.\s*/;
const READING_OVERRIDE_KEYS = new Set(['呢', '咁']);

export const CORE_GLOSS_OVERRIDES = Object.freeze({
  '係|hai6': 'to be; yes',
  '呢|ni1': 'this',
  '呢|ne1': 'what about…?; question particle',
  呢: 'this; question particle',
  '嘅|ge3': 'possessive / descriptive particle (’s / of)',
  我: 'I; me',
  你: 'you',
  佢: 'he; she; it; they (singular)',
  就: 'then; right away; simply',
  '唔|m4': "not; don't",
  '個|go3': 'general measure word (e.g. one, this one)',
  '咁|gam3': 'so; such (degree)',
  '咁|gam2': 'like this; so; then',
  '噉|gam2': 'like this; in that case; so',
  '嗰|go2': 'that',
  '好|hou2': 'good; very; okay',
  '啲|di1': 'some; a bit (plural classifier)',
  '啊|aa3': 'final particle (softens tone / exclamation)',
  '呀|aa3': 'final particle (friendly / softens tone)',
  '都|dou1': 'also; too; all; both',
  '喺|hai2': 'at; in; on (location)',
  '有|jau5': 'to have; there is',
  '冇|mou5': 'not have; there is no; none',
  即係: 'that is; meaning; in other words',
  即: 'namely; right away; immediately',
  '去|heoi3': 'to go',
  '嚟|lai4': 'to come',
  '到|dou3': 'to arrive; until; to reach',
  '咗|zo2': 'completed action particle (-ed / already)',
  '緊|gan2': 'ongoing action particle (-ing / right now)',
  '過|gwo3': 'experiential particle (have done before); to pass',
  '住|zyu6': 'continuous state particle; to live',
  '晒|saai3': 'all; completely; entirely',
  '埋|maai4': 'also; together; finish up',
  '哋|dei6': 'plural suffix for pronouns (we / you all / they)',
  '嘢|je5': 'thing; stuff',
  '話|waa6': 'to say; to speak; words',
  唔係: 'is not; no',
  '會|wui5': 'will; can; know how to',
  '喇|laa3': 'final particle (now / change of state)',
  '啦|laa1': 'final particle (suggestion / reassurance)',
  '喎|wo3': 'final particle (noticing / reminding)',
  '嘛|maa3': 'final particle (obvious / explaining)',
  '咩|me1': 'what?; really? (question particle)',
  乜嘢: 'what; what thing',
  但係: 'but; however',
  係咪: 'is it or not?; right?',
  '得|dak1': 'okay; can; able to; only',
  '要|jiu3': 'to want; to need; must',
  '想|soeng2': 'to want to; would like to; to think',
  '畀|bei2': 'to give; for; by',
  '講|gong2': 'to speak; to say; to talk',
  '睇|tai2': 'to look; to watch; to read',
  '做|zou6': 'to do; to make; to work as',
  '食|sik6': 'to eat',
  '飲|jam2': 'to drink',
  '知|zi1': 'to know (a fact)',
  '識|sik1': 'to know (a person / skill); know how to',
  '買|maai5': 'to buy',
  '字|zi6': 'character; word; letter',
  '鬼|gwai2': 'ghost; spirit; emphatic slang',
  '八|baat3': 'eight; nosy (slang)',
  '一|jat1': 'one (1)',
  '二|ji6': 'two (2 · counting / ordinals, not before 個)',
  '兩|loeng5': 'two (before classifiers, e.g. 兩個)',
  '三|saam1': 'three (3)',
  '四|sei3': 'four (4)',
  '五|ng5': 'five (5)',
  '六|luk6': 'six (6)',
  '七|cat1': 'seven (7)',
  '九|gau2': 'nine (9)',
  '十|sap6': 'ten (10)',
  '第|dai6': 'ordinal prefix (1st, 2nd, 3rd…)',
  '色|sik1': 'colour',
  '紅|hung4': 'red',
  '藍|laam4': 'blue',
  '黃|wong4': 'yellow',
  '綠|luk6': 'green',
  '白|baak6': 'white',
  '黑|haak1': 'black',
  '圓|jyun4': 'round; circle',
  '兜|dau1': 'bowl; pocket; to go around',
  '公|gung1': 'public; male (animal); grandfather',
});

function trimAtWordBoundary(text, maxLen) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s,;:/.-]+$/g, '')}…`;
}

function stripSenseNoise(segment) {
  let text = String(segment ?? '').trim();
  if (!text) return '';
  text = text.replace(INLINE_CLASSIFIER_RE, '');
  text = text.replace(INLINE_MANDARIN_RE, '');
  text = text.replace(INLINE_BRACKET_CITE_RE, '');
  text = text.replace(LEADING_BRACKET_TAG_RE, '');
  text = text.replace(/\s*\[[^\]]*\]/g, '');
  text = text.replace(/\(\s*(?:Cantonese|Cant\.?)\s*\)/gi, '');
  let prev;
  do {
    prev = text;
    text = text.trim().replace(LEADING_TAG_RE, '').replace(LEADING_NUMBER_RE, '');
  } while (text !== prev);
  return text.replace(/\s+/g, ' ').replace(/^[\s,;:/.-]+|[\s,;:/.-]+$/g, '').trim();
}

export function cleanDictionaryGloss(rawMeaning, { hanzi = '', jyutping = '', maxLen = 84 } = {}) {
  const raw = String(rawMeaning ?? '').trim();
  if (!raw) return '';

  const cleanHanzi = (String(hanzi ?? '').match(HANZI_ALL_RE) || []).join('');
  const firstSyl = String(jyutping ?? '').trim().toLowerCase().match(JYUTPING_SYL_RE)?.[0] || '';

  if (cleanHanzi) {
    const readingKey = firstSyl ? `${cleanHanzi}|${firstSyl}` : '';
    if (readingKey && Object.prototype.hasOwnProperty.call(CORE_GLOSS_OVERRIDES, readingKey)) {
      return trimAtWordBoundary(CORE_GLOSS_OVERRIDES[readingKey], maxLen);
    }
    const hasSpecificReading = READING_OVERRIDE_KEYS.has(cleanHanzi) && Boolean(firstSyl);
    if (!hasSpecificReading && Object.prototype.hasOwnProperty.call(CORE_GLOSS_OVERRIDES, cleanHanzi)) {
      return trimAtWordBoundary(CORE_GLOSS_OVERRIDES[cleanHanzi], maxLen);
    }
  }

  const segments = raw.split(/\s*\/\s*/);
  const senses = [];
  const seen = new Set();

  for (const rawSeg of segments) {
    const seg = rawSeg.trim();
    if (!seg) continue;
    if (NOISE_SEGMENT_RE.test(seg) || ARCHAIC_OR_OFFTOPIC_RE.test(seg) || NOISE_PAREN_PREFIX_RE.test(seg)) {
      continue;
    }
    const cleaned = stripSenseNoise(seg);
    if (!cleaned) continue;
    for (const part of cleaned.split(/\s*;\s*/)) {
      const sense = stripSenseNoise(part);
      if (!sense || NOISE_SEGMENT_RE.test(sense) || ARCHAIC_OR_OFFTOPIC_RE.test(sense)) continue;
      const key = sense.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      senses.push(sense);
      if (senses.length >= 3) break;
    }
    if (senses.length >= 3) break;
  }

  if (!senses.length) {
    const fallback = raw.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    return trimAtWordBoundary(fallback || raw, maxLen);
  }

  const picked = [];
  for (const sense of senses) {
    const candidate = picked.length ? `${picked.join('; ')}; ${sense}` : sense;
    if (candidate.length <= maxLen) {
      picked.push(sense);
    } else if (!picked.length) {
      return trimAtWordBoundary(sense, maxLen);
    } else {
      break;
    }
  }
  return picked.join('; ');
}

export function formatCardGloss(card) {
  const raw = String(card?.meaning ?? '').trim();
  if (!raw) return { primary: '', full: '', isSimplified: false };

  const isDictCard = card?.source === 'dictionary' || Boolean(card?.provenance);
  const userEditedMeaning = Array.isArray(card?.provenance?.editedFields)
    && card.provenance.editedFields.includes('meaning');
  if (!isDictCard || userEditedMeaning) {
    return { primary: raw, full: raw, isSimplified: false };
  }

  const primary = cleanDictionaryGloss(raw, {
    hanzi: card?.hanzi,
    jyutping: card?.jyutping,
  });
  return {
    primary,
    full: raw,
    isSimplified: primary !== raw,
  };
}
