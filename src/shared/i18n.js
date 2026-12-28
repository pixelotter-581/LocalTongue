// Texts of the program's own interface, one file per language in the folder texts.
import de from './texts/de.js';
import en from './texts/en.js';
import es from './texts/es.js';
import fr from './texts/fr.js';
import it from './texts/it.js';
import ja from './texts/ja.js';
import ko from './texts/ko.js';
import pl from './texts/pl.js';
import pt from './texts/pt.js';
import ru from './texts/ru.js';
import zhTW from './texts/zh-TW.js';
import zh from './texts/zh.js';

export const TEXTS = { en, zh, 'zh-TW': zhTW, ja, ko, de, fr, es, pt, ru, it, pl };
export const UI_LANGUAGES = { en: 'English', zh: '简体中文', 'zh-TW': '繁體中文', ja: '日本語', ko: '한국어', de: 'Deutsch', fr: 'Français', es: 'Español', pt: 'Português', ru: 'Русский', it: 'Italiano', pl: 'Polski' };

/** Text for a key; missing translations fall back to English. */
export function translate(language, key, values = {}) {
  const text = TEXTS[language]?.[key] ?? en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
}
