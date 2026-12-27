import qrcode from 'qrcode-generator';
import { buildResults, resultsCsv } from '../../shared/rules.js';
import { SAMPLE, SAMPLE_SEEDS } from '../../shared/sample.js';
import type { PublicSurvey, QuestionResult, Reply, Results } from '../../shared/types.js';
import { api, ApiError } from '../api.js';
import { aslPlayer } from '../asl.js';
import { copyRow } from '../copy.js';
import { focusHeading, h, replace } from '../dom.js';
import { page } from '../layout.js';
import { mine, sampleReply, sampleSent } from '../local.js';

function shuffle<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function keyFromHash(): string | undefined {
  const m = location.hash.match(/key=([A-Za-z0-9_-]+)/);
  return m?.[1];
}

type Survey = PublicSurvey & { count?: number };

/** The owner's side: what the organisation sees. */
export async function resultsPage(root: HTMLElement, params: Record<string, string>): Promise<void | (() => void)> {
  const main = page(root, h('p', { class: 'muted', role: 'status' }, 'Opening the results…'));
  const id = params.id;
  const isSample = id === 'sample';
  const key = isSample ? undefined : (keyFromHash() ?? mine.key(id));
  if (key && !isSample) {
    mine.add({ id, title: '', ownerKey: key, ...(mine.list().find((x) => x.id === id) ?? {}) });
    if (location.hash) history.replaceState(null, '', location.pathname);
  }

  let survey: Survey;
  let results: Results;
  const load = async (): Promise<Results> => (isSample ? buildResults({ ...SAMPLE, status: 'closed' }, [...SAMPLE_SEEDS, ...sampleSent.get()], shuffle) : api.results(id, key));
  try {
    if (!isSample && !key) throw new ApiError(403, 'not_owner', 'This page needs the private link you got when the survey was made.');
    survey = isSample ? { ...SAMPLE, reply: sampleReply.get() } : await api.owner(id, key!);
    results = await load();
  } catch (err) {
    replace(main, h('h1', null, 'These results could not be opened'), h('p', null, (err as Error).message), h('a', { href: '/', class: 'button secondary', 'data-link': true }, 'Go to the start page'));
    return;
  }
  document.title = `Results: ${survey.title} · Freely`;

  const draw = () => {
    const head = [h('div', { class: 'survey-head' }, h('p', { class: 'org' }, `${survey.org} · the organisation's page`)), h('h1', null, survey.title)];
    if (results.locked) replace(main, ...head, survey.status === 'open' ? share(survey) : null, locked(results), settings(survey, key!));
    else {
      replace(
        main,
        ...head,
        isSample ? h('p', { class: 'note small' }, sampleNote(sampleSent.get().length)) : null,
        answersView(survey, key)(results),
        replyForm(survey, key),
        key ? settings(survey, key) : null,
      );
    }
  };

  /** Closes the survey (or opens it again, if nobody has read anything) and shows what that changes. */
  const setOpen = async (open: boolean) => {
    survey.status = (await api.close(id, key!, open)).status;
    results = await load();
    draw();
    window.scrollTo(0, 0);
    focusHeading(main);
  };

  function locked(r: Extract<Results, { locked: true }>): HTMLElement {
    const enough = r.count >= r.threshold;
    const box = h('div');
    const problem = h('p', { class: 'small', role: 'alert' });
    const run = (open: boolean) => () => setOpen(open).catch((err) => replace(problem, (err as Error).message));
    const ask = () => {
      const yes = h('button', { type: 'button', onclick: run(false) }, 'Yes, close it and show the answers');
      replace(box, h('p', null, h('strong', null, 'Nobody can answer after this, and you cannot open the survey again.')), h('div', { class: 'actions' }, yes, h('button', { type: 'button', class: 'link', onclick: first }, 'Not yet')));
      yes.focus();
    };
    const first = () =>
      replace(
        box,
        r.open
          ? [
              h('div', { class: 'actions' }, h('button', { type: 'button', disabled: !enough, onclick: ask }, 'Close the survey and read the answers')),
              h(
                'p',
                { class: 'small' },
                enough ? 'Wait until everyone has had time to answer. ' : `This works after ${r.threshold} people have answered. `,
                'You see all the answers at once, when the survey is over. If you could look earlier, you would see whose answer came last.',
              ),
            ]
          : [
              h('p', null, `You closed this survey before ${r.threshold} people had answered, so nobody can read the answers. You can go on collecting.`),
              h('div', { class: 'actions' }, h('button', { type: 'button', onclick: run(true) }, 'Collect answers again')),
            ],
      );
    first();
    return h(
      'section',
      { class: 'block' },
      h('h2', null, enough ? `${r.count} people have answered` : `${r.count} of ${r.threshold} answers`),
      enough ? null : h('div', { class: 'meter', 'aria-hidden': 'true' }, h('div', { style: `width:${(r.count / r.threshold) * 100}%` })),
      box,
      problem,
    );
  }

  draw();

  // While the survey is open, the count goes up by itself as people answer.
  if (!results.locked || isSample) return;
  const timer = window.setInterval(async () => {
    if (document.hidden || !results.locked || survey.status !== 'open') return;
    try {
      const fresh = await load();
      if (!results.locked || survey.status !== 'open' || fresh.count === results.count) return;
      results = fresh;
      if (results.locked) main.querySelector('.block')!.replaceWith(locked(results));
    } catch {
      /* the next try may work */
    }
  }, 5000);
  return () => window.clearInterval(timer);
}

