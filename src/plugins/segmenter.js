// Longest-match spoken HK Cantonese segmenter for phrase/sentence word-breakdown chips.

const HANZI_RUN_RE = /\p{Script=Han}+/gu;

export const CORE_SPOKEN_WORDS = new Set([
  // Starter vocabulary & high-frequency spoken compounds
  '你好', '幸福', '靚女', '靚仔', '唔洗', '唔使', '客氣', '榮幸', '問題', '是但',
  '返工', '收工', '順利', '加油', '等緊', '趕時間', '時間', '覺得', '好玩', '好味',
  '喘氣', '掙扎', '十點', '瞓過龍', '聽唔到', '阻住', '地球', '捉到', '唔好', '唔好意思',
  '舉手', '唔好郁', '吹水', '子彈', '分錢', '想要', '一碗', '一杯', '一份', '一碟',
  '一籠', '滷肉飯', '凍檸茶', '檸茶', '奶茶', '茶餐廳', '落單', '埋單',
  // Pronouns, demonstratives & question words
  '我哋', '你哋', '佢哋', '大家', '自己', '人哋', '呢個', '嗰個', '呢啲', '嗰啲',
  '呢度', '嗰度', '邊度', '邊個', '點解', '點樣', '乜嘢', '咩嘢', '幾時', '幾多',
  '幾好', '好似', '原來', '其實', '應該', '可以', '可能', '唔係', '係唔係', '有冇',
  '冇嘢', '冇事', '得唔得', '好唔好', '可唔可以',
  // Everyday verbs & actions
  '唔該', '唔該晒', '多謝', '多謝晒', '對唔住', '早晨', '早唞', '拜拜', '再見',
  '食飯', '飲茶', '飲水', '睇戲', '睇書', '聽日', '今日', '尋日', '琴日', '而家',
  '依家', '啱啱', '頭先', '陣間', '遲啲', '早啲', '知道', '唔知', '明白', '鍾意',
  '唔鍾意', '開心', '唔開心', '辛苦', '舒服', '方便', '犀利', '得閒', '唔得閒',
  '出去', '返去', '返嚟', '過嚟', '行路', '搭車', '地鐵', '巴士', '屋企', '公司',
  '學校', '朋友', '屋企人', '電話', '手機', '香港', '廣東話', '粵語', '英文',
  '幫手', '小心', '準備', '開始', '結束', '記得', '唔記得', '決定', '需要', '希望',
  '擔心', '相信', '習慣', '聯絡', '傾偈', '吹波', '拍拖', '結婚', '買嘢', '食嘢',
  '飲嘢', '做嘢', '搵錢', '瞓覺', '起身', '沖涼', '刷牙', '換衫', '出街', '散步',
  '運動', '游水', '跑步', '打波', '打機', '睇到', '見到', '搵到', '買到', '做到',
  '去到', '返到', '講到', '唔到', '唔夠', '好耐', '唔耐', '一定', '真係', '成日',
  '有時', '平時', '通常', '突然', '終於', '差唔多', '完全', '特別', '最緊要', '緊要',
  '隨便', '無所謂', '唔緊要', '當然', '或者', '因為', '所以', '不過', '但係', '如果',
  '雖然', '跟住', '然後', '除咗', '同埋', '仲有', '仲係', '已經', '未曾', '開始',
  // Counting, ordinals, colours & shapes
  '放工', '一個', '兩個', '三個', '四個', '五個', '幾多個',
  '第一', '第二', '第三', '第四', '第幾', '第一次',
  '紅色', '藍色', '黃色', '綠色', '白色', '黑色', '橙色', '紫色', '粉紅色', '灰色',
  '圓形', '正方形', '長方形', '三角形', '星形', '心形',
]);

function primarySegment(hanzi) {
  const raw = String(hanzi ?? '').trim();
  return raw.split(/[/！!？?…\s]+/).filter(Boolean)[0] || raw;
}

function buildLookupFn(lexicon) {
  if (!lexicon) return (word) => CORE_SPOKEN_WORDS.has(word);
  if (typeof lexicon.has === 'function') {
    return (word) => lexicon.has(word) || CORE_SPOKEN_WORDS.has(word);
  }
  if (typeof lexicon === 'function') {
    return (word) => Boolean(lexicon(word)) || CORE_SPOKEN_WORDS.has(word);
  }
  return (word) => CORE_SPOKEN_WORDS.has(word);
}

export function segmentCantonese(text, { lexicon = null, maxLen = 4, unique = true } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  const hasWord = buildLookupFn(lexicon);
  const runs = raw.match(HANZI_RUN_RE) || [];
  const limit = Math.max(2, Number(maxLen) || 4);
  const seen = new Set();
  const out = [];

  for (const run of runs) {
    const chars = Array.from(run);
    let idx = 0;
    while (idx < chars.length) {
      let matched = '';
      const span = Math.min(limit, chars.length - idx);
      for (let len = span; len >= 2; len -= 1) {
        const candidate = chars.slice(idx, idx + len).join('');
        if (hasWord(candidate)) {
          matched = candidate;
          idx += len;
          break;
        }
      }
      if (!matched) {
        matched = chars[idx];
        idx += 1;
      }
      if (unique) {
        if (seen.has(matched)) continue;
        seen.add(matched);
      }
      out.push(matched);
    }
  }

  return out;
}

export function extractBreakdownTerms(card, options = {}) {
  if (!card || card.unit === 'word') return [];
  const terms = segmentCantonese(card.hanzi, options);
  if (!terms.length) return [];
  const primary = primarySegment(card.hanzi);
  if (terms.length === 1 && terms[0] === primary) return [];
  return terms;
}

export function createCantoneseSegmenter(defaults = {}) {
  return {
    id: 'cantonese-segmenter',
    segment: (text, options = {}) => segmentCantonese(text, { ...defaults, ...options }),
    getCardTerms: (card, options = {}) => extractBreakdownTerms(card, { ...defaults, ...options }),
  };
}
