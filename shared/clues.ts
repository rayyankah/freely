import type { PublicSurvey } from './types.js';

/**
 * Words that could tell the organisation who wrote an answer, although nobody saw a face. These are
 * plain rules that run in the browser: nothing is sent anywhere, and nothing is changed or blocked.
 * The person who wrote the words decides what to do about them.
 */
export type ClueKind = 'contact' | 'name' | 'deaf' | 'only' | 'life';

export interface Clue {
  kind: ClueKind;
  start: number;
  end: number;
  text: string;
}

/** Capitalised words that are not a person's name. */
const NOT_NAMES = new Set(
  (
    'i i\'m i\'ve i\'ll i\'d asl english deaf deafblind hard hearing january february march april may june july august september october november december ' +
    'monday tuesday wednesday thursday friday saturday sunday hr it pdf ok tv vrs vri usb faq ceo zoom teams slack google microsoft excel email internet ' +
    'american america canada canadian british spanish french christmas ramadan eid easter covid mr mrs ms dr'
  ).split(' '),
);

const RULES: [ClueKind, RegExp][] = [
  ['contact', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ['contact', /(?:\+?\d[\s().-]?){7,}\d/g],
  ['only', /\b(?:i am|i'm|as) the only [a-z]+(?: (?!(?:on|in|at|of|who|here|and|from|with|for|to|that|there)\b)[a-z]+)?/gi],
  ['only', /\bthe only (?:deaf|woman|man|person|one)\b(?: (?!(?:on|in|at|of|who|here|and|from|with|for|to|that|there)\b)[a-z]+)?/gi],
  ['deaf', /\b(?:interpreters?|interpreting|asl|sign language|deaf(?:blind)?|hard of hearing|hearing aids?|cochlear implants?|videophone|vrs|vri)\b/gi],
  ['deaf', /\b(?:when|while|if|because) i sign\b|\bi (?:can't|cannot|can not) hear\b/gi],
  ['life', /\bmy (?:wife|husband|partner|son|daughter|baby|pregnancy|surgery|diagnosis|wedding|divorce|visa)\b/gi],
  ['life', /\b(?:i am|i'm) (?:\d{2}(?: years old)?|pregnant|the (?:new )?[a-z]+(?: (?:manager|lead|assistant|teacher|director))?)\b/gi],
  ['life', /\b(?:wheelchair|crutches|guide dog|single (?:mother|mom|mum|father|dad|parent))\b/gi],
  ['life', /\bi (?:work|teach) (?:in|at|on) the (?!(?:morning|evening|afternoon|office|same|other|end|weekend)\b)[a-z]+/gi],
  ['life', /\b(?:since|in) (?:19|20)\d\d\b/gi],
];

/** Finds the clues in one answer, in order, without overlaps. */
export function findClues(text: string): Clue[] {
  const plain = text.replace(/[\u2018\u2019]/g, "'");
  const found: Clue[] = [];
  const add = (kind: ClueKind, start: number, end: number) => {
    if (!found.some((c) => start < c.end && end > c.start)) found.push({ kind, start, end, text: text.slice(start, end) });
  };
  for (const [kind, rule] of RULES) for (const m of plain.matchAll(rule)) add(kind, m.index, m.index + m[0].length);
  // A capital letter in the middle of a sentence is probably a name.
  for (const m of plain.matchAll(/\p{Lu}[\p{L}'-]+/gu)) {
    const before = plain.slice(0, m.index).trimEnd();
    const startsSentence = before === '' || /[.!?:"]$/.test(before);
    const word = m[0].replace(/'s$/, '');
    if (startsSentence || NOT_NAMES.has(word.toLowerCase()) || NOT_NAMES.has(word.toLowerCase().replace(/s$/, ''))) continue;
    add('name', m.index, m.index + word.length);
  }
  return found.sort((a, b) => a.start - b.start);
}

/**
 * The clues in an answer to one survey. Words that the survey itself uses give nobody away: in a
 * survey about interpreters, everybody writes "interpreter".
 */
export function cluesIn(survey: Pick<PublicSurvey, 'title' | 'org' | 'questions'>, text: string): Clue[] {
  const asked = [survey.title, survey.org, ...survey.questions.flatMap((q) => [q.text, ...(q.choices ?? [])])].join(' . ');
  const aboutDeafness = findClues(asked).some((c) => c.kind === 'deaf');
  const said = asked.toLowerCase();
  return findClues(text).filter((c) => !(c.kind === 'deaf' && aboutDeafness) && !(c.kind === 'name' && said.includes(c.text.toLowerCase())));
}

/** One sentence for each kind of clue in an answer, saying why it matters. */
export function explain(clues: Clue[]): string[] {
  const why: [ClueKind, (words: string, many: boolean) => string][] = [
    ['contact', (w, many) => `${w} ${many ? 'lead' : 'leads'} straight to you.`],
    ['name', (w, many) => (many ? `${w} look like names.` : `${w} looks like a name.`)],
    ['only', (w, many) => `${w} ${many ? 'describe' : 'describes'} one person.`],
    ['deaf', (w) => `${w} shows that you're Deaf, and there may be few of you.`],
    ['life', (w, many) => `${w} ${many ? 'are things' : 'is something'} they may know about you.`],
  ];
  return why.flatMap(([kind, say]) => {
    const words = [...new Set(clues.filter((c) => c.kind === kind).map((c) => `"${c.text}"`))];
    return words.length ? [say(words.join(' and '), words.length > 1)] : [];
  });
}

/** Whether a question asks people to say who they are. Shown to the person who writes the survey. */
export function asksWhoYouAre(question: string): boolean {
  return /\b(?:your (?:full |first |last )?name|who are you|your (?:e-?mail|phone|address|job title|position|date of birth|birthday|employee (?:id|number))|how old are you|your age|which (?:team|department|branch) (?:are|do) you)\b/i.test(question);
}