function sampleNote(yours: number): string {
  const who = !yours
    ? 'This is a sample, and these six people are made up. If you answer the sample survey, your answers appear here too.'
    : `This is a sample. Six of these people are made up, and your ${yours === 1 ? 'answers are' : `${yours} sets of answers are`} mixed in with theirs.`;
  return `${who} In a real survey, the library could read this only after closing it.`;
}

function csvButton(results: Results, title: string): HTMLElement {
  const save = () => {
    const blob = new Blob([resultsCsv(results)], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${title.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-answers.csv` });
    document.body.append(a);
    a.click();
    a.remove();
  };
  return h('button', { type: 'button', class: 'link', onclick: save }, 'Download as a spreadsheet (CSV)');
}

/** Makes the block of answers for a survey. Any answer can be watched in ASL, signed by the avatar. */
function answersView(survey: Survey, key: string | undefined) {
  return (r: Extract<Results, { locked: false }>) =>
    h(
      'section',
      null,
      h('p', { class: 'muted' }, `${r.count} people answered. The order is random, and there are no dates.`),
      ...r.questions.map((q) => questionBlock(q, r.threshold)),
      csvButton(r, survey.title),
    );

  function questionBlock(q: QuestionResult, threshold: number) {
    const head = h('h2', { class: 'qhead' }, q.text);
    if (q.hidden) {
      return h('div', { class: 'block' }, head, h('p', { class: 'note' }, `Only ${q.total} ${q.total === 1 ? 'person' : 'people'} answered this one, so the answers stay hidden. It takes ${threshold}.`));
    }
    if (q.kind === 'choice') {
      const total = Math.max(1, q.total);
      return h(
        'div',
        { class: 'block' },
        head,
        h(
          'div',
          { class: 'bars' },
          ...(q.choices ?? []).map((c, j) =>
            h('div', { class: 'bar' }, h('span', null, c), h('div', { class: 'track', 'aria-hidden': 'true' }, h('div', { class: 'fill', style: `width:${((q.counts?.[j] ?? 0) / total) * 100}%` })), h('span', null, String(q.counts?.[j] ?? 0))),
          ),
        ),
      );
    }
    return h('div', { class: 'block' }, head, h('ul', { class: 'answers' }, ...(q.answers ?? []).map(answerItem)));
  }

  function answerItem(text: string) {
    const slot = h('div');
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'link',
        onclick: async () => {
          btn.disabled = true;
          btn.textContent = 'Asking the avatar…';
          try {
            const g = await api.sign(text, survey.id, key);
            replace(slot, aslPlayer({ generationId: g.generationId }, 'This answer, signed by the avatar', { autoplay: true }));
            btn.remove();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Watch in ASL';
            replace(slot, h('p', { class: 'muted small' }, (err as Error).message));
          }
        },
      },
      'Watch in ASL',
    );
    return h('li', null, h('div', { class: 'row' }, h('span', null, text), btn), slot);
  }
}

/** A button that says what it is doing, and puts any problem right below itself. */
function doing(label: string, busy: string, cls: string, run: () => Promise<string>): HTMLElement {
  const said = h('p', { class: 'small', role: 'status' });
  const btn = h(
    'button',
    {
      type: 'button',
      class: cls,
      onclick: async () => {
        const before = btn.textContent;
        btn.disabled = true;
        btn.textContent = busy;
        try {
          replace(said, await run());
        } catch (err) {
          replace(said, (err as Error).message);
        }
        btn.disabled = false;
        if (btn.textContent === busy) btn.textContent = before;
      },
    },
    label,
  );
  return h('div', null, h('div', { class: 'actions' }, btn), said);
}

function share(survey: Survey): HTMLElement {
  const link = `${location.origin}/s/${survey.id}`;
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  const qrBox = h('div', { class: 'qr', 'aria-label': 'QR code for the survey link', role: 'img' });
  qrBox.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  const invitation = `${survey.org} wants to know what you think: ${survey.title}.\n\nYou can answer in ASL or in English. If you sign, we get your words and never your video. We can read nothing until at least ${survey.threshold} people have answered and we have closed the survey.\n\n${link}`;
  const posterQr = qrBox.cloneNode(true) as HTMLElement;
  return h(
    'section',
    { class: 'share' },
    h(
      'div',
      null,
      copyRow('share', 'Send this link to the people you want to ask', link, true),
      h('details', { class: 'fold' }, h('summary', null, 'A message you can send with it'), copyRow('invitation', 'Message', invitation, false, true)),
      h(
        'div',
        { class: 'actions' },
        h('a', { href: link, target: '_blank', rel: 'noopener', class: 'button secondary' }, 'Open it as someone answering'),
        h('button', { type: 'button', class: 'link', onclick: () => window.print() }, 'Print a poster'),
      ),
    ),
    qrBox,
    // Only on paper: see the print styles.
    h(
      'div',
      { class: 'poster', 'aria-hidden': 'true' },
      h('p', { class: 'poster-org' }, survey.org),
      h('p', { class: 'poster-title' }, survey.title),
      h('p', null, 'Answer in ASL or in English. We get your words and never your video.'),
      posterQr,
      h('p', { class: 'poster-link' }, link.replace(/^https?:\/\//, '')),
    ),
  );
}

function replyForm(survey: Survey, key: string | undefined): HTMLElement {
  const text = h('textarea', { id: 'reply', maxlength: 600 }) as HTMLTextAreaElement;
  text.value = survey.reply?.text ?? (key ? '' : 'Thank you for your answers. From January, one person will speak at a time, and we will send the agenda one day early.');
  const see = h('div');
  const post = doing('Post the reply', 'Posting…', '', async () => {
    const words = text.value.replace(/\s+/g, ' ').trim();
    if (!words) return 'Write the reply first.';
    if (key) await api.reply(survey.id, key, words);
    else {
      const reply: Reply = { text: words };
      const g = await api.sign(words, survey.id).catch(() => null);
      if (g) reply.asl = { generationId: g.generationId };
      sampleReply.set(reply);
    }
    replace(
      see,
      key ? copyRow('tell', 'Tell people that you replied', `We read your answers to "${survey.title}". You can see our reply, in English and in ASL, here: ${location.origin}/s/${survey.id}`, false, true) : null,
      h('p', { class: 'small' }, h('a', { href: `/s/${survey.id}`, 'data-link': true }, 'See it as someone who answered')),
    );
    return 'The reply is on the survey link now.';
  });
  return h(
    'section',
    { class: 'block' },
    h('h2', { class: 'qhead' }, h('label', { for: 'reply' }, 'Reply to everyone who answered')),
    h('p', { class: 'field-hint' }, 'Say what you heard and what you will change. They see it on the same survey link, in English and signed by the avatar.'),
    text,
    post,
    see,
  );
}

function settings(survey: Survey, key: string): HTMLElement {
  const signed = Boolean(survey.welcome) && survey.questions.every((q) => q.asl);
  return h(
    'section',
    { class: 'block settings' },
    signed || survey.status !== 'open'
      ? null
      : [
          h('h2', { class: 'qhead' }, 'Questions in ASL'),
          h('p', { class: 'field-hint' }, "Sign-Speak's avatar can sign the introduction, the questions and the choices, so nobody has to read them in English."),
          doing('Have the avatar sign the survey', 'Asking the avatar…', 'secondary', async () => {
            await api.signQuestions(survey.id, key);
            return 'The avatar is signing. Each part appears in the survey as soon as it is ready.';
          }),
        ],
    copyRow('owner-link', 'Your private link to this page', `${location.origin}/s/${survey.id}/results#key=${key}`),
    h('p', { class: 'small muted' }, 'Save it. There is no account, so this link is the only way back from another browser, and anyone who has it can read the answers.'),
  );
}
