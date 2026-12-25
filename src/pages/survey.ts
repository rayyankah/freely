import { SAMPLE_ANSWERS } from '../../shared/sample.js';
import type { Answer, PublicSurvey, Question } from '../../shared/types.js';
import { api, ApiError } from '../api.js';
import { aslPlayer } from '../asl.js';
import { focusHeading, h, replace } from '../dom.js';
import { page } from '../layout.js';
import { LiveSession, type Mode } from '../live/session.js';
import { drafts as draftStore, sampleSent, seenReply, type Draft } from '../local.js';
import { livePanel } from './live-panel.js';

type Step = { kind: 'intro' } | { kind: 'question'; index: number } | { kind: 'review' } | { kind: 'sent'; stored: Answer[]; kept: boolean };

/** The respondent's side: from the promise to the receipt. */
export async function surveyPage(root: HTMLElement, params: Record<string, string>): Promise<() => void> {
  const main = page(root, h('p', { class: 'muted', role: 'status' }, 'Opening the survey…'));
  let survey: PublicSurvey;
  try {
    survey = await api.survey(params.id);
  } catch (err) {
    replace(main, h('h1', null, 'This survey could not be opened'), h('p', null, (err as Error).message), h('a', { href: '/', class: 'button secondary', 'data-link': true }, 'Go to the start page'));
    return () => undefined;
  }
  document.title = `${survey.title} · ${survey.org} · Freely`;
  const session = new LiveSession(survey.id);
  let drafts: Record<string, Draft> = draftStore.get(survey.id);
  let step: Step = { kind: 'intro' };
  let panel: { dispose(): void } | null = null;
  let handsFree = false;

  const save = () => draftStore.set(survey.id, drafts);

  function header(extra?: Node) {
    return h(
      'div',
      { class: 'survey-head' },
      h('div', null, h('p', { class: 'org' }, survey.org), h('h1', null, survey.title)),
      extra ?? null,
    );
  }

  function sampleNote() {
    return survey.sample
      ? h('p', { class: 'note small' }, h('strong', null, 'This is a sample. '), 'Alder Street Library and its staff are made up. The signing in the questions is by Sign-Speak\u2019s avatar.')
      : null;
  }

  function go(next: Step) {
    panel?.dispose();
    panel = null;
    step = next;
    draw();
    focusHeading(main);
  }

  function draw() {
    if (step.kind === 'intro') return intro();
    if (step.kind === 'question') return question(step.index);
    if (step.kind === 'review') return review();
    return sent(step.stored, step.kept);
  }

  function intro() {
    const closed = survey.status !== 'open';
    replace(
      main,
      header(),
      sampleNote(),
      survey.reply ? replyBlock() : null,
      h(
        'div',
        { class: 'qgrid' },
        h('div', null, aslPlayer(survey.welcome, 'The promise of this survey, signed', { autoplay: true })),
        h(
          'div',
          null,
          h('h2', null, closed ? 'This survey is closed' : 'Before you start'),
          survey.intro ? h('p', null, survey.intro) : null,
          closed
            ? h('p', null, 'Answers are no longer collected.')
            : h(
                'div',
                { class: 'actions' },
                h('button', { type: 'button', onclick: () => go({ kind: 'question', index: firstOpenIndex() }) }, Object.keys(drafts).length ? 'Go on where I stopped' : 'Start the survey'),
                h('span', { class: 'muted small' }, `${survey.questions.length} questions, about 5 minutes`),
              ),
          h(
            'ul',
            { class: 'rules' },
            h('li', null, `Nobody at ${survey.org} will see your face or your video.`),
            h('li', null, 'If you answer in ASL, your video goes to Sign-Speak, whose software turns it into English. Freely does not keep it.'),
            h('li', null, 'You check every answer before anything is sent.'),
            h('li', null, `${survey.org} sees the answers only when at least ${survey.threshold} people have answered.`),
          ),
          h('p', { class: 'small muted' }, "Sign-Speak's terms let it use what it receives to improve its software. ", h('a', { href: '/how#privacy', 'data-link': true }, 'Read where your video goes'), '.'),
        ),
      ),
    );
  }

  function firstOpenIndex(): number {
    const i = survey.questions.findIndex((q) => !answered(q));
    return i === -1 ? 0 : i;
  }

  function answered(q: Question): boolean {
    const d = drafts[q.id];
    if (!d) return false;
    return q.kind === 'choice' ? typeof d.choice === 'number' : Boolean(d.confirmed && d.text);
  }

  function nav(index: number, canGo: boolean) {
    const q = survey.questions[index];
    const last = index === survey.questions.length - 1;
    const next = h('button', { type: 'button', disabled: !canGo && !q.optional, onclick: () => go(last ? { kind: 'review' } : { kind: 'question', index: index + 1 }) }, last ? 'Check my answers' : 'Next question');
    return h(
      'div',
      { class: 'actions' },
      next,
      index > 0 ? h('button', { type: 'button', class: 'quiet', onclick: () => go({ kind: 'question', index: index - 1 }) }, 'Back') : null,
      q.optional && !canGo ? h('span', { class: 'muted small' }, 'This question is optional.') : null,
    );
  }

  function question(index: number) {
    const q = survey.questions[index];
    const answerBox = h('div', { class: 'answer' });
    replace(
      main,
      header(h('p', { class: 'progress' }, `Question ${index + 1} of ${survey.questions.length}`)),
      h(
        'div',
        { class: 'qgrid' },
        h('div', null, aslPlayer(q.asl, `Question ${index + 1}, signed`, { autoplay: true }), h('p', { class: 'qtext', id: `qtext-${q.id}` }, q.text)),
        answerBox,
      ),
    );
    if (q.kind === 'choice') choiceAnswer(q, index, answerBox);
    else openAnswer(q, index, answerBox);
  }

  function choiceAnswer(q: Question, index: number, box: HTMLElement) {
    const current = drafts[q.id]?.choice;
    const navBox = h('div');
    const group = h(
      'div',
      { class: 'choices', role: 'radiogroup', 'aria-labelledby': `qtext-${q.id}` },
      ...(q.choices ?? []).map((c, i) =>
        h(
          'label',
          { class: 'choice' },
          h('input', {
            type: 'radio',
            name: q.id,
            value: String(i),
            checked: current === i,
            onchange: () => {
              drafts[q.id] = { choice: i };
              save();
              replace(navBox, nav(index, true));
            },
          }),
          c,
        ),
      ),
    );
    replace(box, h('h2', { class: 'sr-only' }, 'Your answer'), group, navBox);
    replace(navBox, nav(index, typeof current === 'number'));
  }

  function openAnswer(q: Question, index: number, box: HTMLElement) {
    const d = drafts[q.id];
    if (d?.confirmed && d.text) {
      replace(
        box,
        h('h2', null, 'Your answer'),
        h('div', { class: 'words' }, d.text),
        h('p', { class: 'muted small' }, d.how === 'typed' ? 'You typed this.' : d.how === 'sample' ? 'From the signed sample.' : 'You signed this. Only the words are kept.'),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'quiet', onclick: () => ((drafts[q.id] = {}), save(), openAnswer(q, index, box)) }, 'Change my answer')),
        nav(index, true),
      );
      return;
    }
    const sample = survey.sample ? SAMPLE_ANSWERS[q.id] : SAMPLE_ANSWERS.q5;
    const hf = h('input', { type: 'checkbox', id: 'handsfree', checked: handsFree, onchange: (e: Event) => (handsFree = (e.target as HTMLInputElement).checked) });
    replace(
      box,
      h('h2', null, 'How do you want to answer?'),
      h(
        'div',
        { class: 'ways' },
        h(
          'button',
          { type: 'button', onclick: () => startLive(q, index, box, 'camera') },
          h('span', null, 'Answer in ASL', h('span', { class: 'hint' }, 'Uses your camera. No microphone. Your video is not kept.')),
        ),
        sample
          ? h(
              'button',
              { type: 'button', class: 'secondary', onclick: () => startLive(q, index, box, 'sample') },
              h('span', null, 'Watch a signed sample answer', h('span', { class: 'hint' }, "No camera needed. Sign-Speak's avatar signs an answer, and the same live reading turns it into words.")),
            )
          : null,
        h(
          'button',
          { type: 'button', class: 'quiet', onclick: () => typed(q, index, box) },
          h('span', null, 'Type instead', h('span', { class: 'hint' }, 'In English.')),
        ),
      ),
      h('p', { class: 'small' }, h('label', null, hf, ' Hands-free: start and stop by signing toward the camera (preview)')),
      nav(index, false),
    );
  }

  function startLive(q: Question, index: number, box: HTMLElement, mode: Mode) {
    panel?.dispose();
    const sample = survey.sample ? SAMPLE_ANSWERS[q.id] : SAMPLE_ANSWERS.q5;
    const p = livePanel({
      session,
      mode,
      org: survey.org,
      sample: mode === 'sample' ? sample : undefined,
      handsFree: mode === 'camera' && handsFree,
      onDone: (a) => {
        drafts[q.id] = { text: a.text, how: a.how, confirmed: true, segmentIds: a.segmentIds };
        save();
        if (a.text !== a.reading && a.segmentIds.length) {
          // The signer corrected the reading. Sign-Speak gets the corrected words, never the video.
          void api.feedback(a.segmentIds, 'bad', a.text).catch(() => undefined);
        }
        panel?.dispose();
        panel = null;
        openAnswer(q, index, box);
      },
      onType: () => typed(q, index, box),
      onSample: sample ? () => startLive(q, index, box, 'sample') : undefined,
      onCancel: () => openAnswer(q, index, box),
    });
    panel = p;
    replace(box, h('h2', null, mode === 'camera' ? 'Sign your answer' : 'A signed sample answer'), p.el, nav(index, false));
  }

  function typed(q: Question, index: number, box: HTMLElement) {
    panel?.dispose();
    panel = null;
    const area = h('textarea', { id: 'typed', 'aria-labelledby': `qtext-${q.id}`, maxlength: 2000 }) as HTMLTextAreaElement;
    area.value = drafts[q.id]?.text ?? '';
    replace(
      box,
      h('h2', null, 'Type your answer'),
      area,
      h(
        'div',
        { class: 'actions' },
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              const text = area.value.replace(/\s+/g, ' ').trim();
              if (!text) return area.focus();
              drafts[q.id] = { text, how: 'typed', confirmed: true };
              save();
              openAnswer(q, index, box);
            },
          },
          'Use these words',
        ),
        h('button', { type: 'button', class: 'quiet', onclick: () => openAnswer(q, index, box) }, 'Answer another way'),
      ),
      nav(index, false),
    );
    area.focus();
  }

  function collect(): Answer[] {
    const out: Answer[] = [];
    for (const q of survey.questions) {
      const d = drafts[q.id];
      if (q.kind === 'choice' && typeof d?.choice === 'number') out.push({ questionId: q.id, choice: d.choice });
      if (q.kind === 'open' && d?.confirmed && d.text) out.push({ questionId: q.id, text: d.text });
    }
    return out;
  }

  function review() {
    void session.close();
    const missing = survey.questions.filter((q) => !q.optional && !answered(q));
    const error = h('div', { role: 'alert' });
    const send = h(
      'button',
      {
        type: 'button',
        disabled: missing.length > 0,
        onclick: async () => {
          send.disabled = true;
          send.textContent = 'Sending…';
          try {
            const r = await api.respond(survey.id, collect());
            if (survey.sample) sampleSent.add(r.stored);
            draftStore.clear(survey.id);
            drafts = {};
            go({ kind: 'sent', stored: r.stored, kept: r.kept });
          } catch (err) {
            send.disabled = false;
            send.textContent = 'Send my answers';
            replace(error, h('div', { class: 'error' }, (err as ApiError).message));
          }
        },
      },
      'Send my answers',
    );
    replace(
      main,
      header(),
      h('h2', null, `This is everything ${survey.org} will get`),
      h('p', { class: 'muted' }, 'Words and choices only. No video, no time, and nothing that shows whether you signed or typed.'),
      h(
        'ol',
        { class: 'review-list' },
        ...survey.questions.map((q, i) => {
          const d = drafts[q.id];
          const value = q.kind === 'choice' ? (typeof d?.choice === 'number' ? q.choices?.[d.choice] : null) : d?.confirmed ? d.text : null;
          return h(
            'li',
            { class: 'with-action' },
            h('div', { class: 'q' }, `${i + 1}. ${q.text}`),
            h('div', null, value ?? (q.optional ? h('span', { class: 'muted' }, 'Not answered (optional)') : h('span', { class: 'muted' }, 'Not answered yet'))),
            h('button', { type: 'button', class: 'quiet small', onclick: () => go({ kind: 'question', index: i }) }, value ? 'Change' : 'Answer'),
          );
        }),
      ),
      missing.length ? h('p', { class: 'note' }, `Please answer ${missing.length === 1 ? 'one more question' : `${missing.length} more questions`} first.`) : null,
      error,
      h('div', { class: 'actions' }, send, h('button', { type: 'button', class: 'quiet', onclick: () => go({ kind: 'question', index: survey.questions.length - 1 }) }, 'Back')),
    );
  }

  function sent(stored: Answer[], kept: boolean) {
    const first = stored.find((a) => a.text)?.text;
    const owner = h('div', { class: 'panel' });
    const label = (a: Answer) => {
      const q = survey.questions.find((x) => x.id === a.questionId);
      return h('li', null, h('div', { class: 'q' }, q?.text ?? ''), h('div', null, a.text ?? (typeof a.choice === 'number' ? q?.choices?.[a.choice] : '')));
    };
    replace(
      main,
      header(),
      h('h2', null, 'Sent. Thank you.'),
      h(
        'div',
        { class: 'receipt' },
        h(
          'div',
          null,
          h('div', { class: 'cam' }, h('div', { class: 'gone' }, h('div', null, h('strong', null, 'Your video was not kept.'), h('br'), 'Freely never saved it, and nobody can ask for it.'))),
          h('p', { class: 'small muted', style: 'margin-top:12px' }, kept ? `${survey.org} sees these answers only when at least ${survey.threshold} people have answered, in random order, with no times.` : 'This is the sample, so nothing was stored on the server. Your answers are kept in this browser only, for the sample results page.'),
        ),
        h('div', null, h('h3', null, `What ${survey.org} received`), h('ol', { class: 'review-list' }, ...stored.map(label)), owner),
      ),
      h(
        'div',
        { class: 'actions' },
        survey.sample ? h('a', { href: '/s/sample/results', class: 'button', 'data-link': true }, 'See what the library sees') : null,
        h('a', { href: '/', class: 'button secondary', 'data-link': true }, 'Go to the start page'),
      ),
    );
    if (survey.sample && first) {
      replace(owner, h('h3', null, 'How staff who prefer ASL see it'), h('p', { class: 'small muted' }, 'The avatar signs your words. Its face belongs to nobody.'));
      api
        .sign(first, survey.id)
        .then((g) => owner.append(aslPlayer({ generationId: g.generationId }, 'Your answer, signed by the avatar', { autoplay: true })))
        .catch((err: ApiError) => owner.append(h('p', { class: 'muted small' }, err.message)));
    } else owner.remove();
  }

  function replyBlock() {
    const reply = survey.reply!;
    const isNew = seenReply.get(survey.id) !== reply.text;
    seenReply.set(survey.id, reply.text);
    return h(
      'section',
      { class: 'panel', style: 'margin-bottom:24px' },
      h('h2', null, `What ${survey.org} heard`, isNew ? h('span', { class: 'badge', style: 'margin-left:10px' }, 'New') : null),
      h('div', { class: 'qgrid' }, aslPlayer(reply.asl, 'The reply, signed', { autoplay: false }), h('p', null, reply.text)),
    );
  }

  draw();
  return () => {
    panel?.dispose();
    void session.close();
  };
}
