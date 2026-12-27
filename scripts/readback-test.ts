// How much of an answer survives the trip from signing to words?
// 20 survey answers, written before the run with the words that must come through. Each one is
// signed by Sign-Speak's avatar, then read by IRIS 5. This tests avatar signing, not Deaf signers.
//   npm run readback                  uses iris.5.view, the model of the live call
//   npm run readback -- iris.5.gaze   another model
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AVATAR, AVATAR_MODEL } from '../server/signspeak.js';
import { keyFacts, translateFile, wordRecall, generateToFile } from './lib.js';

const model = process.argv.find((a) => a.startsWith('iris.')) ?? 'iris.5.view';

export const CASES: { text: string; keys: string[] }[] = [
  { text: 'People talk over each other, so the interpreter cannot keep up.', keys: ['talk', 'interpreter'] },
  { text: 'Please send the agenda one day early.', keys: ['agenda', 'day'] },
  { text: 'I do not feel safe telling my manager the truth.', keys: ['not', 'safe', 'manager'] },
  { text: 'The captions on the training videos are often wrong.', keys: ['captions', 'training', 'wrong'] },
  { text: 'We need an interpreter at every team meeting.', keys: ['interpreter', 'meeting'] },
  { text: 'My manager never looks at me when he talks.', keys: ['manager', 'never'] },
  { text: 'I waited three weeks for an interpreter.', keys: ['three', 'weeks', 'interpreter'] },
  { text: 'The fire alarm in our office has no flashing light.', keys: ['alarm', 'light'] },
  { text: 'I like my job, but I feel left out.', keys: ['like', 'job', 'left out'] },
  { text: 'Please write the decisions in the chat.', keys: ['write', 'chat'] },
  { text: 'Nobody told me the meeting was moved.', keys: ['nobody', 'meeting', 'moved'] },
  { text: 'I want to lead a project next year.', keys: ['lead', 'project', 'next year'] },
  { text: 'The phone is the only way to call in sick.', keys: ['phone', 'sick'] },
  { text: 'Training should be in sign language too.', keys: ['training', 'sign language'] },
  { text: 'I am tired of asking for the same thing.', keys: ['tired', 'asking'] },
  { text: 'Thank you for asking us in sign language.', keys: ['thank', 'sign language'] },
  { text: 'My team is kind, but they forget to include me.', keys: ['team', 'forget', 'include'] },
  { text: 'The new schedule is much better.', keys: ['schedule', 'better'] },
  { text: 'I did not get the email about the party.', keys: ['not', 'email', 'party'] },
  { text: 'Please hire more Deaf staff.', keys: ['hire', 'deaf', 'staff'] },
];

const clips = join(process.cwd(), 'tmp', `readback-${AVATAR}`);
mkdirSync(clips, { recursive: true });
mkdirSync(join(process.cwd(), 'results'), { recursive: true });

const rows: Awaited<ReturnType<typeof run>>[] = [];
async function run(i: number) {
  const c = CASES[i];
  const clip = join(clips, `case-${String(i + 1).padStart(2, '0')}.mp4`);
  const metaPath = clip.replace(/\.mp4$/, '.json');
  if (!existsSync(clip)) {
    const { generation, bytes } = await generateToFile(c.text, `freely-readback-${AVATAR}-solid-${i + 1}`);
    writeFileSync(clip, bytes);
    writeFileSync(metaPath, JSON.stringify({ generation_id: generation.id }));
  }
  const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};
  const { translation, seconds, duration } = await translateFile(clip, model);
  const reading = translation.text ?? '';
  const facts = keyFacts(c.keys, reading);
  const row = {
    case: i + 1,
    signed_text: c.text,
    key_words: c.keys,
    reading,
    key_words_kept: facts.kept,
    key_words_lost: facts.lost,
    all_key_words_kept: facts.lost.length === 0,
    word_recall: Math.round(wordRecall(c.text, reading) * 100) / 100,
    confidence: translation.confidence ?? null,
    clip_seconds: duration,
    seconds_to_read: Math.round(seconds * 10) / 10,
    model: translation.model,
    status: translation.status,
    avatar_job: meta.generation_id ?? null,
  };
  console.log(`${row.case}. ${row.all_key_words_kept ? 'kept' : 'LOST ' + facts.lost.join(', ')} | ${reading}`);
  return row;
}
// Three at a time; the rows stay in the order of the cases.
const todo = CASES.map((_, i) => i);
await Promise.all([0, 1, 2].map(async () => {
  for (let i = todo.shift(); i !== undefined; i = todo.shift()) rows[i] = await run(i);
}));

const allKept = rows.filter((r) => r.all_key_words_kept).length;
const keyTotal = rows.reduce((n, r) => n + r.key_words.length, 0);
const keyKept = rows.reduce((n, r) => n + r.key_words_kept.length, 0);
const recall = rows.reduce((n, r) => n + r.word_recall, 0) / rows.length;
const summary = {
  date: new Date().toISOString().slice(0, 10),
  model,
  signer: `Sign-Speak's avatar (${AVATAR_MODEL}, ${AVATAR}), not a person`,
  cases: rows.length,
  answers_with_every_key_word: allKept,
  key_words_kept: `${keyKept} of ${keyTotal}`,
  mean_word_recall: Math.round(recall * 100) / 100,
};
writeFileSync(join('results', `readback-${model}.json`), JSON.stringify({ summary, rows }, null, 2) + '\n');
const md = [
  `# Read-back test, ${summary.date}`,
  '',
  `Each answer was signed by ${summary.signer}, then read by \`${model}\` over REST. The key words were written down before the run. This shows what survives avatar signing; it does not show how IRIS reads Deaf signers.`,
  '',
  `- Answers with every key word: **${allKept} of ${rows.length}**`,
  `- Key words kept: **${summary.key_words_kept}**`,
  `- Mean share of the answer's words found in the reading: **${Math.round(recall * 100)}%**`,
  '',
  '| # | Signed text | Reading | Lost key words |',
  '|---|---|---|---|',
  ...rows.map((r) => `| ${r.case} | ${r.signed_text} | ${r.reading.replace(/\|/g, '/')} | ${r.key_words_lost.join(', ') || 'none'} |`),
  '',
  `Made by \`npm run readback\` (scripts/readback-test.ts). Raw output: \`results/readback-${model}.json\`.`,
  '',
].join('\n');
writeFileSync(join('results', `readback-${model}.md`), md);
console.log(JSON.stringify(summary, null, 2));
