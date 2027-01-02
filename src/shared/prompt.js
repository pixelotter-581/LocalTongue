// How a game line is put to the translation model (Tencent Hy-MT3).
//
// Dialogue is sent as a running script: every earlier line and its translation stay in the
// conversation, new lines are only ever added at the end. The model then knows who "she" is, and
// the engine never has to read an earlier line twice.
import { LANGUAGES } from './languages.js';

const zhPrompt = (target) => target === 'zh' || target === 'zh-TW';
/** Between a name and what is said. */
export const colon = (target) => (zhPrompt(target) || target === 'ja' ? '：' : ': ');

/** Languages in which "You were right." depends on whether it is said to a man or to a woman, each with its word for "I". */
export const GENDERED = new Map(Object.entries({ ru: 'Я', uk: 'Я', pl: 'Ja', cs: 'Já', es: 'Yo', pt: 'Eu', it: 'Io', fr: 'Moi', ar: 'أنا' }));

/** The main character often speaks without a name. This is how the model best understands who is meant, tried in Russian and Polish. */
export const NARRATOR = 'the narrator';

/** Is somebody called by name in this line? "Ash, two of the usual." "Good night, Ash!" */
export function calls(text, name) {
  const words = name.split(/\s+/), forms = [name, ...(words.length > 1 ? [words[0], words.at(-1)] : [])].filter((w) => w.length > 2 || !/\p{Script=Latin}/u.test(w));
  return forms.some((w) => {
    const n = `${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:さん|くん|君|ちゃん|様|さま|殿|씨|님|아|야)?`;
    return new RegExp(`(?:^|[.!?…。！？]\\s*)${n}\\s*[,，、!！?？…]|[,，、]\\s*(?:my \\p{L}+ |dear |old )?${n}\\s*(?:[.!?…。！？]|$)`, 'u').test(text);
  });
}

/** How certain words are to be translated, in front of the text that contains them. Here as below the wording is the model's official one. */
function reference(target, terms) {
  if (!terms.length) return '';
  return zhPrompt(target) ? `参考下面的翻译：\n${terms.map(([a, b]) => `${a} 翻译成 ${b}`).join('\n')}\n\n` : `Reference the following translations:\n${terms.map(([a, b]) => `${a} translates to ${b}`).join('\n')}\n\n`;
}

/** One text on its own: menus, item names, signs. */
export function singlePrompt(text, target, terms = []) {
  const t = LANGUAGES[target];
  return reference(target, terms) + (zhPrompt(target) ? `将以下文本翻译为${t.zh}，注意只需要输出翻译后的结果，不要额外解释：\n\n${text}`
    : `Translate the following text into ${t.en}. Note that you should only output the translated result without any additional explanation:\n\n${text}`);
}

function opening(target, { game, people, terms }) {
  const t = LANGUAGES[target];
  if (zhPrompt(target)) {
    const bg = [
      game && `游戏：${game}`,
      people.length && `人物：\n${people.map((p) => `${p.name}${p.to && p.to !== p.name ? `（${p.to}）` : ''}${p.gender ? `：${p.gender === 'f' ? '女' : '男'}` : ''}`).join('\n')}`,
      terms.length && `译名：\n${terms.map(([a, b]) => `${a} 翻译成 ${b}`).join('\n')}`,
    ].filter(Boolean).join('\n');
    return `${bg ? `【背景信息】\n${bg}\n\n` : ''}下面是一款游戏里连续的对白，一句一条。请结合前文，将每条翻译为${t.zh}，注意只需要输出翻译后的结果，不要额外解释。\n\n`;
  }
  const bg = [
    game && `Game: ${game}`,
    people.length && `Characters:\n${people.map((p) => `${p.name}${p.to && p.to !== p.name ? ` (${p.to})` : ''}${p.gender ? `: ${p.gender === 'f' ? 'female' : 'male'}` : ''}`).join('\n')}`,
    terms.length && `Terms:\n${terms.map(([a, b]) => `${a} translates to ${b}`).join('\n')}`,
  ].filter(Boolean).join('\n');
  return `${bg ? `[Background Information]\n${bg}\n\n` : ''}The following are consecutive lines of dialogue from a game, one at a time. Taking the earlier lines into consideration, translate each one into ${t.en}. Note that you should only output the translated result without any additional explanation.\n\n`;
}

/**
 * Messages for the next line of a conversation.
 * @param {object} o
 * @param {string} o.text        the line to translate
 * @param {string} [o.speaker]   name shown in the game
 * @param {string} [o.to]        who is spoken to, for languages where that makes a difference
 * @param {Array} [o.given]      [name, translation] of those who are mentioned in it and whom the model cannot know from what comes before
 * @param {Array<{speaker,to?,text,given?,translation}>} o.history  earlier lines, oldest first
 * @param {Map<string,{to?:string,gender?:'m'|'f'}>} o.names  what is known about each speaker
 * @param {Array<{name,to?,gender?}>} o.people  who is listed at the top; every change there makes the engine read everything again
 */
