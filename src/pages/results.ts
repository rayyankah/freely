import qrcode from 'qrcode-generator';
import { buildResults, resultsCsv } from '../../shared/rules.js';
import { SAMPLE, SAMPLE_SEEDS } from '../../shared/sample.js';
import type { PublicSurvey, QuestionResult, Results } from '../../shared/types.js';
import { api, ApiError } from '../api.js';
import { aslPlayer } from '../asl.js';
import { h, replace } from '../dom.js';
import { page } from '../layout.js';
import { mine, sampleSent } from '../local.js';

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

/** The owner's side: what the organisation sees. */
export async function resultsPage(root: HTMLElement, params: Record<string, string>): Promise<void> {
  const main = page(root, h('p', { class: 'muted', role: 'status' }, 'Opening the results…'));
  const id = params.id;
  const isSample = id === 'sample';
  const key = isSample ? undefined : (keyFromHash() ?? mine.key(id));
  if (key && !isSample) {
    mine.add({ id, title: '', ownerKey: key, ...(mine.list().find((x) => x.id === id) ?? {}) });
    if (location.hash) history.replaceState(null, '', location.pathname);
  }

  let survey: PublicSurvey & { count?: number };
  let results: Results;
  try {
    if (isSample) {
      survey = SAMPLE;
      const yours = sampleSent.get();
      results = buildResults(SAMPLE, [...SAMPLE_SEEDS, ...yours], shuffle);
    } else {
      if (!key) throw new ApiError(403, 'not_owner', 'This page needs the owner link you got when the survey was made.');
      survey = await api.owner(id, key);
      results = await api.results(id, key);
    }
  } catch (err) {
    replace(main, h('h1', null, 'These results could not be opened'), h('p', null, (err as Error).message), h('a', { href: '/', class: 'button secondary', 'data-link': true }, 'Go to the start page'));
    return;
  }
  document.title = `Results: ${survey.title} · Freely`;
  const yoursCount = isSample ? sampleSent.get().length : 0;

  const csv = () => {
    const blob = new Blob([resultsCsv(results)], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${survey.title.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-answers.csv` });
    document.body.append(a);
    a.click();
    a.remove();
  };

  replace(
    main,
    h('p', { class: 'org muted', style: 'margin:0' }, `${survey.org} · what the organisation sees`),
    h('h1', null, survey.title),
    isSample
      ? h(
          'p',
          { class: 'note' },
          h('strong', null, 'Sample results. '),
          `Six of these answers are made up. ${yoursCount ? `The ${yoursCount === 1 ? 'one' : yoursCount} you sent from this browser ${yoursCount === 1 ? 'is' : 'are'} mixed in, and even you cannot tell which is which.` : 'Answer the sample survey and your answers will be mixed in here.'}`,
        )
      : null,
    results.locked ? locked(results) : open(results),
    !isSample && key ? ownerTools(survey, key) : null,
  );

  function locked(r: Extract<Results, { locked: true }>) {
    return h(
      'section',
      { class: 'panel locked' },
      h('h2', null, `Results open at ${r.threshold} answers`),
      h('div', { class: 'meter', role: 'img', 'aria-label': `${r.count} of ${r.threshold} answers` }, h('div', { style: `width:${Math.min(100, (r.count / r.threshold) * 100)}%` })),
      h('p', null, `${r.count} ${r.count === 1 ? 'person has' : 'people have'} answered so far. Until ${r.threshold} have, nothing is shown, so one person's answer cannot be picked out.`),
    );
  }

  function open(r: Extract<Results, { locked: false }>) {
    return h(
      'section',
      null,
      h(
        'div',
        { class: 'actions' },
        h('span', { class: 'badge' }, `${r.count} answers`),
        h('span', { class: 'muted small' }, 'Random order, no dates or times. Nothing shows whether an answer was signed or typed.'),
        h('button', { type: 'button', class: 'secondary small', onclick: csv }, 'Download the answers (CSV)'),
      ),
      ...r.questions.map((q, i) => questionBlock(q, i, r.threshold)),
    );
  }

  function questionBlock(q: QuestionResult, i: number, threshold: number) {
    const head = h('h2', { style: 'font-size:22px' }, `${i + 1}. ${q.text}`);
    if (q.hidden) {
      return h('div', { class: 'qblock' }, head, h('p', { class: 'note' }, `Hidden: ${q.total} ${q.total === 1 ? 'person' : 'people'} answered this question, fewer than ${threshold}. The answers stay hidden so nobody can be picked out.`));
    }
    if (q.kind === 'choice') {
      const max = Math.max(1, ...(q.counts ?? []));
      return h(
        'div',
        { class: 'qblock' },
        head,
        h(
          'div',
          { class: 'bars' },
          ...(q.choices ?? []).map((c, j) =>
            h('div', { class: 'bar' }, h('span', null, c), h('div', { class: 'track', 'aria-hidden': 'true' }, h('div', { class: 'fill', style: `width:${((q.counts?.[j] ?? 0) / max) * 100}%` })), h('span', null, String(q.counts?.[j] ?? 0))),
          ),
        ),
      );
    }
    return h('div', { class: 'qblock' }, head, h('p', { class: 'muted small' }, `${q.total} answers`), h('ul', { class: 'answers' }, ...(q.answers ?? []).map((a) => answerItem(a))));
  }

  function answerItem(text: string) {
    const slot = h('div');
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'quiet small',
        onclick: async () => {
          btn.disabled = true;
          btn.textContent = 'The avatar is getting ready…';
          try {
            const g = await api.sign(text, survey.id, key);
            replace(slot, aslPlayer({ generationId: g.generationId }, 'This answer, signed by the avatar', { autoplay: true }));
            btn.remove();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Watch it in ASL';
            replace(slot, h('p', { class: 'muted small' }, (err as Error).message));
          }
        },
      },
      'Watch it in ASL',
    );
    return h('li', null, h('div', { class: 'row' }, h('span', null, text), btn), slot);
  }
}

