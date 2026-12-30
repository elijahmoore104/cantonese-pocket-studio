// Handcrafted spoken HK Cantonese lesson curriculum (strict LSHK Jyutping, zero Mandarin).

function tok(hanzi, jyutping) {
  return Object.freeze({ hanzi, jyutping });
}

function vocab(hanzi, jyutping, meaning, unit = 'word', pos = [], notes = '') {
  return Object.freeze({ hanzi, jyutping, meaning, unit, pos: Object.freeze(pos), notes });
}

function sentence(id, hanzi, jyutping, meaning, blankIndex, tokens) {
  const frozenTokens = Object.freeze(tokens);
  return Object.freeze({
    id,
    hanzi,
    jyutping,
    meaning,
    blankIndex,
    targetHanzi: frozenTokens[blankIndex]?.hanzi || '',
    tokens: frozenTokens,
  });
}

export const LESSON_UNITS = Object.freeze([
  Object.freeze({
    id: 'unit-1',
    title: 'Unit 1 · Core Essentials',
    description: 'Pronouns, being, having, wanting, and polite requests.',
    lessonIds: Object.freeze(['u1-l1', 'u1-l2', 'u1-l3']),
  }),
  Object.freeze({
    id: 'unit-2',
    title: 'Unit 2 · Everyday Hong Kong',
    description: 'Going places, ordering at a cha chaan teng, and ownership.',
    lessonIds: Object.freeze(['u2-l1', 'u2-l2', 'u2-l3']),
  }),
  Object.freeze({
    id: 'unit-3',
    title: 'Unit 3 · Numbers & Counting',
    description: 'Count 1–10, order items with 個 (and 兩個!), and say 1st, 2nd, 3rd.',
    lessonIds: Object.freeze(['u3-l1', 'u3-l2', 'u3-l3', 'u3-l4']),
  }),
  Object.freeze({
    id: 'unit-4',
    title: 'Unit 4 · Colours & Shapes',
    description: 'Describe everyday colours, shades, and shapes in spoken HK Cantonese.',
    lessonIds: Object.freeze(['u4-l1', 'u4-l2', 'u4-l3']),
  }),
]);

