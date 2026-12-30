// Deterministic offline HK Cantonese word & grammar marker plus Gemini AI marker prompt builder.

import { LESSONS } from '../data/lessons.js';
import { formatCardGloss } from '../schema/gloss.js';
import { lintJyutping } from '../schema/tones.js';
import { segmentCantonese } from './segmenter.js';

const HANZI_CHAR_RE = /\p{Script=Han}/gu;
const JP_CANDIDATE_RE = /\b[a-z]+[0-9]\b/gi;
const BIG_NUM_PREFIX_RE = /[十廿卅百千萬]/;
const EXCLUDED_SHI_BEFORE_RE = /[但還不可總就於]/;
const EXCLUDED_SHI_AFTER_RE = /[但否非]/;

export const JOURNAL_PROMPTS = Object.freeze([
  Object.freeze({
    id: 'jp-today',
    canto: '你今日做咗啲乜嘢呀？',
    jyutping: 'nei5 gam1 jat6 zou6 zo2 di1 mat1 je5 aa3?',
    en: 'What did you do today? Write 2–3 short sentences.',
  }),
  Object.freeze({
    id: 'jp-cafe',
    canto: '你想去茶餐廳叫啲咩食？',
    jyutping: 'nei5 soeng2 heoi3 caa4 caan1 teng1 giu3 di1 me1 sik6?',
    en: 'Order at a cha chaan teng using 一個, 兩個, or 唔該.',
  }),
  Object.freeze({
    id: 'jp-count',
    canto: '你身邊有幾多個嘢？數下啦！',
    jyutping: 'nei5 san1 bin1 jau5 gei2 do1 go3 je5? sou2 haa5 laa1!',
    en: 'Count things around you using 一個, 兩個, 三個…',
  }),
  Object.freeze({
    id: 'jp-colours',
    canto: '你最鍾意邊隻色？點解呀？',
    jyutping: 'nei5 zeoi3 zung1 ji3 bin1 zek3 sik1? dim2 gaai2 aa3?',
    en: 'Describe your favourite colour and an object with 嘅.',
  }),
  Object.freeze({
    id: 'jp-shapes',
    canto: '搵兩樣圓形或者正方形嘅嘢寫落嚟。',
    jyutping: 'wan2 loeng5 joeng6 jyun4 jing4 waak6 ze2 zing3 fong1 jing4 ge3 je5 se2 lok6 lai4.',
    en: 'Mention something round (圓形) or square (正方形) you saw today.',
  }),
  Object.freeze({
    id: 'jp-tomorrow',
    canto: '聽日你有冇計劃？',
    jyutping: 'ting1 jat6 nei5 jau5 mou5 gai3 waak6?',
    en: 'Write what you plan to do tomorrow using 聽日 and 我想去…',
  }),
  Object.freeze({
    id: 'jp-order',
    canto: '你今日第一樣做咗嘅嘢係乜嘢？',
    jyutping: 'nei5 gam1 jat6 dai6 jat1 joeng6 zou6 zo2 ge3 je5 hai6 mat1 je5?',
    en: 'Practise ordinals: 第一, 第二, 第三.',
  }),
  Object.freeze({
    id: 'jp-food',
    canto: '今日食咗咩好味嘅嘢？',
    jyutping: 'gam1 jat6 sik6 zo2 me1 hou2 mei6 ge3 je5?',
    en: 'Write about a meal or drink using 食咗, 飲咗, or 好味.',
  }),
  Object.freeze({
    id: 'jp-mood',
    canto: '今日開心唔開心呀？',
    jyutping: 'gam1 jat6 hoi1 sam1 m4 hoi1 sam1 aa3?',
    en: 'Share how you are feeling today using 好 or 唔太.',
  }),
  Object.freeze({
    id: 'jp-buy',
    canto: '最近買咗啲咩新嘢？幾多錢？',
    jyutping: 'zeoi3 gan6 maai5 zo2 di1 me1 san1 je5? gei2 do1 cin2?',
    en: 'Describe something you bought, its colour, and its price (蚊).',
  }),
  Object.freeze({
    id: 'jp-friend',
    canto: '講一句關於你朋友或者屋企人嘅嘢。',
    jyutping: 'gong2 jat1 geoi3 gwaan1 jyu1 nei5 pang4 jau5 waak6 ze2 uk1 kei2 jan4 ge3 je5.',
    en: 'Write a quick sentence about a friend or family member using 佢 or 佢哋.',
  }),
  Object.freeze({
    id: 'jp-free',
    canto: '隨便寫兩三句廣東話！',
    jyutping: 'ceoi4 bin2 se2 loeng5 saam1 geoi3 gwong2 dung1 waa2!',
    en: 'Free write! Add any new words you want to save to your deck.',
  }),
]);

