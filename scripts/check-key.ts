// Checks that the Sign-Speak key works and lists what this account can use. Prints no secrets.
//   npm run check:key
import { call, hasKey } from '../server/signspeak.js';

if (!hasKey()) {
  console.log('No key. Put SIGN_SPEAK_API_KEY=s8k_sk_... in .env.local first.');
  process.exit(1);
}

interface Model {
  id: string;
  modality?: string;
  status?: string;
}

try {
  const models = await call<{ data: Model[] }>('GET', '/models');
  console.log('Models:');
  for (const m of models.data ?? []) console.log(`  ${m.id}  (${m.modality ?? '?'}, ${m.status ?? '?'})`);
  const avatars = await call<{ data: { id: string; name?: string }[] }>('GET', '/avatars');
  console.log('Avatars:', (avatars.data ?? []).map((a) => a.id).join(', '));
  const usage = await call<Record<string, unknown>>('GET', '/usage').catch((e) => ({ error: (e as Error).message }));
  console.log('Usage:', JSON.stringify(usage).slice(0, 600));
  console.log('The key works.');
} catch (err) {
  console.log('The key did not work:', (err as Error).message);
  process.exit(1);
}