function ownerTools(survey: PublicSurvey & { count?: number }, key: string): HTMLElement {
  const link = `${location.origin}/s/${survey.id}`;
  const privateLink = `${location.origin}/s/${survey.id}/results#key=${key}`;
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  const qrBox = h('div', { class: 'qr', 'aria-label': 'QR code for the survey link', role: 'img' });
  qrBox.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  const msg = h('div', { role: 'status' });
  const replyText = h('textarea', { id: 'reply', maxlength: 600 }) as HTMLTextAreaElement;
  replyText.value = survey.reply?.text ?? '';
  const status = h('span', { class: 'badge' }, survey.status === 'open' ? 'Open for answers' : 'Closed');

  const copy = (text: string, what: string) => () =>
    void navigator.clipboard
      ?.writeText(text)
      .then(() => replace(msg, h('p', { class: 'small' }, `${what} copied.`)))
      .catch(() => replace(msg, h('p', { class: 'small' }, 'Select the link and copy it by hand.')));

  return h(
    'section',
    { class: 'section wide' },
    h('h2', null, 'Run this survey'),
    h(
      'div',
      { class: 'two' },
      h(
        'div',
        { class: 'links-box' },
        h('label', { class: 'field', for: 'share' }, 'Link for respondents'),
        h('div', { class: 'copyrow' }, h('input', { type: 'text', id: 'share', value: link, readonly: true }), h('button', { type: 'button', class: 'secondary small', onclick: copy(link, 'The link') }, 'Copy')),
        qrBox,
        h('label', { class: 'field', for: 'owner-link' }, 'Your private link to these results'),
        h('div', { class: 'copyrow' }, h('input', { type: 'text', id: 'owner-link', value: privateLink, readonly: true }), h('button', { type: 'button', class: 'secondary small', onclick: copy(privateLink, 'Your private link') }, 'Copy')),
        h('p', { class: 'small muted' }, 'Save it somewhere safe. It is the only way to open these results from another browser, and anyone who has it can read them.'),
        msg,
      ),
      h(
        'div',
        null,
        h('p', null, status),
        h(
          'div',
          { class: 'actions' },
          h(
            'button',
            {
              type: 'button',
              class: 'secondary',
              onclick: async () => {
                try {
                  const s = await api.signQuestions(survey.id, key);
                  const ready = s.questions.filter((q) => q.asl).length;
                  replace(msg, h('p', { class: 'small' }, `The avatar is signing ${ready} of ${s.questions.length} questions. Respondents will see each one as soon as it is ready.`));
                } catch (err) {
                  replace(msg, h('div', { class: 'error' }, (err as Error).message));
                }
              },
            },
            'Make the signed versions',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'quiet',
              onclick: async () => {
                try {
                  const s = await api.close(survey.id, key, survey.status !== 'open');
                  survey.status = s.status;
                  status.textContent = s.status === 'open' ? 'Open for answers' : 'Closed';
                } catch (err) {
                  replace(msg, h('div', { class: 'error' }, (err as Error).message));
                }
              },
            },
            survey.status === 'open' ? 'Close the survey' : 'Open it again',
          ),
        ),
        h('label', { class: 'field', for: 'reply' }, 'Reply to everyone'),
        h('p', { class: 'field-hint' }, 'Say what you heard and what you will do. It appears on the survey link, in English and signed by the avatar.'),
        replyText,
        h(
          'div',
          { class: 'actions' },
          h(
            'button',
            {
              type: 'button',
              onclick: async () => {
                try {
                  await api.reply(survey.id, key, replyText.value);
                  replace(msg, h('p', { class: 'small' }, 'The reply is posted. The signed version will be ready in about a minute.'));
                } catch (err) {
                  replace(msg, h('div', { class: 'error' }, (err as Error).message));
                }
              },
            },
            'Post the reply',
          ),
        ),
      ),
    ),
  );
}
