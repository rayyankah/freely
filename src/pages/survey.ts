import { cluesIn, explain, type Clue } from '../../shared/clues.js';
import { SAMPLE_ANSWERS, SAMPLE_SEEDS } from '../../shared/sample.js';
import type { Answer, PublicSurvey, Question } from '../../shared/types.js';
import { api, ApiError } from '../api.js';
import { aslPlayer } from '../asl.js';
import { copyRow } from '../copy.js';
import { focusHeading, h, replace } from '../dom.js';
import { page } from '../layout.js';
import { LiveSession, type Mode } from '../live/session.js';
import { cameraNotice, drafts as draftStore, sampleReply, sampleSent, seenReply, type Draft } from '../local.js';
import { onStepChange } from '../router.js';
import { livePanel } from './live-panel.js';

type Step = { kind: 'intro' } | { kind: 'question'; index: number } | { kind: 'review' } | { kind: 'sent' };

interface Receipt {
  stored: Answer[];
  /** False for the sample, which stores nothing on the server. */
  kept: boolean;
  /** Whether a video was read at all. Known only in this browser, and never sent. */
  video: 'own' | 'sample' | 'none';
  /** How many people have answered, this one included. */
  count?: number;
}

const hashOf = (s: Step) => (s.kind === 'question' ? `#q${s.index + 1}` : s.kind === 'review' ? '#check' : s.kind === 'sent' ? '#sent' : '');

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
  if (survey.sample) survey.reply = sampleReply.get();
  document.title = `${survey.title} · ${survey.org} · Freely`;
  const session = new LiveSession(survey.id);
  let drafts: Record<string, Draft> = draftStore.get(survey.id);
  let step: Step = stepFromAddress();
  let receipt: Receipt | null = null;
  let panel: { dispose(): void } | null = null;
  let handsFree = false;
  /** Set when a question was opened from the review, so finishing it goes back there. */
  let fromReview = false;

  const save = () => draftStore.set(survey.id, drafts);
  const open = survey.status === 'open';

  function stepFromAddress(): Step {
    if (survey.status !== 'open') return { kind: 'intro' };
    const m = location.hash.match(/^#q(\d+)$/);
    const index = m ? Number(m[1]) - 1 : -1;
    if (index >= 0 && index < survey.questions.length) return { kind: 'question', index };
    return location.hash === '#check' ? { kind: 'review' } : { kind: 'intro' };
  }

  function where(right?: Node, text = `${survey.org} · ${survey.title}`) {
    return h('div', { class: 'survey-head' }, h('p', { class: 'org' }, text), right ?? null);
  }

  function progress(index: number) {
    const total = survey.questions.length;
    return h(
      'div',
      { class: 'progress' },
      h('span', null, `Question ${index + 1} of ${total}`),
      h('div', { class: 'steps', 'aria-hidden': 'true' }, ...survey.questions.map((_, i) => h('i', { class: i <= index ? 'on' : '' }))),
    );
  }

  function show(next: Step) {
    panel?.dispose();
    panel = null;
    // The camera goes off as soon as a person leaves the answer they were signing.
    if (session.mode === 'camera') void session.close();
    step = next;
    draw();
    window.scrollTo(0, 0);
    focusHeading(main);
  }

  function go(next: Step) {
    const address = location.pathname + hashOf(next);
    if (next.kind === 'sent') history.replaceState(null, '', address);
    else history.pushState(null, '', address);
    show(next);
  }

  function draw() {
    if (step.kind === 'intro') return intro();
    if (step.kind === 'question') return question(step.index);
    if (step.kind === 'review') return review();
    return sent();
  }

  /** The next question, or the review after the last one or after a change made from there. */
  function advance(index: number) {
    const last = index === survey.questions.length - 1;
    if (last || fromReview) {
      fromReview = false;
      go({ kind: 'review' });
    } else go({ kind: 'question', index: index + 1 });
  }

  function intro() {
    replace(
      main,
      where(undefined, open ? survey.org : undefined),
      survey.reply ? replyBlock() : null,
      h('h1', null, open ? survey.title : 'This survey is closed'),
      h(
        'div',
        { class: 'qgrid' },
        aslPlayer(survey.welcome, 'The start of this survey, signed', { autoplay: !survey.reply, hideMissing: true }),
        open
          ? h(
              'div',
              null,
              survey.intro ? h('p', null, survey.intro) : null,
              survey.sample ? h('p', { class: 'note small' }, 'This is a sample. The library and its staff are made up.') : null,
              h(
                'div',
                { class: 'actions' },
                h('button', { type: 'button', onclick: () => go({ kind: 'question', index: firstOpenIndex() }) }, Object.keys(drafts).length ? 'Go on where I stopped' : 'Start the survey'),
                h('span', { class: 'muted small' }, `${survey.questions.length} ${survey.questions.length === 1 ? 'question' : 'questions'}`),
              ),
              h(
                'ul',
                { class: 'rules' },
                h('li', null, `${survey.org} gets your words. It never gets your video, and nobody there sees your face.`),
                h('li', null, `It can read nothing until it closes the survey, and only if at least ${survey.threshold} people have answered.`),
                h(
                  'li',
                  null,
                  'If you sign, your video goes to Sign-Speak, whose software reads ASL. Its terms let it use the video to improve that software. ',
                  h('a', { href: '/how#privacy', 'data-link': true }, 'Where your video goes'),
                ),
              ),
            )
          : h('p', null, `${survey.org} is no longer collecting answers.`),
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
    return q.kind === 'choice' ? typeof d.choice === 'number' : Boolean(d.confirmed && d.text?.trim());
  }

  function back(index: number) {
    const to: Step = fromReview ? { kind: 'review' } : index > 0 ? { kind: 'question', index: index - 1 } : { kind: 'intro' };
    return h('button', { type: 'button', class: 'link', onclick: () => ((fromReview = false), go(to)) }, 'Back');
  }

  function skip(q: Question, index: number) {
    return q.optional && !answered(q) ? h('button', { type: 'button', class: 'link', onclick: () => ((drafts[q.id] = {}), save(), advance(index)) }, 'Skip this question') : null;
  }

  function question(index: number) {
    const q = survey.questions[index];
    const answerBox = h('div', { class: 'answer' });
    replace(
      main,
      where(progress(index)),
      h('h1', { class: 'qtext', id: `qtext-${q.id}` }, q.text),
      h('div', { class: 'qgrid' }, aslPlayer(q.asl, `Question ${index + 1}, signed`, { autoplay: true }), answerBox),
    );
    if (q.kind === 'choice') choiceAnswer(q, index, answerBox);
    else if (drafts[q.id]?.text) written(q, index, answerBox);
    else ways(q, index, answerBox);
  }

  function choiceAnswer(q: Question, index: number, box: HTMLElement) {
    const hint = h('p', { class: 'small', role: 'alert' });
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
            checked: drafts[q.id]?.choice === i,
            onchange: () => {
              drafts[q.id] = { choice: i };
              save();
              replace(hint);
            },
          }),
          c,
        ),
      ),
    );
    const next = h(
      'button',
      {
        type: 'button',
        onclick: () => {
          if (answered(q) || q.optional) advance(index);
          else replace(hint, 'Choose one of the answers first.');
        },
      },
      'Next question',
    );
    replace(box, group, hint, h('div', { class: 'actions' }, next, back(index)));
  }

  const sampleFor = (q: Question) => (survey.sample ? SAMPLE_ANSWERS[q.id] : undefined);

  function ways(q: Question, index: number, box: HTMLElement) {
    const way = (cls: string, title: string, hint: string, onclick: () => void) => h('button', { type: 'button', class: cls, onclick }, h('span', null, title, hint ? h('span', { class: 'hint' }, hint) : null));
    const hf = h('input', { type: 'checkbox', checked: handsFree, onchange: (e: Event) => (handsFree = (e.target as HTMLInputElement).checked) });
    replace(
      box,
      h(
        'div',
        { class: 'ways' },
        way('', 'Answer in ASL', `Sign-Speak reads your video. ${survey.org} never gets it.`, () => (cameraNotice.seen() ? startLive(q, index, box, 'camera') : beforeCamera(q, index, box))),
        way('secondary', 'Type in English', '', () => written(q, index, box, true)),
        sampleFor(q) ? way('quiet', 'Watch a sample answer', "If you have no camera or don't sign, Sign-Speak's avatar signs an answer for you.", () => startLive(q, index, box, 'sample')) : null,
      ),
      h('details', { class: 'fold' }, h('summary', null, 'Sign without pressing buttons'), h('label', { class: 'check' }, hf, h('span', null, 'Start reading when I sign toward the camera, and stop when I rest my hands. Sign-Speak is still testing this.'))),
      h('div', { class: 'actions' }, back(index), skip(q, index)),
    );
  }

  /** Shown once, before the camera is used for the first time: who gets the video, and what they may do with it. */
  function beforeCamera(q: Question, index: number, box: HTMLElement) {
    const go = h('button', { type: 'button', onclick: () => (cameraNotice.accept(), startLive(q, index, box, 'camera')) }, 'I agree, turn on my camera');
    replace(
      box,
      h('h2', { class: 'qhead' }, 'Before your camera goes on'),
      h(
        'ul',
        { class: 'rules' },
        h('li', null, `Your video goes to Sign-Speak, whose software turns it into words. ${survey.org} never gets it, and Freely does not save it.`),
        h('li', null, "Sign-Speak's terms let it use the video to improve and train its software. ", h('a', { href: 'https://www.sign-speak.com/legal/customer', target: '_blank', rel: 'noopener' }, "Read Sign-Speak's terms")),
        h('li', null, 'Freely does not use your microphone.'),
      ),
      h('div', { class: 'actions' }, go, h('button', { type: 'button', class: 'link', onclick: () => written(q, index, box, true) }, 'Type instead')),
    );
    go.focus();
  }

  function startLive(q: Question, index: number, box: HTMLElement, mode: Mode) {
    panel?.dispose();
    const sample = sampleFor(q);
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
        advance(index);
      },
      onType: () => leaveLive(() => written(q, index, box, true)),
      onSample: sample ? () => startLive(q, index, box, 'sample') : undefined,
      onCancel: () => leaveLive(() => ways(q, index, box)),
    });
    panel = p;
    replace(box, p.el);
    // While a person signs, the camera takes the place of the question's clip, so nothing important is off the screen.
    box.parentElement?.classList.add('signing');
  }

  function leaveLive(then: () => void) {
    panel?.dispose();
    panel = null;
    if (session.mode === 'camera') void session.close();
    main.querySelector('.qgrid')?.classList.remove('signing');
    then();
  }

  /** The answer as text: to type it, or to change one that was signed or typed before. */
  function written(q: Question, index: number, box: HTMLElement, focus = false) {
    const area = h('textarea', {
      'aria-labelledby': `qtext-${q.id}`,
      maxlength: 2000,
      oninput: () => {
        drafts[q.id] = { ...drafts[q.id], text: area.value };
        save();
        replace(hint);
      },
    }) as HTMLTextAreaElement;
    area.value = drafts[q.id]?.text ?? '';
    const hint = h('p', { class: 'small', role: 'alert' });
    replace(
      box,
      h('p', { class: 'label' }, 'Your answer'),
      area,
      hint,
      h(
        'div',
        { class: 'actions' },
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              const text = area.value.replace(/\s+/g, ' ').trim();
              if (!text) {
                replace(hint, q.optional ? 'Write something, or go back and skip this question.' : 'Write your answer first.');
                area.focus();
                return;
              }
              drafts[q.id] = { ...drafts[q.id], text, how: drafts[q.id]?.how ?? 'typed', confirmed: true };
              save();
              advance(index);
            },
          },
          'Use these words',
        ),
        h('button', { type: 'button', class: 'link', onclick: () => ways(q, index, box) }, 'Answer another way'),
      ),
    );
    if (focus) area.focus();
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
    let marked = 0;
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
            const used = survey.questions.filter(answered).map((q) => drafts[q.id].how);
            const r = await api.respond(survey.id, collect());
            if (survey.sample) sampleSent.add(r.stored);
            draftStore.clear(survey.id);
            drafts = {};
            if (survey.sample) r.count = SAMPLE_SEEDS.length + sampleSent.get().length;
            receipt = { ...r, video: used.includes('signed') ? 'own' : used.includes('sample') ? 'sample' : 'none' };
            go({ kind: 'sent' });
          } catch (err) {
            send.disabled = false;
            send.textContent = 'Send my answers';
            replace(error, h('div', { class: 'error' }, (err as ApiError).message));
          }
        },
      },
      'Send my answers',
    );
    const list = h(
        'ol',
        { class: 'review-list' },
        ...survey.questions.map((q, i) => {
          const d = drafts[q.id];
          const value = !answered(q) ? null : q.kind === 'choice' ? q.choices?.[d.choice!] : d.text;
          const clues = value && q.kind === 'open' ? cluesIn(survey, value) : [];
          if (clues.length) marked++;
          return h(
            'li',
            { class: 'with-action' },
            h('div', { class: 'q' }, q.text),
            h('div', { class: 'a' }, value ? highlight(value, clues) : h('span', { class: 'muted' }, q.optional ? 'You skipped this one.' : 'Not answered yet')),
            clues.length ? h('div', { class: 'why' }, ...explain(clues).map((t) => h('p', null, t))) : null,
            h('button', { type: 'button', class: 'link', 'aria-label': `${value ? 'Change' : 'Answer'} question ${i + 1}`, onclick: () => ((fromReview = true), go({ kind: 'question', index: i })) }, value ? 'Change' : 'Answer'),
          );
        }),
      );
    replace(
      main,
      where(),
      h('h1', { class: 'qtext' }, `This is everything ${survey.org} will get`),
      marked ? h('p', { class: 'lead' }, 'The marked words could tell them who you are. You can change them, or send them as they are.') : null,
      list,
      missing.length ? h('p', null, missing.length === 1 ? 'One question still needs an answer.' : `${missing.length} questions still need an answer.`) : null,
      error,
      h('div', { class: 'actions' }, send, h('button', { type: 'button', class: 'link', onclick: () => go({ kind: 'question', index: survey.questions.length - 1 }) }, 'Back')),
    );
  }

  function sent() {
    if (!receipt) return intro();
    const { stored, video, count } = receipt;
    const words = stored.find((a) => a.text)?.text;
    const signed = h('div');
    const row = (a: Answer) => {
      const q = survey.questions.find((x) => x.id === a.questionId);
      return h('li', null, h('div', { class: 'q' }, q?.text ?? ''), h('div', { class: 'a' }, a.text ?? (typeof a.choice === 'number' ? q?.choices?.[a.choice] : '')));
    };
    const caption = video === 'none' ? null : h('p', { class: 'small' }, `${survey.org} got these words in place of ${video === 'own' ? 'your' : 'the'} video. Freely did not keep the video, and ${survey.org} cannot get it.`);
    replace(
      main,
      where(),
      h('h1', null, 'Your answers are sent'),
      count ? h('p', { class: 'lead' }, waiting(count)) : null,
      h(
        'div',
        { class: 'receipt' },
        words ? h('div', null, h('div', { class: 'wordtile' }, h('p', { class: words.length > 160 ? 'long' : '' }, words)), caption) : null,
        h(
          'div',
          null,
          h('h2', null, `What ${survey.org} got`),
          h('ol', { class: 'review-list' }, ...stored.map(row)),
          survey.sample
            ? [
                h('div', { class: 'actions' }, h('a', { href: '/s/sample/results', class: 'button', 'data-link': true }, 'See what the library sees')),
                h('p', { class: 'small muted' }, 'This is the sample, so your answers stayed in this browser and the other people are made up.'),
              ]
            : copyRow('come-back', `Keep this link. If ${survey.org} replies, you will find the reply there.`, `${location.origin}/s/${survey.id}`),
        ),
      ),
      signed,
    );
    if (survey.sample && words && video !== 'none') {
      api
        .sign(words, survey.id)
        .then((g) => signed.append(h('h2', null, 'Staff can watch your words in ASL'), aslPlayer({ generationId: g.generationId }, 'Your answer, signed by the avatar', { autoplay: true })))
        .catch(() => undefined);
    }
  }

  /** What happens next, in numbers the person can see for themselves. */
  function waiting(count: number): string {
    const people = count === 1 ? 'You are the first person to answer.' : `${count} people have answered, and you are one of them.`;
    const need = survey.threshold - count;
    if (need > 0) return `${people} ${survey.org} can read nothing until at least ${need} more ${need === 1 ? 'person answers' : 'people answer'}.`;
    return `${people} When ${survey.org} closes the survey, it can read the answers in random order, without names or dates.`;
  }

  /** The answer with its clues marked, so the person sees exactly which words are meant. */
  function highlight(text: string, clues: Clue[]) {
    const out: (Node | string)[] = [];
    let at = 0;
    for (const c of clues) {
      out.push(text.slice(at, c.start), h('mark', null, text.slice(c.start, c.end)));
      at = c.end;
    }
    return [...out, text.slice(at)];
  }

  function replyBlock() {
    const reply = survey.reply!;
    const isNew = seenReply.get(survey.id) !== reply.text;
    seenReply.set(survey.id, reply.text);
    return h(
      'section',
      { class: 'panel reply' },
      h('h2', null, `${survey.org} has replied`, isNew ? h('span', { class: 'badge' }, 'New') : null),
      h('div', { class: 'qgrid' }, aslPlayer(reply.asl, 'The reply, signed', { autoplay: true, hideMissing: true }), h('p', null, reply.text)),
    );
  }

  onStepChange(() => {
    fromReview = false;
    // After sending there is nothing to go back to, so Back stays on the receipt.
    show(receipt ? { kind: 'sent' } : stepFromAddress());
  });
  draw();
  return () => {
    panel?.dispose();
    void session.close();
  };
}
