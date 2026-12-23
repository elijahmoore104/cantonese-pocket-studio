// Handcrafted spoken HK Cantonese lesson curriculum (strict LSHK Jyutping, zero Mandarin).

function tok(hanzi, jyutping) {
  return Object.freeze({ hanzi, jyutping });
}

function vocab(hanzi, jyutping, meaning, unit = 'word', pos = []) {
  return Object.freeze({ hanzi, jyutping, meaning, unit, pos: Object.freeze(pos) });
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
