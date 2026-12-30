// Deterministic spoken HK Cantonese mini-lesson pattern synthesiser (strict LSHK Jyutping).

const JYUTPING_SYL_RE = /[a-z]+[1-6]/i;

const PRONOUN_DEFS = Object.freeze([
  { hanzi: '我', jyutping: 'ngo5', subj: 'I', poss: 'my / mine', is3sg: false, is1sg: true },
  { hanzi: '你', jyutping: 'nei5', subj: 'you', poss: 'your / yours', is3sg: false, is1sg: false },
  { hanzi: '佢', jyutping: 'keoi5', subj: 'he / she', poss: 'his / hers', is3sg: true, is1sg: false },
  { hanzi: '我哋', jyutping: 'ngo5 dei6', subj: 'we', poss: 'our / ours', is3sg: false, is1sg: false },
  { hanzi: '你哋', jyutping: 'nei5 dei6', subj: 'you all', poss: 'your / yours (pl.)', is3sg: false, is1sg: false },
  { hanzi: '佢哋', jyutping: 'keoi5 dei6', subj: 'they', poss: 'their / theirs', is3sg: false, is1sg: false },
]);

const PRONOUN_FRAMES = Object.freeze([
  { hanzi: '有', jyutping: 'jau5', role: 'Statement', en: (p) => `${p.subj} ${p.is3sg ? 'has' : 'have'}` },
  { hanzi: '要', jyutping: 'jiu3', role: 'Statement', en: (p) => `${p.subj} ${p.is3sg ? 'wants / needs' : 'want / need'}` },
  { hanzi: '想', jyutping: 'soeng2', role: 'Statement', en: (p) => `${p.subj}'d like to` },
  { hanzi: '冇', jyutping: 'mou5', role: 'Negative', en: (p) => `${p.subj} ${p.is3sg ? "doesn't have" : "don't have"}` },
  { hanzi: '係', jyutping: 'hai6', role: 'Statement', en: (p) => `${p.subj} ${p.is1sg ? 'am' : p.is3sg ? 'is' : 'are'}` },
  { hanzi: '喺', jyutping: 'hai2', role: 'Statement', en: (p) => `${p.subj} ${p.is1sg ? 'am at' : p.is3sg ? 'is at' : 'are at'}` },
  { hanzi: '嘅', jyutping: 'ge3', role: 'Possessive', en: (p) => p.poss },
]);

function pat(hanzi, jyutping, meaning, lessonRole) {
  return Object.freeze({
    hanzi,
    jyutping,
    meaning,
    unit: 'phrase',
    lessonRole,
    isLessonPattern: true,
  });
}

function buildPronounPatterns(p) {
  return PRONOUN_FRAMES.map((frame) =>
    pat(`${p.hanzi}${frame.hanzi}`, `${p.jyutping} ${frame.jyutping}`, frame.en(p), frame.role),
  );
}

