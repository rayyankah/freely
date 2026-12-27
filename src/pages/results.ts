import qrcode from 'qrcode-generator';
import { buildResults, resultsCsv } from '../../shared/rules.js';
import { SAMPLE, SAMPLE_REPLY, SAMPLE_SEEDS } from '../../shared/sample.js';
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
    if (!isSample && !key) throw new ApiError(403, 'not_owner', 'Open this page with your private link.');
    survey = isSample ? { ...SAMPLE, reply: sampleReply.get() } : await api.owner(id, key!);
    results = await load();
  } catch (err) {
    replace(main, h('h1', null, 'These results could not be opened'), h('p', null, (err as Error).message), h('a', { href: '/', class: 'button secondary', 'data-link': true }, 'Go to the start page'));
    return;
  }
  document.title = `Results: ${survey.title} · Freely`;

  const draw = () => {
    const head = [h('div', { class: 'survey-head' }, h('p', { class: 'org' }, isSample ? h('span', { class: 'badge' }, 'Demo') : null, `${survey.org} · Results`)), h('h1', null, survey.title)];
    if (results.locked) replace(main, ...head, survey.status === 'open' ? share(survey) : null, locked(results), settings(survey, key!));
    else {
      replace(
        main,
        ...head,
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
      const yes = h('button', { type: 'button', onclick: run(false) }, 'Close it');
      replace(box, h('p', null, h('strong', null, 'This ends the survey for good.')), h('div', { class: 'actions' }, yes, h('button', { type: 'button', class: 'link', onclick: first }, 'Not yet')));
      yes.focus();
    };
    const first = () =>
      replace(
        box,
        r.open
          ? [
              h('div', { class: 'actions' }, h('button', { type: 'button', disabled: !enough, onclick: ask }, 'Close and read answers')),
              h(
                'p',
                { class: 'small' },
                enough ? 'Wait until everyone has had time to answer.' : `You can open the answers after ${r.threshold} people have answered.`,
              ),
            ]
          : [
              h('p', null, `Fewer than ${r.threshold} people answered, so the answers stay hidden.`),
              h('div', { class: 'actions' }, h('button', { type: 'button', onclick: run(true) }, 'Reopen the survey')),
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

function csvButton(results: Results, title: string): HTMLElement {
  const save = () => {
    const blob = new Blob([resultsCsv(results)], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${title.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-answers.csv` });
    document.body.append(a);
    a.click();
    a.remove();
  };
  return h('button', { type: 'button', class: 'link', onclick: save }, 'Download (CSV)');
}

/** Makes the block of answers for a survey. Any answer can be watched in ASL, signed by the avatar. */
function answersView(survey: Survey, key: string | undefined) {
  return (r: Extract<Results, { locked: false }>) =>
    h(
      'section',
      null,
      h('p', { class: 'muted' }, `${r.count} people answered. The order is random.`),
      ...r.questions.map((q) => questionBlock(q, r.threshold)),
      csvButton(r, survey.title),
    );

  function questionBlock(q: QuestionResult, threshold: number) {
    const head = h('h2', { class: 'qhead' }, q.text);
    if (q.hidden) {
      return h('div', { class: 'block' }, head, h('p', { class: 'note' }, `Hidden, because only ${q.total} ${q.total === 1 ? 'person' : 'people'} answered. It takes ${threshold}.`));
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
          btn.textContent = 'Making the ASL version…';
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
  const invitation = `${survey.title}\n\nThis survey is anonymous. You can answer in ASL or in English. If you sign, we get your words and never see your video.\n\n${link}\n\n${survey.org}`;
  const posterQr = qrBox.cloneNode(true) as HTMLElement;
  return h(
    'section',
    { class: 'share' },
    h(
      'div',
      null,
      copyRow('share', 'Share this link', link, true),
      h('details', { class: 'fold' }, h('summary', null, 'Message to send with it'), copyRow('invitation', 'Message', invitation, false, true)),
      h(
        'div',
        { class: 'actions' },
        h('a', { href: link, target: '_blank', rel: 'noopener', class: 'button secondary' }, 'Preview'),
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
      h('p', null, 'Answer in ASL or in English. We get your words and never see your video.'),
      posterQr,
      h('p', { class: 'poster-link' }, link.replace(/^https?:\/\//, '')),
    ),
  );
}

function replyForm(survey: Survey, key: string | undefined): HTMLElement {
  const text = h('textarea', { id: 'reply', maxlength: 600 }) as HTMLTextAreaElement;
  text.value = survey.reply?.text ?? (key ? '' : SAMPLE_REPLY.text);
  const see = h('div');
  const post = doing('Post the reply', 'Posting…', '', async () => {
    const words = text.value.replace(/\s+/g, ' ').trim();
    if (!words) return 'Write the reply first.';
    if (key) await api.reply(survey.id, key, words);
    else {
      const reply: Reply = { text: words };
      const g = words === SAMPLE_REPLY.text ? null : await api.sign(words, survey.id).catch(() => null);
      if (words === SAMPLE_REPLY.text) reply.asl = SAMPLE_REPLY.asl;
      if (g) reply.asl = { generationId: g.generationId };
      sampleReply.set(reply);
    }
    replace(
      see,
      key ? copyRow('tell', 'Tell people you replied', `We read your answers to "${survey.title}". Our reply is here, in English and ASL: ${location.origin}/s/${survey.id}`, false, true) : null,
      h('p', { class: 'small' }, h('a', { href: `/s/${survey.id}`, 'data-link': true }, 'See the reply')),
    );
    return 'Posted.';
  });
  return h(
    'section',
    { class: 'block' },
    h('h2', { class: 'qhead' }, h('label', { for: 'reply' }, 'Reply to everyone')),
    h('p', { class: 'field-hint' }, 'It appears on the survey link, in English and ASL.'),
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
          doing('Add the ASL version', 'Making the ASL version…', 'secondary', async () => {
            await api.signQuestions(survey.id, key);
            return 'It will be in the survey in about a minute.';
          }),
        ],
    copyRow('owner-link', 'Your private link', `${location.origin}/s/${survey.id}/results#key=${key}`),
    h('p', { class: 'small muted' }, "Save this link. It's the only way back to this page, and anyone who has it can read the answers."),
  );
}