const SPOKEN_HK_PRAISE_MARKERS = Object.freeze([
  '呢個', '嗰個', '呢啲', '嗰啲', '唔該', '兩個', '第二',
  '今日', '聽日', '尋日', '琴日', '而家', '鍾意', '好味', '乜嘢',
  '係', '冇', '唔', '嘅', '喺', '咗', '緊', '過', '啲',
  '呀', '啦', '喇', '喎', '嘛', '咩',
]);

function buildCurriculumVocabMap() {
  const map = new Map();
  for (const lesson of LESSONS) {
    for (const w of lesson.vocab || []) {
      const hz = String(w?.hanzi ?? '').trim();
      if (hz && !map.has(hz)) {
        map.set(hz, { ...w, lessonTitle: lesson.title, lessonId: lesson.id });
      }
    }
  }
  return map;
}

const CURRICULUM_VOCAB_MAP = buildCurriculumVocabMap();

function makeIssue({
  ruleId,
  severity,
  index,
  match,
  suggestion,
  applyReplacement = '',
  jyutping = '',
  message,
}) {
  return {
    ruleId,
    severity,
    index,
    end: index + match.length,
    match,
    suggestion,
    applyReplacement,
    jyutping,
    message,
  };
}

function scanRegexRule(text, regex, builder, occupiedRanges) {
  const results = [];
  const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
  let m;
  while ((m = re.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (occupiedRanges.some(([s, e]) => start < e && end > s)) continue;
    const issue = builder(m, text);
    if (!issue) continue;
    results.push(issue);
    occupiedRanges.push([issue.index, issue.end]);
  }
  return results;
}

export function markJournalGrammar(rawText) {
  const text = String(rawText ?? '');
  if (!text.trim()) {
    return {
      issues: [],
      praises: [],
      fixCount: 0,
      tipCount: 0,
      jyutpingCount: 0,
      scoreLabel: 'Write something first',
    };
  }

  const occupied = [];
  const issues = [];

  const rules = [
    [
      /二([個杯碗碟份籠隻張件本條位點蚊])/g,
      (m, src) => {
        const prev = m.index > 0 ? src[m.index - 1] : '';
        if (prev && BIG_NUM_PREFIX_RE.test(prev)) return null;
        const rep = `兩${m[1]}`;
        return makeIssue({
          ruleId: 'two-before-classifier',
          severity: 'fix',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'loeng5',
          message: `Standalone "two" before a classifier uses 兩 (loeng5) → ${rep}. Teens/tens like 十二個 keep 二.`,
        });
      },
    ],
    [
      /第兩/g,
      (m) => makeIssue({
        ruleId: 'ordinal-two',
        severity: 'fix',
        index: m.index,
        match: m[0],
        suggestion: '第二',
        applyReplacement: '第二',
        jyutping: 'dai6 ji6',
        message: 'Ordinals always use 二 (ji6): 第二 = 2nd, never 第兩.',
      }),
    ],
    [
      /唔有/g,
      (m) => makeIssue({
        ruleId: 'neg-have',
        severity: 'fix',
        index: m.index,
        match: m[0],
        suggestion: '冇',
        applyReplacement: '冇',
        jyutping: 'mou5',
        message: 'The negative of 有 (to have) in Cantonese is always 冇 (mou5), never 唔有.',
      }),
    ],
    [
      /唔冇/g,
      (m, src) => {
        const prev = m.index > 0 ? src[m.index - 1] : '';
        if (prev === '係') return null;
        return makeIssue({
          ruleId: 'double-neg-have',
          severity: 'fix',
          index: m.index,
          match: m[0],
          suggestion: '冇',
          applyReplacement: '冇',
          jyutping: 'mou5',
          message: '冇 already means "do not have", so drop the extra 唔.',
        });
      },
    ],
    [
      /不是/g,
      (m) => makeIssue({
        ruleId: 'written-not-be',
        severity: 'fix',
        index: m.index,
        match: m[0],
        suggestion: '唔係',
        applyReplacement: '唔係',
        jyutping: 'm4 hai6',
        message: 'Spoken HK Cantonese uses 唔係 (m4 hai6) instead of written/Mandarin 不是.',
      }),
    ],
    [
      /沒有/g,
      (m) => makeIssue({
        ruleId: 'written-not-have',
        severity: 'fix',
        index: m.index,
        match: m[0],
        suggestion: '冇',
        applyReplacement: '冇',
        jyutping: 'mou5',
        message: 'Spoken HK Cantonese uses 冇 (mou5) instead of written 沒有.',
      }),
    ],
    [
      /沒/g,
      (m, src) => {
        if (src[m.index + 1] === '有') return null;
        return makeIssue({
          ruleId: 'written-not-have',
          severity: 'fix',
          index: m.index,
          match: m[0],
          suggestion: '冇',
          applyReplacement: '冇',
          jyutping: 'mou5',
          message: 'Use spoken 冇 (mou5) instead of written 沒.',
        });
      },
    ],
    [
      /不要/g,
      (m) => makeIssue({
        ruleId: 'written-dont-want',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '唔要 / 唔好',
        applyReplacement: '唔要',
        jyutping: 'm4 jiu3 / m4 hou2',
        message: 'Use 唔要 ("don\'t want") or 唔好 ("don\'t [verb]") in spoken HK Cantonese.',
      }),
    ],
    [
      /不好/g,
      (m) => makeIssue({
        ruleId: 'written-not-good',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '唔好',
        applyReplacement: '唔好',
        jyutping: 'm4 hou2',
        message: 'Use 唔好 (m4 hou2) instead of written 不好.',
      }),
    ],
    [
      /不知道/g,
      (m) => makeIssue({
        ruleId: 'written-dont-know',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '唔知',
        applyReplacement: '唔知',
        jyutping: 'm4 zi1',
        message: 'Everyday HK Cantonese says 唔知 (m4 zi1) instead of 不知道.',
      }),
    ],
    [
      /不用/g,
      (m) => makeIssue({
        ruleId: 'written-no-need',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '唔使',
        applyReplacement: '唔使',
        jyutping: 'm4 sai2',
        message: 'Spoken HK Cantonese uses 唔使 (m4 sai2) for "no need".',
      }),
    ],
    [
      /我們|你們|他們|她們/g,
      (m) => {
        const map = { 我們: '我哋', 你們: '你哋', 他們: '佢哋', 她們: '佢哋' };
        const rep = map[m[0]];
        return makeIssue({
          ruleId: 'written-plural',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'dei6',
          message: `Colloquial HK Cantonese forms plural pronouns with 哋 (dei6) → ${rep}.`,
        });
      },
    ],
    [
      /這個|那個|這些|那些|這[裡裏]|那[裡裏]/g,
      (m) => {
        const map = {
          這個: '呢個',
          那個: '嗰個',
          這些: '呢啲',
          那些: '嗰啲',
          這裡: '呢度',
          這裏: '呢度',
          那裡: '嗰度',
          那裏: '嗰度',
        };
        const rep = map[m[0]];
        return makeIssue({
          ruleId: 'written-demonstrative',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: rep.startsWith('呢') ? 'ni1' : 'go2',
          message: `Use spoken HK demonstrative ${rep} instead of written ${m[0]}.`,
        });
      },
    ],
    [
      /[什甚]麼/g,
      (m) => makeIssue({
        ruleId: 'written-what',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '乜嘢 / 咩',
        applyReplacement: '乜嘢',
        jyutping: 'mat1 je5 / me1',
        message: 'In HK speech, say 乜嘢 (mat1 je5) or casual 咩 (me1) instead of 什麼.',
      }),
    ],
    [
      /哪[裡裏]|哪個/g,
      (m) => {
        const isWhichOne = m[0] === '哪個';
        const rep = isWhichOne ? '邊個' : '邊度';
        return makeIssue({
          ruleId: 'written-where',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: isWhichOne ? 'bin1 go3' : 'bin1 dou6',
          message: `Spoken HK Cantonese uses ${rep} instead of ${m[0]}.`,
        });
      },
    ],
    [
      /好吃/g,
      (m) => makeIssue({
        ruleId: 'written-delicious',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '好味',
        applyReplacement: '好味',
        jyutping: 'hou2 mei6',
        message: 'Natural HK Cantonese says 好味 (hou2 mei6) or 好食 (hou2 sik6) instead of 好吃.',
      }),
    ],
    [
      /喜歡/g,
      (m) => makeIssue({
        ruleId: 'written-like',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '鍾意',
        applyReplacement: '鍾意',
        jyutping: 'zung1 ji3',
        message: 'Everyday HK Cantonese says 鍾意 (zung1 ji3) instead of 喜歡.',
      }),
    ],
    [
      /今天|明天|昨天|現在/g,
      (m) => {
        const map = { 今天: '今日', 明天: '聽日', 昨天: '尋日', 現在: '而家' };
        const jpMap = { 今天: 'gam1 jat6', 明天: 'ting1 jat6', 昨天: 'cam4 jat6', 現在: 'ji4 gaa1' };
        const rep = map[m[0]];
        return makeIssue({
          ruleId: 'written-time',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: jpMap[m[0]],
          message: `Spoken HK Cantonese prefers ${rep} (${jpMap[m[0]]}) over ${m[0]}.`,
        });
      },
    ],
    [
      /東西/g,
      (m) => makeIssue({
        ruleId: 'written-thing',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '嘢',
        applyReplacement: '嘢',
        jyutping: 'je5',
        message: 'For "thing / stuff", HK speech uses 嘢 (je5) instead of 東西.',
      }),
    ],
    [
      /([我你佢])在/g,
      (m) => {
        const rep = `${m[1]}喺`;
        return makeIssue({
          ruleId: 'written-loc',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'hai2',
          message: `Use 喺 (hai2) for "at / in" in spoken HK Cantonese → ${rep}.`,
        });
      },
    ],
    [
      /([食去買做睇飲嚟走寫])了/g,
      (m) => {
        const rep = `${m[1]}咗`;
        return makeIssue({
          ruleId: 'written-aspect-le',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'zo2',
          message: `Completed actions use 咗 (zo2) in Cantonese → ${rep}.`,
        });
      },
    ],
    [
      /([我你佢])看/g,
      (m) => {
        const rep = `${m[1]}睇`;
        return makeIssue({
          ruleId: 'written-look',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'tai2',
          message: `Spoken HK Cantonese uses 睇 (tai2) for "look / watch / read" → ${rep}.`,
        });
      },
    ],
    [
      /看([書戲])/g,
      (m) => {
        const rep = `睇${m[1]}`;
        return makeIssue({
          ruleId: 'written-look',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'tai2',
          message: `Spoken HK Cantonese uses 睇 (tai2) → ${rep}.`,
        });
      },
    ],
    [
      /([我你佢])說/g,
      (m) => {
        const rep = `${m[1]}講`;
        return makeIssue({
          ruleId: 'written-speak',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'gong2',
          message: `Spoken HK Cantonese uses 講 (gong2) for "say / speak" → ${rep}.`,
        });
      },
    ],
    [
      /給([我你佢])/g,
      (m) => {
        const rep = `畀${m[1]}`;
        return makeIssue({
          ruleId: 'written-give',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'bei2',
          message: `Spoken HK Cantonese uses 畀 (bei2) for "give / for" → ${rep}.`,
        });
      },
    ],
    [
      /很([好靚忙大細多快慢開心貴平])/g,
      (m) => {
        const rep = `好${m[1]}`;
        return makeIssue({
          ruleId: 'written-very',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: rep,
          applyReplacement: rep,
          jyutping: 'hou2',
          message: `Cantonese uses 好 (hou2) for "very" instead of written 很 → ${rep}.`,
        });
      },
    ],
    [
      /的/g,
      (m, src) => {
        const prev = m.index > 0 ? src[m.index - 1] : '';
        const next = src[m.index + 1] || '';
        if (next === '士' || prev === '目' || prev === '確') return null;
        return makeIssue({
          ruleId: 'written-de',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: '嘅',
          applyReplacement: '嘅',
          jyutping: 'ge3',
          message: 'Use 嘅 (ge3) instead of written 的 for possession/description.',
        });
      },
    ],
    [
      /是/g,
      (m, src) => {
        const prev = m.index > 0 ? src[m.index - 1] : '';
        const next = src[m.index + 1] || '';
        if ((prev && EXCLUDED_SHI_BEFORE_RE.test(prev)) || (next && EXCLUDED_SHI_AFTER_RE.test(next))) {
          return null;
        }
        return makeIssue({
          ruleId: 'written-be',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: '係',
          applyReplacement: '係',
          jyutping: 'hai6',
          message: 'Use 係 (hai6) instead of written 是 for "to be" in spoken Cantonese.',
        });
      },
    ],
    [
      /[他她它]/g,
      (m, src) => {
        if (src[m.index + 1] === '們') return null;
        return makeIssue({
          ruleId: 'written-pronoun-3',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: '佢',
          applyReplacement: '佢',
          jyutping: 'keoi5',
          message: 'HK Cantonese uses gender-neutral 佢 (keoi5) for he / she / it.',
        });
      },
    ],
    [
      /吃/g,
      (m, src) => {
        const prev = m.index > 0 ? src[m.index - 1] : '';
        if (prev === '好') return null;
        return makeIssue({
          ruleId: 'written-eat',
          severity: 'tip',
          index: m.index,
          match: m[0],
          suggestion: '食',
          applyReplacement: '食',
          jyutping: 'sik6',
          message: 'Spoken HK Cantonese uses 食 (sik6) instead of 吃.',
        });
      },
    ],
    [
      /喝/g,
      (m) => makeIssue({
        ruleId: 'written-drink',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: '飲',
        applyReplacement: '飲',
        jyutping: 'jam2',
        message: 'Spoken HK Cantonese uses 飲 (jam2) instead of 喝.',
      }),
    ],
    [
      /嗎/g,
      (m) => makeIssue({
        ruleId: 'written-question-ma',
        severity: 'tip',
        index: m.index,
        match: m[0],
        suggestion: 'A-唔-A / 呀 (aa3)',
        applyReplacement: '',
        jyutping: 'aa3 / me1',
        message: 'Spoken HK prefers A-唔-A questions (係咪, 有冇, 要唔要) or final particles (呀 / 咩) over 嗎.',
      }),
    ],
  ];

  for (const [regex, builder] of rules) {
    issues.push(...scanRegexRule(text, regex, builder, occupied));
  }

  // Inline Jyutping lint (catches non-LSHK "eu" or invalid tone digits 0, 7–9).
  let jpMatch;
  const jpRe = new RegExp(JP_CANDIDATE_RE.source, 'gi');
  while ((jpMatch = jpRe.exec(text)) !== null) {
    const token = jpMatch[0];
    const lint = lintJyutping(token);
    if (lint.warnings.length > 0 && !lint.warnings[0].startsWith('No valid Jyutping')) {
      issues.push(
        makeIssue({
          ruleId: 'jyutping-lint',
          severity: 'jyutping',
          index: jpMatch.index,
          match: token,
          suggestion: 'LSHK oe/eo · tones 1–6',
          applyReplacement: '',
          jyutping: '',
          message: lint.warnings[0],
        }),
      );
    }
  }

  issues.sort((a, b) => a.index - b.index);

  const praises = [];
  for (const marker of SPOKEN_HK_PRAISE_MARKERS) {
    if (text.includes(marker) && !praises.includes(marker)) {
      praises.push(marker);
    }
  }

  const fixCount = issues.filter((i) => i.severity === 'fix').length;
  const tipCount = issues.filter((i) => i.severity === 'tip').length;
  const jyutpingCount = issues.filter((i) => i.severity === 'jyutping').length;

  let scoreLabel = 'Looking natural! ✓';
  if (fixCount > 0 || jyutpingCount > 0) {
    const parts = [];
    if (fixCount > 0) parts.push(`${fixCount} fix${fixCount === 1 ? '' : 'es'}`);
    if (tipCount > 0) parts.push(`${tipCount} HK tip${tipCount === 1 ? '' : 's'}`);
    if (jyutpingCount > 0) parts.push(`${jyutpingCount} Jyutping`);
    scoreLabel = parts.join(' · ');
  } else if (tipCount > 0) {
    scoreLabel = `${tipCount} HK spoken tip${tipCount === 1 ? '' : 's'}`;
  }

  return { issues, praises, fixCount, tipCount, jyutpingCount, scoreLabel };
}

export async function analyzeJournalWords(
  rawText,
  {
    cards = [],
    frequency = null,
    dictionary = null,
    getWordMastery = null,
  } = {},
) {
  const text = String(rawText ?? '').trim();
  const totalHanziChars = (text.match(HANZI_CHAR_RE) || []).length;
  if (!totalHanziChars) {
    return { tokens: [], inDeckCount: 0, knownNewCount: 0, manualCount: 0, totalHanziChars: 0 };
  }

  const deckByHanzi = new Map();
  const lexicon = new Set();
  for (const card of Array.isArray(cards) ? cards : []) {
    const hz = String(card?.hanzi ?? '').trim();
    if (!hz) continue;
    lexicon.add(hz);
    if (!deckByHanzi.has(hz)) deckByHanzi.set(hz, card);
  }
  for (const hz of CURRICULUM_VOCAB_MAP.keys()) {
    lexicon.add(hz);
  }
  if (typeof frequency?.getRankedEntries === 'function') {
    for (const row of frequency.getRankedEntries({ limit: 0 }) || []) {
      const w = String(row?.word || row?.hanzi || '').trim();
      if (w) lexicon.add(w);
    }
  }

  const segments = segmentCantonese(text, { lexicon, maxLen: 4, unique: true });
  const pendingUnmatched = [];

  for (const word of segments) {
    if (deckByHanzi.has(word) || CURRICULUM_VOCAB_MAP.has(word)) continue;
    const freqEntry = typeof frequency?.getEntry === 'function' ? frequency.getEntry(word) : null;
    pendingUnmatched.push({
      rank: freqEntry?.rank || 0,
      word,
      jyutping: freqEntry?.jyutping || '',
      meaning: freqEntry?.meaning || '',
    });
  }

  const resolvedDictMap = new Map();
  if (pendingUnmatched.length && typeof dictionary?.joinRankedWords === 'function') {
    try {
      const joined = await dictionary.joinRankedWords(pendingUnmatched, {
        includeFallback: true,
        limit: pendingUnmatched.length,
      });
      for (const row of joined?.rows || []) {
        if (row?.entry && row.entry.jyutping && row.entry.meaning) {
          resolvedDictMap.set(row.word, {
            matchedFrom: row.matchedFrom || 'dictionary',
            entry: row.entry,
          });
        }
      }
    } catch {
      // Degrade cleanly to frequency/manual if IndexedDB lookup fails.
    }
  }

  const tokens = [];
  let inDeckCount = 0;
  let knownNewCount = 0;
  let manualCount = 0;

  for (const word of segments) {
    const deckCard = deckByHanzi.get(word);
    if (deckCard) {
      inDeckCount += 1;
      tokens.push({
        hanzi: word,
        status: 'in-deck',
        source: deckCard.source || 'deck',
        cardId: deckCard.id,
        jyutping: deckCard.jyutping || '',
        meaning: formatCardGloss(deckCard).primary,
        unit: deckCard.unit || 'word',
        pos: Array.isArray(deckCard.pos) ? deckCard.pos : [],
        notes: deckCard.notes || '',
        mastery: typeof getWordMastery === 'function' ? getWordMastery(deckCard.id) : null,
      });
      continue;
    }

    const lessonVocab = CURRICULUM_VOCAB_MAP.get(word);
    if (lessonVocab) {
      knownNewCount += 1;
      tokens.push({
        hanzi: word,
        status: 'known',
        source: 'lesson',
        jyutping: lessonVocab.jyutping || '',
        meaning: lessonVocab.meaning || '',
        unit: lessonVocab.unit || 'word',
        pos: Array.isArray(lessonVocab.pos) ? lessonVocab.pos : [],
        notes: lessonVocab.notes || `From ${lessonVocab.lessonTitle}`,
      });
      continue;
    }

    const dictHit = resolvedDictMap.get(word);
    if (dictHit?.entry) {
      knownNewCount += 1;
      const entry = dictHit.entry;
      const cleanMeaning = formatCardGloss({
        hanzi: word,
        jyutping: entry.jyutping,
        meaning: entry.meaning,
        source: 'dictionary',
      }).primary;
      tokens.push({
        hanzi: word,
        status: 'known',
        source: dictHit.matchedFrom === 'cifu' ? 'cifu' : 'dictionary',
        jyutping: entry.jyutping || '',
        meaning: cleanMeaning || entry.meaning || '',
        unit: entry.unit || 'word',
        pos: Array.isArray(entry.pos) ? entry.pos : [],
        notes: 'Added from daily journal',
        provenance: entry.source ? {
          upstream: entry.source,
          importedFields: ['hanzi', 'jyutping', 'meaning'],
          editedFields: [],
          addedFields: [],
        } : undefined,
      });
      continue;
    }

    const freqEntry = typeof frequency?.getEntry === 'function' ? frequency.getEntry(word) : null;
    if (freqEntry?.jyutping && freqEntry?.meaning) {
      knownNewCount += 1;
      const cleanMeaning = formatCardGloss({
        hanzi: word,
        jyutping: freqEntry.jyutping,
        meaning: freqEntry.meaning,
        source: 'dictionary',
      }).primary;
      tokens.push({
        hanzi: word,
        status: 'known',
        source: 'cifu',
        jyutping: freqEntry.jyutping,
        meaning: cleanMeaning || freqEntry.meaning,
        unit: 'word',
        pos: [],
        notes: 'Added from daily journal',
      });
      continue;
    }

    manualCount += 1;
    tokens.push({
      hanzi: word,
      status: 'manual',
      source: 'manual',
      jyutping: '',
      meaning: '',
      unit: word.length >= 4 ? 'phrase' : 'word',
      pos: [],
      notes: 'Added from daily journal',
    });
  }

  return { tokens, inDeckCount, knownNewCount, manualCount, totalHanziChars };
}

export function buildJournalAiPrompt({ text = '', englishIntent = '' } = {}) {
  const entryText = String(text ?? '').trim();
  const intent = String(englishIntent ?? '').trim();
  const intentBlock = intent
    ? `\n**What I meant in English:** ${intent}\n`
    : '';
  return `You are my Hong Kong Cantonese journal marker. Keep your feedback concise and easy to read on a phone.

### My Cantonese Journal Entry
${entryText}
${intentBlock}
### Please reply with:
1. **Natural HK spoken rewrite** (Traditional characters) + standard LSHK \`Jyutping\` + Chao contours (\`55 / 25 / 33 / 21 / 23 / 22\`).
2. **Word & grammar marks:** Brief bullets explaining any unnatural written/Mandarin wording, classifier fixes (e.g. \`兩個\` vs \`二個\`), tone shifts, or lazy sounds (懶音).
3. **Words to add to my deck:** End with copyable 1-line entries in this exact format so I can paste them back into Cantonese Pocket Studio:
\`Traditional | Jyutping | Meaning | Literal | Note\``;
}