const VERB_AND_PARTICLE_PATTERNS = Object.freeze({
  有: [
    pat('我有', 'ngo5 jau5', 'I have', 'Statement'),
    pat('你有', 'nei5 jau5', 'you have', 'Statement'),
    pat('佢哋有', 'keoi5 dei6 jau5', 'they have', 'Statement'),
    pat('有冇', 'jau5 mou5', 'do you have…?', 'Question'),
  ],
  冇: [
    pat('我冇', 'ngo5 mou5', "I don't have", 'Negative'),
    pat('你冇', 'nei5 mou5', "you don't have", 'Negative'),
    pat('有冇', 'jau5 mou5', 'do you have…?', 'Question'),
    pat('冇去', 'mou5 heoi3', "didn't go", 'Negative'),
    pat('冇食', 'mou5 sik6', "haven't eaten", 'Negative'),
  ],
  要: [
    pat('我要', 'ngo5 jiu3', 'I want / need', 'Statement'),
    pat('你要', 'nei5 jiu3', 'you want / need', 'Statement'),
    pat('佢哋要', 'keoi5 dei6 jiu3', 'they want / need', 'Statement'),
    pat('唔要', 'm4 jiu3', "don't want", 'Negative'),
    pat('要唔要', 'jiu3 m4 jiu3', 'do you want…?', 'Question'),
  ],
  想: [
    pat('我想', 'ngo5 soeng2', "I'd like to", 'Statement'),
    pat('你想', 'nei5 soeng2', "you'd like to", 'Statement'),
    pat('唔想', 'm4 soeng2', "don't want to", 'Negative'),
    pat('想唔想', 'soeng2 m4 soeng2', 'would you like…?', 'Question'),
  ],
  需要: [
    pat('我需要', 'ngo5 seoi1 jiu3', 'I need', 'Statement'),
    pat('你需要', 'nei5 seoi1 jiu3', 'you need', 'Statement'),
    pat('佢哋需要', 'keoi5 dei6 seoi1 jiu3', 'they need', 'Statement'),
    pat('唔需要', 'm4 seoi1 jiu3', "don't need", 'Negative'),
  ],
  係: [
    pat('我係', 'ngo5 hai6', 'I am', 'Statement'),
    pat('你係', 'nei5 hai6', 'you are', 'Statement'),
    pat('唔係', 'm4 hai6', 'is not / no', 'Negative'),
    pat('係咪', 'hai6 mai6', 'is it…?', 'Question'),
    pat('係呀', 'hai6 aa3', 'yes / right', 'Everyday'),
  ],
  喺: [
    pat('我喺', 'ngo5 hai2', 'I am at', 'Statement'),
    pat('你喺', 'nei5 hai2', 'you are at', 'Statement'),
    pat('唔喺', 'm4 hai2', 'not at', 'Negative'),
    pat('喺呢度', 'hai2 ni1 dou6', 'right here', 'Everyday'),
  ],
  去: [
    pat('我去', 'ngo5 heoi3', "I'm going", 'Statement'),
    pat('你去', 'nei5 heoi3', "you're going", 'Statement'),
    pat('唔去', 'm4 heoi3', 'not going', 'Negative'),
    pat('冇去', 'mou5 heoi3', "didn't go", 'Negative'),
    pat('去唔去', 'heoi3 m4 heoi3', 'are you going…?', 'Question'),
  ],
  嚟: [
    pat('我嚟', 'ngo5 lai4', "I'm coming", 'Statement'),
    pat('唔嚟', 'm4 lai4', 'not coming', 'Negative'),
    pat('嚟唔嚟', 'lai4 m4 lai4', 'are you coming…?', 'Question'),
    pat('嚟咗', 'lai4 zo2', 'has arrived', 'Everyday'),
  ],
  食: [
    pat('我食', 'ngo5 sik6', "I'm eating / I eat", 'Statement'),
    pat('食咗', 'sik6 zo2', 'have eaten', 'Everyday'),
    pat('冇食', 'mou5 sik6', "haven't eaten", 'Negative'),
    pat('食唔食', 'sik6 m4 sik6', 'are you eating…?', 'Question'),
  ],
  飲: [
    pat('我飲', 'ngo5 jam2', "I'm drinking / I drink", 'Statement'),
    pat('唔飲', 'm4 jam2', "don't drink", 'Negative'),
    pat('飲唔飲', 'jam2 m4 jam2', 'would you like to drink…?', 'Question'),
    pat('飲咗', 'jam2 zo2', 'have drunk', 'Everyday'),
  ],
  睇: [
    pat('我睇', 'ngo5 tai2', "I'm looking / watching", 'Statement'),
    pat('唔睇', 'm4 tai2', 'not watching', 'Negative'),
    pat('睇唔睇', 'tai2 m4 tai2', 'are you watching…?', 'Question'),
    pat('睇過', 'tai2 gwo3', 'have seen / read', 'Everyday'),
  ],
  講: [
    pat('我講', 'ngo5 gong2', "I'm saying / I speak", 'Statement'),
    pat('唔講', 'm4 gong2', 'not saying', 'Negative'),
    pat('講咗', 'gong2 zo2', 'already said', 'Everyday'),
    pat('講緊', 'gong2 gan2', 'talking right now', 'Everyday'),
  ],
  做: [
    pat('我做', 'ngo5 zou6', "I'm doing", 'Statement'),
    pat('唔做', 'm4 zou6', 'not doing', 'Negative'),
    pat('做咗', 'zou6 zo2', 'done / did', 'Everyday'),
    pat('做緊', 'zou6 gan2', 'doing right now', 'Everyday'),
  ],
  知: [
    pat('我知', 'ngo5 zi1', 'I know', 'Statement'),
    pat('唔知', 'm4 zi1', "don't know", 'Negative'),
    pat('知唔知', 'zi1 m4 zi1', 'do you know…?', 'Question'),
  ],
  買: [
    pat('我買', 'ngo5 maai5', "I'm buying", 'Statement'),
    pat('唔買', 'm4 maai5', 'not buying', 'Negative'),
    pat('買唔買', 'maai5 m4 maai5', 'are you buying…?', 'Question'),
    pat('買咗', 'maai5 zo2', 'bought', 'Everyday'),
  ],
  畀: [
    pat('我畀', 'ngo5 bei2', "I'm giving / paying", 'Statement'),
    pat('畀你', 'bei2 nei5', 'for you / give you', 'Everyday'),
    pat('畀我', 'bei2 ngo5', 'give me', 'Everyday'),
    pat('唔畀', 'm4 bei2', "won't give / allow", 'Negative'),
  ],
  識: [
    pat('我識', 'ngo5 sik1', 'I know how / know them', 'Statement'),
    pat('唔識', 'm4 sik1', "don't know how / not acquainted", 'Negative'),
    pat('識唔識', 'sik1 m4 sik1', 'do you know how…?', 'Question'),
  ],
  會: [
    pat('我會', 'ngo5 wui5', 'I will / can', 'Statement'),
    pat('唔會', 'm4 wui5', "won't", 'Negative'),
    pat('會唔會', 'wui5 m4 wui5', 'will it…?', 'Question'),
  ],
  可以: [
    pat('我可以', 'ngo5 ho2 ji5', 'I can / may', 'Statement'),
    pat('唔可以', 'm4 ho2 ji5', 'cannot', 'Negative'),
    pat('可唔可以', 'ho2 m4 ho2 ji5', 'can / may I…?', 'Question'),
  ],
  鍾意: [
    pat('我鍾意', 'ngo5 zung1 ji3', 'I like', 'Statement'),
    pat('你鍾意', 'nei5 zung1 ji3', 'you like', 'Statement'),
    pat('唔鍾意', 'm4 zung1 ji3', "don't like", 'Negative'),
    pat('鍾唔鍾意', 'zung1 m4 zung1 ji3', 'do you like…?', 'Question'),
  ],
  得: [
    pat('唔得', 'm4 dak1', 'not okay', 'Negative'),
    pat('得唔得', 'dak1 m4 dak1', 'is it alright…?', 'Question'),
    pat('得咗', 'dak1 zo2', 'worked / got it', 'Everyday'),
    pat('得喇', 'dak1 laa3', 'all done / enough', 'Everyday'),
  ],
  好: [
    pat('唔好', 'm4 hou2', "don't / not good", 'Negative'),
    pat('好唔好', 'hou2 m4 hou2', 'is it okay…?', 'Question'),
    pat('好呀', 'hou2 aa3', 'sure / great', 'Everyday'),
    pat('好嘅', 'hou2 ge3', 'okay / sounds good', 'Everyday'),
  ],
  嘅: [
    pat('我嘅', 'ngo5 ge3', 'my / mine', 'Possessive'),
    pat('你嘅', 'nei5 ge3', 'your / yours', 'Possessive'),
    pat('佢嘅', 'keoi5 ge3', 'his / hers', 'Possessive'),
    pat('好嘅', 'hou2 ge3', 'okay / sounds good', 'Everyday'),
    pat('邊個嘅', 'bin1 go3 ge3', 'whose', 'Question'),
  ],
  個: [
    pat('呢個', 'ni1 go3', 'this one', 'Everyday'),
    pat('嗰個', 'go2 go3', 'that one', 'Everyday'),
    pat('一個', 'jat1 go3', 'one / a', 'Everyday'),
    pat('兩個', 'loeng5 go3', 'two', 'Everyday'),
    pat('邊個', 'bin1 go3', 'who / which one', 'Question'),
  ],
  啲: [
    pat('呢啲', 'ni1 di1', 'these', 'Everyday'),
    pat('嗰啲', 'go2 di1', 'those', 'Everyday'),
    pat('一啲', 'jat1 di1', 'some / a bit', 'Everyday'),
    pat('快啲', 'faai3 di1', 'hurry / faster', 'Everyday'),
    pat('多啲', 'do1 di1', 'more', 'Everyday'),
  ],
  咗: [
    pat('食咗', 'sik6 zo2', 'have eaten', 'Everyday'),
    pat('去咗', 'heoi3 zo2', 'went / have gone', 'Everyday'),
    pat('買咗', 'maai5 zo2', 'bought', 'Everyday'),
    pat('做咗', 'zou6 zo2', 'done / did', 'Everyday'),
    pat('唔見咗', 'm4 gin3 zo2', 'lost', 'Everyday'),
  ],
  緊: [
    pat('食緊', 'sik6 gan2', 'eating right now', 'Everyday'),
    pat('做緊', 'zou6 gan2', 'doing right now', 'Everyday'),
    pat('睇緊', 'tai2 gan2', 'watching / reading now', 'Everyday'),
    pat('等緊', 'dang2 gan2', 'waiting now', 'Everyday'),
  ],
  過: [
    pat('去過', 'heoi3 gwo3', 'have been to', 'Everyday'),
    pat('食過', 'sik6 gwo3', 'have tried eating', 'Everyday'),
    pat('睇過', 'tai2 gwo3', 'have seen', 'Everyday'),
    pat('聽過', 'teng1 gwo3', 'have heard', 'Everyday'),
  ],
  唔: [
    pat('唔係', 'm4 hai6', 'is not', 'Negative'),
    pat('唔好', 'm4 hou2', "don't / not good", 'Negative'),
    pat('唔該', 'm4 goi1', 'please / thanks', 'Everyday'),
    pat('唔使', 'm4 sai2', 'no need', 'Negative'),
    pat('唔知', 'm4 zi1', "don't know", 'Negative'),
  ],
  呀: [
    pat('係呀', 'hai6 aa3', 'yes / right', 'Everyday'),
    pat('好呀', 'hou2 aa3', 'sure / great', 'Everyday'),
    pat('唔係呀', 'm4 hai6 aa3', 'no, not really', 'Negative'),
    pat('點呀', 'dim2 aa3', 'how is it?', 'Question'),
  ],
  啊: [
    pat('係呀', 'hai6 aa3', 'yes / right', 'Everyday'),
    pat('好呀', 'hou2 aa3', 'sure / great', 'Everyday'),
    pat('唔係呀', 'm4 hai6 aa3', 'no, not really', 'Negative'),
    pat('點呀', 'dim2 aa3', 'how is it?', 'Question'),
  ],
  啦: [
    pat('好啦', 'hou2 laa1', 'okay then', 'Everyday'),
    pat('走啦', 'zau2 laa1', "let's go", 'Everyday'),
    pat('食飯啦', 'sik6 faan6 laa1', 'time to eat', 'Everyday'),
    pat('得喇', 'dak1 laa3', 'all done / enough', 'Everyday'),
  ],
  喇: [
    pat('好啦', 'hou2 laa1', 'okay then', 'Everyday'),
    pat('走啦', 'zau2 laa1', "let's go", 'Everyday'),
    pat('食飯啦', 'sik6 faan6 laa1', 'time to eat', 'Everyday'),
    pat('得喇', 'dak1 laa3', 'all done / enough', 'Everyday'),
  ],
  咩: [
    pat('係咩', 'hai6 me1', 'really? / is it?', 'Question'),
    pat('做咩', 'zou6 me1', 'what are you doing?', 'Question'),
    pat('睇咩', 'tai2 me1', 'what are you watching?', 'Question'),
    pat('食咩', 'sik6 me1', 'what are we eating?', 'Question'),
  ],
  乜: [
    pat('乜嘢', 'mat1 je5', 'what', 'Question'),
    pat('做咩', 'zou6 me1', 'what are you doing?', 'Question'),
    pat('睇咩', 'tai2 me1', 'what are you watching?', 'Question'),
    pat('食咩', 'sik6 me1', 'what are we eating?', 'Question'),
  ],
  喎: [
    pat('係喎', 'hai6 wo3', 'oh right!', 'Everyday'),
    pat('好正喎', 'hou2 zeng3 wo3', 'really awesome!', 'Everyday'),
    pat('唔係嘛', 'm4 hai6 maa3', 'no way / really?', 'Question'),
  ],
  嘛: [
    pat('係喎', 'hai6 wo3', 'oh right!', 'Everyday'),
    pat('好正喎', 'hou2 zeng3 wo3', 'really awesome!', 'Everyday'),
    pat('唔係嘛', 'm4 hai6 maa3', 'no way / really?', 'Question'),
  ],
  呢: [
    pat('呢個', 'ni1 go3', 'this one', 'Everyday'),
    pat('呢啲', 'ni1 di1', 'these', 'Everyday'),
    pat('呢度', 'ni1 dou6', 'here', 'Everyday'),
    pat('你呢', 'nei5 ne1', 'and you?', 'Question'),
  ],
  嗰: [
    pat('嗰個', 'go2 go3', 'that one', 'Everyday'),
    pat('嗰啲', 'go2 di1', 'those', 'Everyday'),
    pat('嗰度', 'go2 dou6', 'there', 'Everyday'),
    pat('嗰陣', 'go2 zan6', 'at that time', 'Everyday'),
  ],
  一: [
    pat('一個', 'jat1 go3', 'one (item)', 'Counting'),
    pat('第一', 'dai6 jat1', 'first (1st)', 'Ordinal'),
    pat('一次', 'jat1 ci3', 'once / one time', 'Counting'),
    pat('一點', 'jat1 dim2', 'one o’clock', 'Everyday'),
  ],
  二: [
    pat('第二', 'dai6 ji6', 'second (2nd)', 'Ordinal'),
    pat('十二', 'sap6 ji6', 'twelve (12)', 'Counting'),
    pat('二十', 'ji6 sap6', 'twenty (20)', 'Counting'),
    pat('二號', 'ji6 hou6', 'number two', 'Everyday'),
  ],
  兩: [
    pat('兩個', 'loeng5 go3', 'two (items)', 'Counting'),
    pat('兩杯', 'loeng5 bui1', 'two cups', 'Counting'),
    pat('兩碗', 'loeng5 wun2', 'two bowls', 'Counting'),
    pat('兩點', 'loeng5 dim2', 'two o’clock', 'Everyday'),
  ],
  三: [
    pat('三個', 'saam1 go3', 'three (items)', 'Counting'),
    pat('第三', 'dai6 saam1', 'third (3rd)', 'Ordinal'),
    pat('三點', 'saam1 dim2', 'three o’clock', 'Everyday'),
    pat('十三', 'sap6 saam1', 'thirteen (13)', 'Counting'),
  ],
  四: [
    pat('四個', 'sei3 go3', 'four (items)', 'Counting'),
    pat('第四', 'dai6 sei3', 'fourth (4th)', 'Ordinal'),
    pat('四點', 'sei3 dim2', 'four o’clock', 'Everyday'),
    pat('十四', 'sap6 sei3', 'fourteen (14)', 'Counting'),
  ],
  五: [
    pat('五個', 'ng5 go3', 'five (items)', 'Counting'),
    pat('第五', 'dai6 ng5', 'fifth (5th)', 'Ordinal'),
    pat('五點', 'ng5 dim2', 'five o’clock', 'Everyday'),
    pat('五蚊', 'ng5 man1', 'five dollars', 'Everyday'),
  ],
  六: [
    pat('六個', 'luk6 go3', 'six (items)', 'Counting'),
    pat('第六', 'dai6 luk6', 'sixth (6th)', 'Ordinal'),
    pat('六點', 'luk6 dim2', 'six o’clock', 'Everyday'),
  ],
  七: [
    pat('七個', 'cat1 go3', 'seven (items)', 'Counting'),
    pat('第七', 'dai6 cat1', 'seventh (7th)', 'Ordinal'),
    pat('七點', 'cat1 dim2', 'seven o’clock', 'Everyday'),
  ],
  八: [
    pat('八個', 'baat3 go3', 'eight (items)', 'Counting'),
    pat('第八', 'dai6 baat3', 'eighth (8th)', 'Ordinal'),
    pat('八號', 'baat3 hou6', 'number eight', 'Everyday'),
  ],
  九: [
    pat('九個', 'gau2 go3', 'nine (items)', 'Counting'),
    pat('第九', 'dai6 gau2', 'ninth (9th)', 'Ordinal'),
    pat('九點', 'gau2 dim2', 'nine o’clock', 'Everyday'),
  ],
  十: [
    pat('十個', 'sap6 go3', 'ten (items)', 'Counting'),
    pat('十二', 'sap6 ji6', 'twelve (12)', 'Counting'),
    pat('十點', 'sap6 dim2', 'ten o’clock', 'Everyday'),
    pat('十蚊', 'sap6 man1', 'ten dollars', 'Everyday'),
  ],
  第: [
    pat('第一', 'dai6 jat1', 'first (1st)', 'Ordinal'),
    pat('第二', 'dai6 ji6', 'second (2nd)', 'Ordinal'),
    pat('第三', 'dai6 saam1', 'third (3rd)', 'Ordinal'),
    pat('第幾', 'dai6 gei2', 'which (in order)?', 'Question'),
  ],
  色: [
    pat('紅色', 'hung4 sik1', 'red', 'Colour'),
    pat('藍色', 'laam4 sik1', 'blue', 'Colour'),
    pat('黃色', 'wong4 sik1', 'yellow', 'Colour'),
    pat('綠色', 'luk6 sik1', 'green', 'Colour'),
    pat('白色', 'baak6 sik1', 'white', 'Colour'),
    pat('黑色', 'haak1 sik1', 'black', 'Colour'),
  ],
  形: [
    pat('圓形', 'jyun4 jing4', 'circle; round shape', 'Shape'),
    pat('正方形', 'zing3 fong1 jing4', 'square', 'Shape'),
    pat('長方形', 'coeng4 fong1 jing4', 'rectangle', 'Shape'),
    pat('三角形', 'saam1 gok3 jing4', 'triangle', 'Shape'),
    pat('星形', 'sing1 jing4', 'star shape', 'Shape'),
    pat('心形', 'sam1 jing4', 'heart shape', 'Shape'),
  ],
});

