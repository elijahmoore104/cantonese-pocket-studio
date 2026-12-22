// Strict zh-HK Cantonese TTS voice detection and playback lock (never falls back to Mandarin).

const MANDARIN_LANG_RE = /^(?:zh[-_](?:cn|sg|tw)\b|cmn\b)/i;
const MANDARIN_NAME_RE = /mandarin|putonghua|國語|普通話/i;
const HK_LANG_RE = /^zh[-_]HK$/i;
const YUE_LANG_RE = /^yue/i;
const HK_NAME_RE = /cantonese|hong kong|粵語|廣東/i;

export function selectHkVoice(voices = []) {
  const candidates = (Array.isArray(voices) ? voices : []).filter((v) => {
    if (!v) return false;
    const lang = String(v.lang || '');
    const name = String(v.name || '');
    // Reject Mandarin voices even if a vendor label mentions Chinese broadly.
    return !MANDARIN_LANG_RE.test(lang) && !MANDARIN_NAME_RE.test(name);
  });

  return (
    candidates.find((v) => HK_LANG_RE.test(String(v.lang || ''))) ||
    candidates.find((v) => YUE_LANG_RE.test(String(v.lang || ''))) ||
    candidates.find((v) => HK_NAME_RE.test(String(v.name || ''))) ||
    null
  );
}

export function cleanSpeechText(text) {
  return String(text ?? '')
    .replace(/\s*\(.*?\)\s*/g, '')
    .replace(/[…/]/g, '，')
    .trim();
}

export function createHkAudioController({ onStatusChange } = {}) {
  let hkVoice = null;

  function notify() {
    if (typeof onStatusChange === 'function') onStatusChange(hkVoice);
  }

  function detect() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      hkVoice = null;
      notify();
      return null;
    }
    hkVoice = selectHkVoice(window.speechSynthesis.getVoices() || []);
    notify();
    return hkVoice;
  }

  function init() {
    detect();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = detect;
    }
    return hkVoice;
  }

  function speak(text, rate = 0.88) {
    if (!hkVoice || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    const clean = cleanSpeechText(text);
    if (!clean) return false;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.voice = hkVoice;
      utterance.lang = hkVoice.lang;
      utterance.rate = Number.isFinite(Number(rate)) ? Number(rate) : 0.88;
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  return {
    init,
    detect,
    speak,
    isReady: () => Boolean(hkVoice),
    getVoice: () => hkVoice,
  };
}
