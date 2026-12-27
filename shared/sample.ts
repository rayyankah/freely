import type { Answer, PublicSurvey } from './types.js';

/**
 * The built-in demo. The library is invented, and every page of it carries a "Demo" label. The signed
 * versions were made with Sign-Speak's avatar by `npm run samples`, from exactly these texts.
 */
export const SAMPLE_ID = 'sample';

export const SAMPLE: PublicSurvey = {
  id: SAMPLE_ID,
  title: 'Staff survey',
  org: 'Alder Street Library',
  intro: 'This survey is anonymous. You can answer in ASL or in English.',
  threshold: 5,
  status: 'open',
  sample: true,
  welcome: { file: '/asl/welcome.mp4' },
  reply: null,
  questions: [
    {
      id: 'q1',
      kind: 'choice',
      text: 'Do you get the information you need from team meetings?',
      choices: ['Always', 'Sometimes', 'Rarely', 'Never'],
      asl: { file: '/asl/q1.mp4' },
    },
    { id: 'q2', kind: 'open', text: 'What makes team meetings hard for you?', asl: { file: '/asl/q2.mp4' } },
    { id: 'q3', kind: 'open', text: 'What should we change first?', asl: { file: '/asl/q3.mp4' } },
  ],
};

/** Signed answers for visitors without a camera. Each clip shows Sign-Speak's avatar signing this text. */
export const SAMPLE_ANSWERS: Record<string, { file: string; text: string }> = {
  q2: { file: '/asl/answer-q2.mp4', text: "People talk at the same time, and my interpreter can't keep up." },
  q3: { file: '/asl/answer-q3.mp4', text: 'Please send the agenda one day early.' },
};

/** The library's reply, which ends the demo. */
export const SAMPLE_REPLY = {
  text: 'Thank you. From Monday, one person speaks at a time, and you get the agenda a day early.',
  asl: { file: '/asl/reply.mp4' },
};

/** Six invented responses, so the results page has something to show. */
export const SAMPLE_SEEDS: Answer[][] = [
  [
    { questionId: 'q1', choice: 2 },
    { questionId: 'q2', text: 'Everyone talks at once and I miss what was decided.' },
    { questionId: 'q3', text: 'Book the interpreter for planning meetings too.' },
  ],
  [
    { questionId: 'q1', choice: 1 },
    { questionId: 'q2', text: 'They run long and nobody writes down the decisions.' },
    { questionId: 'q3', text: 'Start on time and finish on time.' },
  ],
  [
    { questionId: 'q1', choice: 1 },
    { questionId: 'q2', text: 'The real decisions happen in the hallway afterwards.' },
    { questionId: 'q3', text: 'Write every decision in the chat.' },
  ],
  [
    { questionId: 'q1', choice: 0 },
    { questionId: 'q2', text: 'The slides come too late to read them first.' },
    { questionId: 'q3', text: 'Send the agenda a day early.' },
  ],
  [
    { questionId: 'q1', choice: 3 },
    { questionId: 'q2', text: "Nobody checks if we're all following." },
    { questionId: 'q3', text: 'One person speaks at a time.' },
  ],
  [
    { questionId: 'q1', choice: 1 },
    { questionId: 'q2', text: "The room is loud. I can't hear the far end of the table." },
    { questionId: 'q3', text: 'Let us send questions in writing.' },
  ],
];