const LESSON_PATTERN_MAP = Object.freeze({
  ...Object.fromEntries(PRONOUN_DEFS.map((p) => [p.hanzi, Object.freeze(buildPronounPatterns(p))])),
  ...VERB_AND_PARTICLE_PATTERNS,
});

function cleanTargetKey(hanzi) {
  const chars = String(hanzi ?? '').match(/\p{Script=Han}/gu) || [];
  return chars.join('');
}

export function hasLessonPatterns(hanzi) {
  const key = cleanTargetKey(hanzi);
  return Boolean(key && LESSON_PATTERN_MAP[key]);
}

export function getLessonPatterns(hanzi, { rootJyutping = '' } = {}) {
  const key = cleanTargetKey(hanzi);
  const patterns = LESSON_PATTERN_MAP[key];
  if (!patterns) return [];
  const firstSyl = String(rootJyutping ?? '').trim().toLowerCase().match(JYUTPING_SYL_RE)?.[0] || '';
  if (key === '呢' && firstSyl === 'ne1') {
    return [...patterns.filter((p) => p.jyutping.includes('ne1')), ...patterns.filter((p) => !p.jyutping.includes('ne1'))];
  }
  return [...patterns];
}

export function listAllLessonPatterns() {
  const out = [];
  for (const list of Object.values(LESSON_PATTERN_MAP)) {
    out.push(...list);
  }
  return out;
}