export function dialogueMessages({ text, speaker = '', to = '', given = [], target, history = [], names = new Map(), people = [], terms = [], game = '' }) {
  const c = colon(target);
  const messages = [];
  const say = (who, other, line, terms = []) => reference(target, terms) + (who ? `${who}${other ? ` (to ${other})` : ''}: ${line}` : line);
  for (const h of history) {
    messages.push({ role: 'user', content: say(h.speaker, h.to, h.text, h.given) });
    messages.push({ role: 'assistant', content: h.speaker ? `${names.get(h.speaker)?.to ?? h.speaker}${c}${h.translation}` : h.translation });
  }
  messages.push({ role: 'user', content: say(speaker, to, text, given) });
  messages[0].content = opening(target, { game, people, terms }) + messages[0].content;
  const known = speaker && names.get(speaker)?.to;
  // Starting the answer with the name saves time and keeps names the same throughout the game.
  if (known) messages.push({ role: 'assistant', content: (known + c).trimEnd() });
  return { messages, prefix: known ? (known + c).trimEnd() : '' };
}

/** Separate the model's answer into the speaker's translated name and the line itself. If the listener was named, "(to Tom)" may come back with the name. */
export function readAnswer(answer, { speaker = '', to = '', prefix = '' } = {}) {
  let text = answer;
  if (prefix) {
    if (text.startsWith(prefix)) text = text.slice(prefix.length);
    return { name: '', text: text.trim() };
  }
  if (speaker) {
    const beside = to ? to.length + 12 : 0, m = text.match(new RegExp(`^\\s*([^:：\\n]{1,${40 + beside}}?)\\s*[:：]\\s*([\\s\\S]*)$`));
    if (m) return { name: to ? m[1].replace(/\s*[(（][^()（）]*[)）]$/, '') : m[1], text: m[2].trim() };
    // While the answer is still arriving, do not show a bare name as if it were the line.
    if (text.trim().length < 24 + beside && !/[.!?。！？…]/.test(text)) return { name: '', text: '', pending: true };
  }
  return { name: '', text: text.trim() };
}

const FULL = { ',': '，', '!': '！', '?': '？', ';': '；', ':': '：', '(': '（', ')': '）' };
/** Small repairs that models of this size need now and then. rows: the text had several rows on purpose, and so may the translation. */
export function tidy(text, target, rows = false) {
  let t = text.replace(/^["“「『]([^"“”「」『』]*)["”」』]$/u, '$1').replace(/\s*\n+\s*/g, rows ? '\n' : ' ').trim();
  if (zhPrompt(target)) {
    // Half-width punctuation between Chinese characters looks wrong; numbers and Latin words keep theirs.
    t = t.replace(/(?<=[\p{Script=Han}」』”]) ?([,!?;:()]) ?/gu, (_, p) => FULL[p]).replace(/(?<=\p{Script=Han})\.(?=\s|$)/gu, '。').replace(/\.{3,}|。{3,}/g, '……');
  }
  return t;
}

/** Signs that an answer is unusable: runaway repetition, or many times longer than the source. */
export function broken(text, source) {
  if (!text) return true;
  if (/(.{2,12}?)\1{5,}/su.test(text)) return true;
  return text.length > 60 + 6 * source.length;
}

const PAIRS = { '(': ')', '（': '）', '"': '"', '“': '”', '„': '“', '«': '»', '「': '」', '『': '』', '[': ']', '【': '】', '<': '>', '*': '*', '♪': '♪', '~': '~', '～': '～' };
const CLOSING = Object.fromEntries(Object.entries(PAIRS).map(([a, b]) => [b, a]));

/**
 * Take the signs off that enclose a whole line, such as the parentheses around a thought. The model is easily led
 * astray by them: when two lines in a row begin with one, it tends to translate the first a second time.
 */
export function unwrap(line) {
  let text = line.trim(), open = '', close = '';
  for (let layer = 0; layer < 3 && text.length > 2; layer++) {
    const a = text[0], b = text.at(-1), inner = text.slice(1, -1);
    if (PAIRS[a] === b && !inner.includes(a) && !inner.includes(b)) { open += a; close = b + close; text = inner.trim(); }
    else if (PAIRS[a] && PAIRS[a] !== a && !text.includes(PAIRS[a])) { open += a; text = text.slice(1).trim(); } // goes on in the next box
    else if (CLOSING[b] && CLOSING[b] !== b && !text.includes(CLOSING[b])) { close = b + close; text = text.slice(0, -1).trim(); }
    else break;
  }
  return { text, open, close };
}

const QUOTES = { zh: '“”', 'zh-TW': '「」', ja: '「」', ru: '«»', uk: '«»', fr: '«»', de: '„“', cs: '„“', pl: '„”', hu: '„”' };
/** The enclosing signs as the target language writes them. */
export function signs({ open, close }, target) {
  const wide = /^(zh|ja)/.test(target), [left, right] = QUOTES[target] ?? '“”';
  const as = (s, quote) => s.replace(/["“”„«»「」『』]/g, quote).replace(/[(（]/g, wide ? '（' : '(').replace(/[)）]/g, wide ? '）' : ')');
  return [as(open, left), as(close, right)];
}