export const LESSONS = Object.freeze([
  Object.freeze({
    id: 'u1-l1',
    unitId: 'unit-1',
    tag: 'lesson-1-1',
    title: 'I, You & Be',
    subtitle: 'Introduce people and ask simple is/is-not questions.',
    vocab: Object.freeze([
      vocab('我', 'ngo5', 'I; me', 'word', ['pronoun']),
      vocab('你', 'nei5', 'you', 'word', ['pronoun']),
      vocab('佢', 'keoi5', 'he; she; it', 'word', ['pronoun']),
      vocab('係', 'hai6', 'to be; yes', 'word', ['verb']),
      vocab('唔係', 'm4 hai6', 'is not; no', 'word', ['verb']),
    ]),
    sentences: Object.freeze([
      sentence('u1-l1-s1', '我係香港人', 'ngo5 hai6 hoeng1 gong2 jan4', 'I am a Hongkonger.', 1, [
        tok('我', 'ngo5'), tok('係', 'hai6'), tok('香港人', 'hoeng1 gong2 jan4'),
      ]),
      sentence('u1-l1-s2', '你係咪忙呀？', 'nei5 hai6 mai6 mong4 aa3?', 'Are you busy?', 1, [
        tok('你', 'nei5'), tok('係咪', 'hai6 mai6'), tok('忙呀', 'mong4 aa3'),
      ]),
      sentence('u1-l1-s3', '佢唔係我朋友', 'keoi5 m4 hai6 ngo5 pang4 jau5', 'They are not my friend.', 1, [
        tok('佢', 'keoi5'), tok('唔係', 'm4 hai6'), tok('我朋友', 'ngo5 pang4 jau5'),
      ]),
      sentence('u1-l1-s4', '我唔係老師', 'ngo5 m4 hai6 lou5 si1', 'I am not a teacher.', 0, [
        tok('我', 'ngo5'), tok('唔係', 'm4 hai6'), tok('老師', 'lou5 si1'),
      ]),
      sentence('u1-l1-s5', '佢係靚女', 'keoi5 hai6 leng3 neoi2', 'She is pretty.', 0, [
        tok('佢', 'keoi5'), tok('係', 'hai6'), tok('靚女', 'leng3 neoi2'),
      ]),
      sentence('u1-l1-s6', '你係我朋友', 'nei5 hai6 ngo5 pang4 jau5', 'You are my friend.', 0, [
        tok('你', 'nei5'), tok('係', 'hai6'), tok('我朋友', 'ngo5 pang4 jau5'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u1-l2',
    unitId: 'unit-1',
    tag: 'lesson-1-2',
    title: 'Have & This/That',
    subtitle: 'Talk about having, not having, and pointing things out.',
    vocab: Object.freeze([
      vocab('有', 'jau5', 'to have; there is', 'word', ['verb']),
      vocab('冇', 'mou5', 'not have; none', 'word', ['verb']),
      vocab('呢個', 'ni1 go3', 'this one', 'word', ['pronoun']),
      vocab('嗰個', 'go2 go3', 'that one', 'word', ['pronoun']),
      vocab('啲', 'di1', 'some; a bit (pl.)', 'word', ['classifier']),
    ]),
    sentences: Object.freeze([
      sentence('u1-l2-s1', '我有時間', 'ngo5 jau5 si4 gaan3', 'I have time.', 1, [
        tok('我', 'ngo5'), tok('有', 'jau5'), tok('時間', 'si4 gaan3'),
      ]),
      sentence('u1-l2-s2', '佢冇錢', 'keoi5 mou5 cin2', 'They have no money.', 1, [
        tok('佢', 'keoi5'), tok('冇', 'mou5'), tok('錢', 'cin2'),
      ]),
      sentence('u1-l2-s3', '你有冇呢個？', 'nei5 jau5 mou5 ni1 go3?', 'Do you have this one?', 2, [
        tok('你', 'nei5'), tok('有冇', 'jau5 mou5'), tok('呢個', 'ni1 go3'),
      ]),
      sentence('u1-l2-s4', '我要嗰個', 'ngo5 jiu3 go2 go3', 'I want that one.', 2, [
        tok('我', 'ngo5'), tok('要', 'jiu3'), tok('嗰個', 'go2 go3'),
      ]),
      sentence('u1-l2-s5', '呢啲好靚', 'ni1 di1 hou2 leng3', 'These are very pretty.', 0, [
        tok('呢啲', 'ni1 di1'), tok('好', 'hou2'), tok('靚', 'leng3'),
      ]),
      sentence('u1-l2-s6', '我冇問題', 'ngo5 mou5 man6 tai4', 'I have no problem.', 1, [
        tok('我', 'ngo5'), tok('冇', 'mou5'), tok('問題', 'man6 tai4'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u1-l3',
    unitId: 'unit-1',
    tag: 'lesson-1-3',
    title: 'Want, Need & Please',
    subtitle: 'Ask politely for things and express what you want to do.',
    vocab: Object.freeze([
      vocab('要', 'jiu3', 'to want; to need', 'word', ['verb']),
      vocab('想', 'soeng2', 'would like to', 'word', ['verb']),
      vocab('唔要', 'm4 jiu3', "don't want", 'phrase', ['verb']),
      vocab('畀', 'bei2', 'to give; for', 'word', ['verb']),
      vocab('唔該', 'm4 goi1', 'please; thanks', 'word', ['interjection']),
    ]),
    sentences: Object.freeze([
      sentence('u1-l3-s1', '我要呢個', 'ngo5 jiu3 ni1 go3', 'I want this one.', 1, [
        tok('我', 'ngo5'), tok('要', 'jiu3'), tok('呢個', 'ni1 go3'),
      ]),
      sentence('u1-l3-s2', '我想去食飯', 'ngo5 soeng2 heoi3 sik6 faan6', 'I would like to go eat.', 1, [
        tok('我', 'ngo5'), tok('想', 'soeng2'), tok('去', 'heoi3'), tok('食飯', 'sik6 faan6'),
      ]),
      sentence('u1-l3-s3', '我唔要嗰個', 'ngo5 m4 jiu3 go2 go3', "I don't want that one.", 1, [
        tok('我', 'ngo5'), tok('唔要', 'm4 jiu3'), tok('嗰個', 'go2 go3'),
      ]),
      sentence('u1-l3-s4', '唔該畀我呢個', 'm4 goi1 bei2 ngo5 ni1 go3', 'Please give me this one.', 1, [
        tok('唔該', 'm4 goi1'), tok('畀', 'bei2'), tok('我', 'ngo5'), tok('呢個', 'ni1 go3'),
      ]),
      sentence('u1-l3-s5', '你要唔要飲茶？', 'nei5 jiu3 m4 jiu3 jam2 caa4?', 'Do you want to go for dim sum?', 1, [
        tok('你', 'nei5'), tok('要唔要', 'jiu3 m4 jiu3'), tok('飲茶', 'jam2 caa4'),
      ]),
      sentence('u1-l3-s6', '佢哋想買嘢', 'keoi5 dei6 soeng2 maai5 je5', 'They want to buy something.', 1, [
        tok('佢哋', 'keoi5 dei6'), tok('想', 'soeng2'), tok('買', 'maai5'), tok('嘢', 'je5'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u2-l1',
    unitId: 'unit-2',
    tag: 'lesson-2-1',
    title: 'Going & Doing',
    subtitle: 'Say where you are, where you are going, and what is done.',
    vocab: Object.freeze([
      vocab('去', 'heoi3', 'to go', 'word', ['verb']),
      vocab('嚟', 'lai4', 'to come', 'word', ['verb']),
      vocab('喺', 'hai2', 'at; in; on', 'word', ['verb']),
      vocab('做', 'zou6', 'to do; to make', 'word', ['verb']),
      vocab('咗', 'zo2', 'completed (-ed)', 'word', ['particle']),
    ]),
    sentences: Object.freeze([
      sentence('u2-l1-s1', '我去買嘢', 'ngo5 heoi3 maai5 je5', 'I am going shopping.', 1, [
        tok('我', 'ngo5'), tok('去', 'heoi3'), tok('買', 'maai5'), tok('嘢', 'je5'),
      ]),
      sentence('u2-l1-s2', '佢嚟咗啦', 'keoi5 lai4 zo2 laa1', 'They have arrived.', 1, [
        tok('佢', 'keoi5'), tok('嚟', 'lai4'), tok('咗', 'zo2'), tok('啦', 'laa1'),
      ]),
      sentence('u2-l1-s3', '你喺邊度？', 'nei5 hai2 bin1 dou6?', 'Where are you?', 1, [
        tok('你', 'nei5'), tok('喺', 'hai2'), tok('邊度', 'bin1 dou6'),
      ]),
      sentence('u2-l1-s4', '我做咗啦', 'ngo5 zou6 zo2 laa1', 'I already did it.', 1, [
        tok('我', 'ngo5'), tok('做', 'zou6'), tok('咗', 'zo2'), tok('啦', 'laa1'),
      ]),
      sentence('u2-l1-s5', '佢哋去咗食飯', 'keoi5 dei6 heoi3 zo2 sik6 faan6', 'They went to eat.', 2, [
        tok('佢哋', 'keoi5 dei6'), tok('去', 'heoi3'), tok('咗', 'zo2'), tok('食飯', 'sik6 faan6'),
      ]),
      sentence('u2-l1-s6', '我喺呢度', 'ngo5 hai2 ni1 dou6', 'I am right here.', 1, [
        tok('我', 'ngo5'), tok('喺', 'hai2'), tok('呢度', 'ni1 dou6'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u2-l2',
    unitId: 'unit-2',
    tag: 'lesson-2-2',
    title: 'Food & Café',
    subtitle: 'Order drinks, praise food, and ask for the bill.',
    vocab: Object.freeze([
      vocab('食', 'sik6', 'to eat', 'word', ['verb']),
      vocab('飲', 'jam2', 'to drink', 'word', ['verb']),
      vocab('買', 'maai5', 'to buy', 'word', ['verb']),
      vocab('好味', 'hou2 mei6', 'delicious', 'word', ['adjective']),
      vocab('埋單', 'maai4 daan1', 'pay the bill', 'word', ['verb']),
    ]),
    sentences: Object.freeze([
      sentence('u2-l2-s1', '我想飲凍檸茶', 'ngo5 soeng2 jam2 dung3 ling4 caa4', 'I would like an iced lemon tea.', 2, [
        tok('我', 'ngo5'), tok('想', 'soeng2'), tok('飲', 'jam2'), tok('凍檸茶', 'dung3 ling4 caa4'),
      ]),
      sentence('u2-l2-s2', '呢個好味呀', 'ni1 go3 hou2 mei6 aa3', 'This one is delicious!', 1, [
        tok('呢個', 'ni1 go3'), tok('好味', 'hou2 mei6'), tok('呀', 'aa3'),
      ]),
      sentence('u2-l2-s3', '唔該埋單', 'm4 goi1 maai4 daan1', 'Bill please.', 1, [
        tok('唔該', 'm4 goi1'), tok('埋單', 'maai4 daan1'),
      ]),
      sentence('u2-l2-s4', '你食咗飯未呀？', 'nei5 sik6 zo2 faan6 mei6 aa3?', 'Have you eaten yet?', 1, [
        tok('你', 'nei5'), tok('食', 'sik6'), tok('咗', 'zo2'), tok('飯', 'faan6'), tok('未呀', 'mei6 aa3'),
      ]),
      sentence('u2-l2-s5', '我去買奶茶', 'ngo5 heoi3 maai5 naai5 caa4', 'I am going to buy milk tea.', 2, [
        tok('我', 'ngo5'), tok('去', 'heoi3'), tok('買', 'maai5'), tok('奶茶', 'naai5 caa4'),
      ]),
      sentence('u2-l2-s6', '佢飲緊茶', 'keoi5 jam2 gan2 caa4', 'They are drinking tea now.', 1, [
        tok('佢', 'keoi5'), tok('飲', 'jam2'), tok('緊', 'gan2'), tok('茶', 'caa4'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u2-l3',
    unitId: 'unit-2',
    tag: 'lesson-2-3',
    title: 'Ownership & Particles',
    subtitle: 'Say mine/yours, ask who or what, and soften your tone.',
    vocab: Object.freeze([
      vocab('嘅', 'ge3', 'possessive (’s / of)', 'word', ['particle']),
      vocab('邊個', 'bin1 go3', 'who; which one', 'word', ['pronoun']),
      vocab('乜嘢', 'mat1 je5', 'what', 'word', ['pronoun']),
      vocab('好', 'hou2', 'good; okay; very', 'word', ['adjective']),
      vocab('呀', 'aa3', 'friendly final particle', 'word', ['particle']),
    ]),
    sentences: Object.freeze([
      sentence('u2-l3-s1', '呢個係我嘅', 'ni1 go3 hai6 ngo5 ge3', 'This one is mine.', 3, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('我', 'ngo5'), tok('嘅', 'ge3'),
      ]),
      sentence('u2-l3-s2', '嗰個係邊個嘅？', 'go2 go3 hai6 bin1 go3 ge3?', 'Whose is that one?', 2, [
        tok('嗰個', 'go2 go3'), tok('係', 'hai6'), tok('邊個', 'bin1 go3'), tok('嘅', 'ge3'),
      ]),
      sentence('u2-l3-s3', '你想食乜嘢？', 'nei5 soeng2 sik6 mat1 je5?', 'What would you like to eat?', 3, [
        tok('你', 'nei5'), tok('想', 'soeng2'), tok('食', 'sik6'), tok('乜嘢', 'mat1 je5'),
      ]),
      sentence('u2-l3-s4', '好呀冇問題', 'hou2 aa3 mou5 man6 tai4', 'Sure, no problem!', 0, [
        tok('好', 'hou2'), tok('呀', 'aa3'), tok('冇問題', 'mou5 man6 tai4'),
      ]),
      sentence('u2-l3-s5', '佢嘅嘢喺呢度', 'keoi5 ge3 je5 hai2 ni1 dou6', 'Their stuff is right here.', 1, [
        tok('佢', 'keoi5'), tok('嘅', 'ge3'), tok('嘢', 'je5'), tok('喺', 'hai2'), tok('呢度', 'ni1 dou6'),
      ]),
      sentence('u2-l3-s6', '係呀唔該晒', 'hai6 aa3 m4 goi1 saai3', 'Yes, thanks a lot!', 1, [
        tok('係', 'hai6'), tok('呀', 'aa3'), tok('唔該晒', 'm4 goi1 saai3'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u3-l1',
    unitId: 'unit-3',
    tag: 'lesson-3-1',
    title: 'Numbers 1–5',
    subtitle: 'Count 1 to 5 and use bare numbers for times, prices, and rooms.',
    tips: Object.freeze([
      'General counting (1–5): 一 jat1 · 二 ji6 · 三 saam1 · 四 sei3 · 五 ng5.',
      '一 jat1 ends in a clipped -t (not "yi"), and 五 ng5 is a nasal hum (often m5 in casual HK speech).',
      'Use 二 ji6 for counting aloud, phone numbers, and room/table numbers — never before 個.',
    ]),
    vocab: Object.freeze([
      vocab('一', 'jat1', 'one (1)', 'word', ['noun'], 'Clipped high Tone 1 (-t): sounds like "yaht", not "yi".'),
      vocab('二', 'ji6', 'two (2 · counting)', 'word', ['noun'], 'Used for 1-2-3 counting, digits, teens (十二), and 2nd (第二) — never 二個.'),
      vocab('三', 'saam1', 'three (3)', 'word', ['noun'], 'High flat Tone 1 (55) with a closed -m ending.'),
      vocab('四', 'sei3', 'four (4)', 'word', ['noun'], 'Mid flat Tone 3 (33). Keep flat — Tone 2 sei2 means "die" (死)!'),
      vocab('五', 'ng5', 'five (5)', 'word', ['noun'], 'Syllabic nasal ng5 (low rising 23); casual HK speakers often say m5.'),
    ]),
    sentences: Object.freeze([
      sentence('u3-l1-s1', '而家一點喇', 'ji4 gaa1 jat1 dim2 laa3', 'It is one o’clock now.', 1, [
        tok('而家', 'ji4 gaa1'), tok('一', 'jat1'), tok('點', 'dim2'), tok('喇', 'laa3'),
      ]),
      sentence('u3-l1-s2', '呢個係二號', 'ni1 go3 hai6 ji6 hou6', 'This one is number two.', 2, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('二', 'ji6'), tok('號', 'hou6'),
      ]),
      sentence('u3-l1-s3', '我三點去飲茶', 'ngo5 saam1 dim2 heoi3 jam2 caa4', 'I am going for dim sum at three o’clock.', 1, [
        tok('我', 'ngo5'), tok('三', 'saam1'), tok('點', 'dim2'), tok('去飲茶', 'heoi3 jam2 caa4'),
      ]),
      sentence('u3-l1-s4', '佢四點嚟', 'keoi5 sei3 dim2 lai4', 'They are coming at four o’clock.', 1, [
        tok('佢', 'keoi5'), tok('四', 'sei3'), tok('點', 'dim2'), tok('嚟', 'lai4'),
      ]),
      sentence('u3-l1-s5', '呢個五蚊', 'ni1 go3 ng5 man1', 'This one is five dollars.', 1, [
        tok('呢個', 'ni1 go3'), tok('五', 'ng5'), tok('蚊', 'man1'),
      ]),
      sentence('u3-l1-s6', '我哋三點見', 'ngo5 dei6 saam1 dim2 gin3', 'See you at three o’clock.', 1, [
        tok('我哋', 'ngo5 dei6'), tok('三', 'saam1'), tok('點', 'dim2'), tok('見', 'gin3'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u3-l2',
    unitId: 'unit-3',
    tag: 'lesson-3-2',
    title: 'Numbers 6–10',
    subtitle: 'Complete 6 to 10 and build teens and tens like 12 and 20.',
    tips: Object.freeze([
      'Numbers 6–10: 六 luk6 · 七 cat1 · 八 baat3 · 九 gau2 · 十 sap6.',
      'Build 11–19 as 十 + digit (十一 sap6 jat1, 十二 sap6 ji6) — teens use 二 ji6, not 兩.',
      'Build 20–99 as digit + 十 (+ digit): 二十 ji6 sap6 (casual HK often says 廿 jaa6 for 20).',
    ]),
    vocab: Object.freeze([
      vocab('六', 'luk6', 'six (6)', 'word', ['noun'], 'Clipped low Tone 6 (-k): luk6 (22).'),
      vocab('七', 'cat1', 'seven (7)', 'word', ['noun'], 'Clipped high Tone 1 (-t): cat1 (55).'),
      vocab('八', 'baat3', 'eight (8)', 'word', ['noun'], 'Clipped mid Tone 3 (-t): baat3 (33). Lucky number in HK (sounds like 發 faat3, prosper).'),
      vocab('九', 'gau2', 'nine (9)', 'word', ['noun'], 'High rising Tone 2 (25): gau2.'),
      vocab('十', 'sap6', 'ten (10)', 'word', ['noun'], 'Clipped low Tone 6 (-p): sap6 (22). Combine for teens (十一, 十二) and tens (二十, 三十).'),
    ]),
    sentences: Object.freeze([
      sentence('u3-l2-s1', '我六點放工', 'ngo5 luk6 dim2 fong3 gung1', 'I finish work at six o’clock.', 1, [
        tok('我', 'ngo5'), tok('六', 'luk6'), tok('點', 'dim2'), tok('放工', 'fong3 gung1'),
      ]),
      sentence('u3-l2-s2', '佢七點食飯', 'keoi5 cat1 dim2 sik6 faan6', 'They eat dinner at seven o’clock.', 1, [
        tok('佢', 'keoi5'), tok('七', 'cat1'), tok('點', 'dim2'), tok('食飯', 'sik6 faan6'),
      ]),
      sentence('u3-l2-s3', '呢個係八號', 'ni1 go3 hai6 baat3 hou6', 'This one is number eight.', 2, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('八', 'baat3'), tok('號', 'hou6'),
      ]),
      sentence('u3-l2-s4', '我九點返工', 'ngo5 gau2 dim2 faan1 gung1', 'I go to work at nine o’clock.', 1, [
        tok('我', 'ngo5'), tok('九', 'gau2'), tok('點', 'dim2'), tok('返工', 'faan1 gung1'),
      ]),
      sentence('u3-l2-s5', '呢個十蚊', 'ni1 go3 sap6 man1', 'This one is ten dollars.', 1, [
        tok('呢個', 'ni1 go3'), tok('十', 'sap6'), tok('蚊', 'man1'),
      ]),
      sentence('u3-l2-s6', '而家十點喇', 'ji4 gaa1 sap6 dim2 laa3', 'It is ten o’clock now.', 1, [
        tok('而家', 'ji4 gaa1'), tok('十', 'sap6'), tok('點', 'dim2'), tok('喇', 'laa3'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u3-l3',
    unitId: 'unit-3',
    tag: 'lesson-3-3',
    title: 'Counting Things & Ordering',
    subtitle: 'Ask for 1, 2, 3+ items with 個, and tell 呢個 ("this one") apart from 一個 ("one").',
    tips: Object.freeze([
      '一個 jat1 go3 = "one" (clipped "yaht goh", never "yi go"). 呢個 ni1 go3 = "this one" — HK locals often say li1 go3 ("lee goh") or ji1 go3 ("yee goh").',
      'Two items is ALWAYS 兩個 loeng5 go3 — never 二個! Same rule with other classifiers (e.g. 兩杯 loeng5 bui1 = 2 cups).',
      'From 3 upwards, keep increasing the number + classifier: 三個, 四個, 五個… (at 12, go back to 二: 十二個 sap6 ji6 go3).',
    ]),
    vocab: Object.freeze([
      vocab('一個', 'jat1 go3', 'one (item)', 'phrase', ['classifier'], 'Clipped jat1 + go3 ("yaht goh") — not "yi go". "This one" is 呢個 (ni1/li1/ji1 go3).'),
      vocab('兩個', 'loeng5 go3', 'two (items)', 'phrase', ['classifier'], 'Always use 兩 loeng5 before a classifier like 個 — never 二個.'),
      vocab('三個', 'saam1 go3', 'three (items)', 'phrase', ['classifier'], 'From 3 upwards, keep counting with normal numbers + 個 (三個, 四個, 五個…).'),
      vocab('四個', 'sei3 go3', 'four (items)', 'phrase', ['classifier'], 'Regular number 四 sei3 + general classifier 個 go3. Keeps going: 五個, 六個…'),
      vocab('幾多個', 'gei2 do1 go3', 'how many (items)?', 'phrase', ['pronoun', 'classifier'], 'Ask quantity when ordering or counting: 你要幾多個？'),
    ]),
    sentences: Object.freeze([
      sentence('u3-l3-s1', '唔該要一個', 'm4 goi1 jiu3 jat1 go3', 'One, please.', 2, [
        tok('唔該', 'm4 goi1'), tok('要', 'jiu3'), tok('一個', 'jat1 go3'),
      ]),
      sentence('u3-l3-s2', '呢個要兩個', 'ni1 go3 jiu3 loeng5 go3', 'Two of this one, please.', 2, [
        tok('呢個', 'ni1 go3'), tok('要', 'jiu3'), tok('兩個', 'loeng5 go3'),
      ]),
      sentence('u3-l3-s3', '我買咗三個', 'ngo5 maai5 zo2 saam1 go3', 'I bought three.', 2, [
        tok('我', 'ngo5'), tok('買咗', 'maai5 zo2'), tok('三個', 'saam1 go3'),
      ]),
      sentence('u3-l3-s4', '佢哋有四個', 'keoi5 dei6 jau5 sei3 go3', 'They have four.', 2, [
        tok('佢哋', 'keoi5 dei6'), tok('有', 'jau5'), tok('四個', 'sei3 go3'),
      ]),
      sentence('u3-l3-s5', '你要幾多個？', 'nei5 jiu3 gei2 do1 go3?', 'How many do you want?', 2, [
        tok('你', 'nei5'), tok('要', 'jiu3'), tok('幾多個', 'gei2 do1 go3'),
      ]),
      sentence('u3-l3-s6', '唔該畀我兩個', 'm4 goi1 bei2 ngo5 loeng5 go3', 'Please give me two.', 3, [
        tok('唔該', 'm4 goi1'), tok('畀', 'bei2'), tok('我', 'ngo5'), tok('兩個', 'loeng5 go3'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u3-l4',
    unitId: 'unit-3',
    tag: 'lesson-3-4',
    title: '1st, 2nd, 3rd (Ordinals)',
    subtitle: 'Put 第 before any counting number for 1st, 2nd, 3rd, and first time.',
    tips: Object.freeze([
      'Add 第 dai6 (Tone 6, low flat 22) in front of any counting number: 第一 (1st), 第二 (2nd), 第三 (3rd), 第四 (4th)…',
      '2nd is ALWAYS 第二 dai6 ji6 (using 二) — never 第兩!',
      'Add a classifier after the ordinal: 第一個 (1st one), 第一次 (1st time). Colloquially, 第二個 can also mean "another / a different one".',
    ]),
    vocab: Object.freeze([
      vocab('第一', 'dai6 jat1', 'first (1st)', 'word', ['adjective'], '第 dai6 + 一 jat1. Pair with a classifier: 第一個 (1st one), 第一次 (1st time).'),
      vocab('第二', 'dai6 ji6', 'second (2nd)', 'word', ['adjective'], 'Always 第二 dai6 ji6 — never 第兩! Colloquially 第二個 also means "another one".'),
      vocab('第三', 'dai6 saam1', 'third (3rd)', 'word', ['adjective'], '第 dai6 + 三 saam1. Keep going with any number: 第四, 第五, 第十…'),
      vocab('第四', 'dai6 sei3', 'fourth (4th)', 'word', ['adjective'], '第 dai6 + 四 sei3. Same pattern for every ordinal above 3.'),
      vocab('第幾', 'dai6 gei2', 'which (in order)?', 'word', ['pronoun'], 'Ask rank or position: 你係第幾個？ (Which number in line are you?)'),
    ]),
    sentences: Object.freeze([
      sentence('u3-l4-s1', '呢個係第一個', 'ni1 go3 hai6 dai6 jat1 go3', 'This is the first one.', 2, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('第一', 'dai6 jat1'), tok('個', 'go3'),
      ]),
      sentence('u3-l4-s2', '我要第二個', 'ngo5 jiu3 dai6 ji6 go3', 'I want the second one (or another one).', 2, [
        tok('我', 'ngo5'), tok('要', 'jiu3'), tok('第二', 'dai6 ji6'), tok('個', 'go3'),
      ]),
      sentence('u3-l4-s3', '佢係第三個', 'keoi5 hai6 dai6 saam1 go3', 'They are the third one.', 2, [
        tok('佢', 'keoi5'), tok('係', 'hai6'), tok('第三', 'dai6 saam1'), tok('個', 'go3'),
      ]),
      sentence('u3-l4-s4', '嗰個係第四個', 'go2 go3 hai6 dai6 sei3 go3', 'That is the fourth one.', 2, [
        tok('嗰個', 'go2 go3'), tok('係', 'hai6'), tok('第四', 'dai6 sei3'), tok('個', 'go3'),
      ]),
      sentence('u3-l4-s5', '你係第幾個？', 'nei5 hai6 dai6 gei2 go3?', 'Which number in line are you?', 2, [
        tok('你', 'nei5'), tok('係', 'hai6'), tok('第幾', 'dai6 gei2'), tok('個', 'go3'),
      ]),
      sentence('u3-l4-s6', '我第一次嚟香港', 'ngo5 dai6 jat1 ci3 lai4 hoeng1 gong2', 'It is my first time coming to Hong Kong.', 1, [
        tok('我', 'ngo5'), tok('第一', 'dai6 jat1'), tok('次', 'ci3'), tok('嚟香港', 'lai4 hoeng1 gong2'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u4-l1',
    unitId: 'unit-4',
    tag: 'lesson-4-1',
    title: 'Core Colours',
    subtitle: 'Name five everyday colours and describe things with 嘅.',
    tips: Object.freeze([
      'Colour words end in 色 sik1 (Tone 1, clipped -k): 紅色 hung4 sik1, 藍色 laam4 sik1, 黃色 wong4 sik1, 綠色 luk6 sik1, 白色 baak6 sik1.',
      'To say "the red one" or "a blue cup", link with 嘅 ge3: 紅色嘅 (the red one), 藍色嘅杯 (blue cup).',
      'Sound check: 藍色 laam4 sik1 keeps l-, while 綠色 luk6 sik1 shares the exact syllable luk6 with 六 (six)!',
    ]),
    vocab: Object.freeze([
      vocab('紅色', 'hung4 sik1', 'red', 'word', ['noun', 'adjective'], 'Lucky colour in HK! Add 嘅 to describe things: 紅色嘅 (red one).'),
      vocab('藍色', 'laam4 sik1', 'blue', 'word', ['noun', 'adjective'], 'Low falling laam4 (21) + clipped sik1 (55).'),
      vocab('黃色', 'wong4 sik1', 'yellow', 'word', ['noun', 'adjective'], 'Low falling wong4 (21) + clipped sik1 (55).'),
      vocab('綠色', 'luk6 sik1', 'green', 'word', ['noun', 'adjective'], 'Same syllable luk6 (22) as 六 (six) + sik1 (55).'),
      vocab('白色', 'baak6 sik1', 'white', 'word', ['noun', 'adjective'], 'Low clipped baak6 (22) + sik1 (55). Short nouns can drop 色 (e.g. 白衫 white shirt).'),
    ]),
    sentences: Object.freeze([
      sentence('u4-l1-s1', '呢個係紅色', 'ni1 go3 hai6 hung4 sik1', 'This one is red.', 2, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('紅色', 'hung4 sik1'),
      ]),
      sentence('u4-l1-s2', '我鍾意藍色', 'ngo5 zung1 ji3 laam4 sik1', 'I like blue.', 2, [
        tok('我', 'ngo5'), tok('鍾意', 'zung1 ji3'), tok('藍色', 'laam4 sik1'),
      ]),
      sentence('u4-l1-s3', '我要黃色嘅', 'ngo5 jiu3 wong4 sik1 ge3', 'I want the yellow one.', 2, [
        tok('我', 'ngo5'), tok('要', 'jiu3'), tok('黃色', 'wong4 sik1'), tok('嘅', 'ge3'),
      ]),
      sentence('u4-l1-s4', '嗰個係綠色', 'go2 go3 hai6 luk6 sik1', 'That one is green.', 2, [
        tok('嗰個', 'go2 go3'), tok('係', 'hai6'), tok('綠色', 'luk6 sik1'),
      ]),
      sentence('u4-l1-s5', '佢買咗白色嘅', 'keoi5 maai5 zo2 baak6 sik1 ge3', 'They bought the white one.', 2, [
        tok('佢', 'keoi5'), tok('買咗', 'maai5 zo2'), tok('白色', 'baak6 sik1'), tok('嘅', 'ge3'),
      ]),
      sentence('u4-l1-s6', '紅色嘅好靚', 'hung4 sik1 ge3 hou2 leng3', 'The red one is very pretty.', 0, [
        tok('紅色', 'hung4 sik1'), tok('嘅', 'ge3'), tok('好', 'hou2'), tok('靚', 'leng3'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u4-l2',
    unitId: 'unit-4',
    tag: 'lesson-4-2',
    title: 'More Colours & Shades',
    subtitle: 'Expand your palette with black, orange, purple, pink, and grey.',
    tips: Object.freeze([
      'More everyday colours: 黑色 haak1 sik1, 橙色 caang2 sik1, 紫色 zi2 sik1, 粉紅色 fan2 hung4 sik1, 灰色 fui1 sik1.',
      'Add 淺 cin2 (light) or 深 sam1 (dark) in front for shades: 淺藍色 (light blue), 深綠色 (dark green).',
      'HK tone tip: 橙色 uses high rising Tone 2 caang2 (same as the fruit 橙), and 粉紅色 literally means "powder-red".',
    ]),
    vocab: Object.freeze([
      vocab('黑色', 'haak1 sik1', 'black', 'word', ['noun', 'adjective'], 'High clipped haak1 (55) + sik1 (55). Also used in 黑咖啡 (black coffee).'),
      vocab('橙色', 'caang2 sik1', 'orange', 'word', ['noun', 'adjective'], 'High rising caang2 (25, same as the fruit 橙) + sik1 (55).'),
      vocab('紫色', 'zi2 sik1', 'purple', 'word', ['noun', 'adjective'], 'High rising zi2 (25) + sik1 (55).'),
      vocab('粉紅色', 'fan2 hung4 sik1', 'pink', 'word', ['noun', 'adjective'], 'Literally "powder-red": fan2 (25) + hung4 (21) + sik1 (55).'),
      vocab('灰色', 'fui1 sik1', 'grey', 'word', ['noun', 'adjective'], 'High flat fui1 (55) + sik1 (55).'),
    ]),
    sentences: Object.freeze([
      sentence('u4-l2-s1', '我要黑色嘅', 'ngo5 jiu3 haak1 sik1 ge3', 'I want the black one.', 2, [
        tok('我', 'ngo5'), tok('要', 'jiu3'), tok('黑色', 'haak1 sik1'), tok('嘅', 'ge3'),
      ]),
      sentence('u4-l2-s2', '呢個係橙色', 'ni1 go3 hai6 caang2 sik1', 'This one is orange.', 2, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('橙色', 'caang2 sik1'),
      ]),
      sentence('u4-l2-s3', '佢鍾意紫色', 'keoi5 zung1 ji3 zi2 sik1', 'They like purple.', 2, [
        tok('佢', 'keoi5'), tok('鍾意', 'zung1 ji3'), tok('紫色', 'zi2 sik1'),
      ]),
      sentence('u4-l2-s4', '粉紅色好靚呀', 'fan2 hung4 sik1 hou2 leng3 aa3', 'Pink is so pretty!', 0, [
        tok('粉紅色', 'fan2 hung4 sik1'), tok('好', 'hou2'), tok('靚', 'leng3'), tok('呀', 'aa3'),
      ]),
      sentence('u4-l2-s5', '嗰個係灰色', 'go2 go3 hai6 fui1 sik1', 'That one is grey.', 2, [
        tok('嗰個', 'go2 go3'), tok('係', 'hai6'), tok('灰色', 'fui1 sik1'),
      ]),
      sentence('u4-l2-s6', '你有冇黑色嘅？', 'nei5 jau5 mou5 haak1 sik1 ge3?', 'Do you have a black one?', 2, [
        tok('你', 'nei5'), tok('有冇', 'jau5 mou5'), tok('黑色', 'haak1 sik1'), tok('嘅', 'ge3'),
      ]),
    ]),
  }),

  Object.freeze({
    id: 'u4-l3',
    unitId: 'unit-4',
    tag: 'lesson-4-3',
    title: 'Everyday Shapes',
    subtitle: 'Talk about circles, squares, rectangles, triangles, and star shapes.',
    tips: Object.freeze([
      'Shape nouns end in 形 jing4 (form / shape, low falling 21): 圓形 (circle), 正方形 (square), 長方形 (rectangle), 三角形 (triangle), 星形 (star).',
      'Notice the clear literal logic: 正方形 ("even square"), 長方形 ("long square"), 三角形 ("three-corner shape").',
      'More handy shapes: 心形 sam1 jing4 (heart), 橢圓形 to5 jyun4 jing4 (oval). Link with 嘅: 圓形嘅枱 (round table).',
    ]),
    vocab: Object.freeze([
      vocab('圓形', 'jyun4 jing4', 'circle; round shape', 'word', ['noun'], '圓 jyun4 (round) + 形 jing4 (shape). Use 圓形嘅 for "round".'),
      vocab('正方形', 'zing3 fong1 jing4', 'square', 'word', ['noun'], 'Literally "regular four-sided shape": zing3 (33) + fong1 (55) + jing4 (21).'),
      vocab('長方形', 'coeng4 fong1 jing4', 'rectangle', 'word', ['noun'], 'Literally "long square": coeng4 (21) + fong1 (55) + jing4 (21).'),
      vocab('三角形', 'saam1 gok3 jing4', 'triangle', 'word', ['noun'], 'Literally "three-corner shape": 三 saam1 + 角 gok3 + 形 jing4.'),
      vocab('星形', 'sing1 jing4', 'star shape', 'word', ['noun'], '星 sing1 (star, 55) + 形 jing4 (21). Heart shape uses the same pattern: 心形 sam1 jing4.'),
    ]),
    sentences: Object.freeze([
      sentence('u4-l3-s1', '呢個係圓形', 'ni1 go3 hai6 jyun4 jing4', 'This one is a circle.', 2, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('圓形', 'jyun4 jing4'),
      ]),
      sentence('u4-l3-s2', '嗰個係正方形', 'go2 go3 hai6 zing3 fong1 jing4', 'That one is a square.', 2, [
        tok('嗰個', 'go2 go3'), tok('係', 'hai6'), tok('正方形', 'zing3 fong1 jing4'),
      ]),
      sentence('u4-l3-s3', '我要長方形嘅', 'ngo5 jiu3 coeng4 fong1 jing4 ge3', 'I want the rectangular one.', 2, [
        tok('我', 'ngo5'), tok('要', 'jiu3'), tok('長方形', 'coeng4 fong1 jing4'), tok('嘅', 'ge3'),
      ]),
      sentence('u4-l3-s4', '呢個係三角形', 'ni1 go3 hai6 saam1 gok3 jing4', 'This one is a triangle.', 2, [
        tok('呢個', 'ni1 go3'), tok('係', 'hai6'), tok('三角形', 'saam1 gok3 jing4'),
      ]),
      sentence('u4-l3-s5', '佢買咗星形嘅', 'keoi5 maai5 zo2 sing1 jing4 ge3', 'They bought the star-shaped one.', 2, [
        tok('佢', 'keoi5'), tok('買咗', 'maai5 zo2'), tok('星形', 'sing1 jing4'), tok('嘅', 'ge3'),
      ]),
      sentence('u4-l3-s6', '我想要圓形嘅', 'ngo5 soeng2 jiu3 jyun4 jing4 ge3', 'I would like the round one.', 2, [
        tok('我', 'ngo5'), tok('想要', 'soeng2 jiu3'), tok('圓形', 'jyun4 jing4'), tok('嘅', 'ge3'),
      ]),
    ]),
  }),
]);

export function getLessonById(id) {
  return LESSONS.find((l) => l.id === id) || null;
}

export function listAllLessonSentences() {
  const out = [];
  for (const lesson of LESSONS) {
    out.push(...lesson.sentences);
  }
  return out;
}
