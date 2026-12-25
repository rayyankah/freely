// Makes the signed clips of the sample survey with Sign-Speak's avatar, from the exact texts in
// shared/sample.ts, and saves them in public/asl/ with a manifest that says how each was made.
//   npm run samples            makes only the missing clips
//   npm run samples -- --force makes all of them again
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SAMPLE, SAMPLE_ANSWERS } from '../shared/sample.js';
import { AVATAR, AVATAR_MODEL } from '../server/signspeak.js';
import { generateToFile } from './lib.js';

const force = process.argv.includes('--force');
const dir = join(process.cwd(), 'public');
mkdirSync(join(dir, 'asl'), { recursive: true });
const manifestPath = join(dir, 'asl', 'manifest.json');
const manifest: Record<string, unknown> = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

const jobs: { file: string; text: string }[] = [];
if (SAMPLE.welcome?.file) jobs.push({ file: SAMPLE.welcome.file, text: SAMPLE.intro });
for (const q of SAMPLE.questions) if (q.asl?.file) jobs.push({ file: q.asl.file, text: q.text });
for (const a of Object.values(SAMPLE_ANSWERS)) jobs.push({ file: a.file, text: a.text });

for (const job of jobs) {
  const path = join(dir, job.file);
  if (existsSync(path) && !force) {
    console.log('kept', job.file);
    continue;
  }
  const t0 = Date.now();
  const { generation, bytes } = await generateToFile(job.text);
  writeFileSync(path, bytes);
  manifest[job.file] = {
    text: job.text,
    made_with: 'POST /v1/sign/generations',
    model: AVATAR_MODEL,
    avatar: AVATAR,
    generation_id: generation.id,
    bytes: bytes.length,
    made_on: new Date().toISOString().slice(0, 10),
    seconds_to_make: Math.round((Date.now() - t0) / 100) / 10,
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log('made', job.file, `${Math.round(bytes.length / 1024)} KB`, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
console.log('All sample clips are in public/asl/.');
