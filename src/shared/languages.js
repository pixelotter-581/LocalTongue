// The languages the program offers, and what each part of it can do with them.
// en / zh: names for the translation prompt. own: the language's name in itself.
// ocr: which recogniser reads it. voice: whether the speech model knows it.
export const LANGUAGES = {
  en: { en: 'English', zh: '英语', own: 'English', ocr: 'main', voice: true },
  ja: { en: 'Japanese', zh: '日语', own: '日本語', ocr: 'main', voice: true },
  zh: { en: 'Simplified Chinese', zh: '简体中文', own: '简体中文', ocr: 'main', voice: true },
  'zh-TW': { en: 'Traditional Chinese', zh: '繁体中文', own: '繁體中文', ocr: 'main', voice: true },
  ko: { en: 'Korean', zh: '韩语', own: '한국어', ocr: 'korean', voice: true },
  ru: { en: 'Russian', zh: '俄语', own: 'Русский', ocr: 'cyrillic', voice: false },
  es: { en: 'Spanish', zh: '西班牙语', own: 'Español', ocr: 'main', voice: true },
  pt: { en: 'Portuguese', zh: '葡萄牙语', own: 'Português', ocr: 'main', voice: true },
  de: { en: 'German', zh: '德语', own: 'Deutsch', ocr: 'main', voice: true },
  fr: { en: 'French', zh: '法语', own: 'Français', ocr: 'main', voice: true },
  it: { en: 'Italian', zh: '意大利语', own: 'Italiano', ocr: 'main', voice: true },
  pl: { en: 'Polish', zh: '波兰语', own: 'Polski', ocr: 'main', voice: true },
  tr: { en: 'Turkish', zh: '土耳其语', own: 'Türkçe', ocr: 'main', voice: false },
  nl: { en: 'Dutch', zh: '荷兰语', own: 'Nederlands', ocr: 'main', voice: true },
  cs: { en: 'Czech', zh: '捷克语', own: 'Čeština', ocr: 'main', voice: false },
  hu: { en: 'Hungarian', zh: '匈牙利语', own: 'Magyar', ocr: 'main', voice: false },
  uk: { en: 'Ukrainian', zh: '乌克兰语', own: 'Українська', ocr: 'cyrillic', voice: false },
  vi: { en: 'Vietnamese', zh: '越南语', own: 'Tiếng Việt', ocr: 'main', voice: true },
  id: { en: 'Indonesian', zh: '印尼语', own: 'Bahasa Indonesia', ocr: 'main', voice: false },
  ar: { en: 'Arabic', zh: '阿拉伯语', own: 'العربية', ocr: null, voice: true, rtl: true },
  th: { en: 'Thai', zh: '泰语', own: 'ไทย', ocr: null, voice: false },
};

/** Best guess for the player's language from a system locale such as "zh-Hant-HK" or "pt-BR". */
export function fromLocale(locale = 'en') {
  const l = String(locale).toLowerCase();
  if (l.startsWith('zh')) return /hant|tw|hk|mo/.test(l) ? 'zh-TW' : 'zh';
  const base = l.split(/[-_]/)[0];
  return LANGUAGES[base] ? base : 'en';
}

/** Which writing system a piece of text uses; enough to choose a recogniser and spot wrong output. */
export function script(text) {
  const n = { hangul: 0, kana: 0, han: 0, cyrillic: 0, arabic: 0, thai: 0, latin: 0 };
  for (const ch of text) {
    if (/\p{Script=Hangul}/u.test(ch)) n.hangul++;
    else if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)) n.kana++;
    else if (/\p{Script=Han}/u.test(ch)) n.han++;
    else if (/\p{Script=Cyrillic}/u.test(ch)) n.cyrillic++;
    else if (/\p{Script=Arabic}/u.test(ch)) n.arabic++;
    else if (/\p{Script=Thai}/u.test(ch)) n.thai++;
    else if (/\p{Script=Latin}/u.test(ch)) n.latin++;
  }
  const total = Object.values(n).reduce((a, b) => a + b, 0);
  if (!total) return 'none';
  if (n.kana > 0 && n.kana + n.han > 0.3 * total) return 'japanese';
  const [name, count] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return count ? name : 'none';
}

const SCRIPT_OF = { ja: ['japanese', 'han'], zh: ['han'], 'zh-TW': ['han'], ko: ['hangul'], ru: ['cyrillic'], uk: ['cyrillic'], ar: ['arabic'], th: ['thai'] };
/** Is this text already written in the player's language, as far as the alphabet tells? */
export function alreadyIn(text, lang, source = '') {
  const s = script(text);
  if (s === 'none') return true;
  if (s === 'han' && source === 'ja' && lang !== 'ja') return false; // Japanese words are often written without any kana
  if (lang === 'zh' || lang === 'zh-TW') return s === 'han';
  if (lang === 'ja') return s === 'japanese';
  const want = SCRIPT_OF[lang];
  return want ? want.includes(s) : false; // Latin alphabets cannot be told apart this way.
}

/** The language of a game, as far as its letters tell: 'ja', 'ko', 'ru', 'zh' or ''. */
const TELLS = { japanese: 'ja', hangul: 'ko', cyrillic: 'ru', han: 'zh' };
/** Characters that Chinese sentences are full of and Japanese ones do without. A single の beside them is only for its looks. */
const CHINESE = /[们們这這吗嗎么麼说她很您你]/u, KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
export function guessSource(texts, before = '') {
  const seen = {};
  let chinese = 0;
  for (const t of texts) {
    const sure = CHINESE.test(t) && (t.match(KANA)?.length ?? 0) < 2, l = sure ? 'zh' : TELLS[script(t)];
    if (sure) chinese++;
    if (l) seen[l] = (seen[l] ?? 0) + 1;
  }
  // Where there are kana, the words in Chinese characters alone are Japanese, too.
  if (seen.zh && chinese <= (seen.ja ?? 0) && (before === 'ja' || seen.ja >= seen.zh / 4)) { seen.ja = (seen.ja ?? 0) + seen.zh; delete seen.zh; }
  return Object.entries(seen).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}
