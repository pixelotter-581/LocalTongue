// Which language is being spoken? The speech model finds out by itself, but out of a word or two it likes to make a word in
// some other language: "Danke." became なんか。 in a German scene. Its makers advise to name the language for anything
// shorter than four seconds. So the program remembers what has been spoken so far.

// Small words that tell the languages with Latin letters apart. A word that several of them have counts less.
const SMALL = {
  en: "the you and it with your this that of have for are from but be can i some if like its what at now they out them more into about here our there could when will get well how any up know just would is was my we do not don't i'm it's you're he she his her me to yes okay then where who why",
  es: 'el y pero los más las qué puede ahora aquí muy cuando sus esto puedes sin tus tiene mucho así tienes hasta cómo eso también sí yo es una un mi tu te está estoy eres no lo la que de en por para con del al le nos señor gracias bueno vamos hay soy ese esa nada estás fue hacer algo tengo quiero sé bien si todo porque donde dónde quién ellos ella usted nosotros nunca siempre siempre mejor entonces otro después antes eso esta este nuestro son sólo solo creo tan',
  pt: 'você uma não com é eu mas isso em ele seu nós muito eles os agora tem bem aqui são ao seus então meu até ainda já ela vocês foi sem estou há também só minha tudo sim tenho vou um do da no na de que por para o a obrigado está me te quem fazer coisa quero sei se ser onde essa esse esta este nada sempre nunca melhor então outro depois antes nosso posso pode vamos mesmo pra pelo são era foi algo ter não vai dos das mais',
  de: 'und zu ein ist wir nicht eine der mit von den sie für ich ihr auf aber aus sind dass wenn einen das haben sich kann einem dem dich euch diese mir einer hast mich uns nur dir auch habe über deine noch wie mehr jetzt zum hat nun bin was du ja nein danke es im doch mal wer wo',
  fr: "vous une et pour les nous est à dans pas avec votre être plus au ce avez sont peut cette tout elle comme ils sur suis ça ces ici ont très êtes même mon fait je tu un le la de des du que qui il on ne se oui non merci c'est j'ai d'un qu'il mais où quoi toi moi",
  it: 'di è che per non sono più questo essere gli questa ho dei anche molto tuo ad ora alla nel così tua può io tutti ancora mio ed tutto mia puoi noi hanno sia questi il un una lo la le mi ti ci si ma con da del della cosa sei hai grazie signore bene sì chi qui fare qualcosa quando voglio so dove quella quel nostro mai sempre allora adesso prima dopo solo stato va perché al dal sul io lui lei loro vuoi devo deve anche niente',
  pl: 'w się z jest nie że ale jak co tak może przez dla za są teraz jeśli czy od być już jego tego cię tylko mnie masz lub bardzo jesteś coś jestem mam na do i to a ja ty my ich mi go no dziękuję gdzie kto pan',
  nl: 'een het ik om van dat zijn op voor niet hebben maar aan ons deze mijn zal met naar kan moeten wat geen heeft zullen heb ook nog zou dus bij hoe de en in is je jij we wij hij dit daar als er ja nee dank hier mij jou was niets iets iemand waar wie wil weet goed laat ga gaan zo dan alles nooit altijd',
  vi: 'chúng tôi của không có người đã các sẽ một ta và đó những đến này ở phải được nhưng để gì đi đây với lại anh là trong khi bạn cho đang bị như em ông vâng cảm ơn',
};
const KNOWN_IN = new Map();
for (const [language, words] of Object.entries(SMALL)) for (const w of words.split(' ')) KNOWN_IN.set(w, [...(KNOWN_IN.get(w) ?? []), language]);
const LETTERS = [['de', /[äöüß]/], ['es', /[ñ¿¡]/], ['pt', /[ãõ]/], ['pl', /[ąęłśżźćń]/], ['fr', /[œêû]|ç[ao]/], ['vi', /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/]];
const SCRIPTS = [['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ['zh', /\p{Script=Han}/gu], ['ko', /\p{Script=Hangul}/gu], ['ar', /\p{Script=Arabic}/gu], ['el', /\p{Script=Greek}/gu]];

/** Points for each language that this text may be in, three at most for one line. */
export function signs(text) {
  const points = {}, t = text.toLowerCase().replaceAll('’', "'"), add = (language, n) => { points[language] = Math.min(3, (points[language] ?? 0) + n); };
  for (const [language, letters] of SCRIPTS) { const n = t.match(letters)?.length ?? 0; if (n) add(language, n / 2); }
  if (points.ja && points.zh) { add('ja', points.zh); delete points.zh; } // kanji
  for (const w of t.match(/[\p{L}\p{M}]+(?:'\p{L}+)?/gu) ?? []) {
    const [front, back] = w.split("'"), known = KNOWN_IN.get(w) ?? (back ? [...(/^(?:c|j|qu|n|s|m|t|d|l)$/.test(front) ? ['fr'] : []), ...(KNOWN_IN.get(back) ?? [])] : []);
    for (const language of known) add(language, 1 / known.length);
  }
  for (const [language, letters] of LETTERS) if (letters.test(t)) add(language, 1);
  return points;
}

/** The language with by far the most points, or ''. */
const winner = (points, least, times) => {
  const [first, second] = Object.entries(points).sort((a, b) => b[1] - a[1]);
  return first && first[1] >= least && first[1] >= times * (second?.[1] ?? 0) ? first[0] : '';
};

const LINES = 8, SHORT = 4000;
const WRITING = ['Hiragana', 'Katakana', 'Han', 'Hangul', 'Arabic', 'Greek', 'Latin'].map((n) => [n.replace(/^(?:Hira|Kata)gana$/, 'Kana'), new RegExp(`\\p{Script=${n}}`, 'u')]);

export class Tongue {
  constructor() { this.lines = []; this.scripts = []; }

  /** The language of the last lines, '' as long as that is not certain. */
  get language() {
    const all = {};
    for (const l of this.lines) for (const [language, n] of Object.entries(l)) all[language] = (all[language] ?? 0) + n;
    return this.lines.length > 2 ? winner(all, 3, 1.7) : '';
  }

  /** What to tell the speech model about the next piece. With a longer one it is left to find out by itself, so that a change of language is noticed. */
  hint(ms) { return ms < SHORT ? this.language : ''; }

  /** Remember a line. If the speech model had been told the language, its text proves nothing, unless it is in another one all the same. */
  heard(text, hint = '') {
    const points = signs(text);
    if (!hint || ![hint, ''].includes(winner(points, 1, 1.5))) this.lines = [...this.lines, points].slice(-LINES);
  }

  /** The language of this line, by its own words or, if they do not tell, by the lines before. A single small word proves nothing: "on" is French as well as English. */
  of(text) { return winner(signs(text), 2, 1.5) || this.language; }

  /** Out of a groan the speech model likes to make a word in some other language: はい in an English scene. */
  stray(text) {
    const script = WRITING.find(([, r]) => r.test(text))?.[0], short = (text.match(/\p{L}/gu)?.length ?? 0) <= 4;
    // 了解 in a Japanese scene has no kana and still belongs there.
    if (short && this.scripts.length > 2 && !this.scripts.some((l) => l === script || (script === 'Han' && l === 'Kana'))) return true;
    if (!short) this.scripts = [...this.scripts, script].slice(-6);
    return false;
  }
}
