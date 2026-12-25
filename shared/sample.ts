import type { Answer, PublicSurvey } from './types.js';

/**
 * The built-in sample. The library and its staff are made up. The signed versions were made with
 * Sign-Speak's avatar by `npm run samples`, from exactly these texts.
 */
export const SAMPLE_ID = 'sample';

export const SAMPLE: PublicSurvey = {
  id: SAMPLE_ID,
  title: 'Staff survey 2027',
  org: 'Alder Street Library',
  intro:
    'This survey is anonymous. You can answer in ASL or in English. Nobody at the library will see your face. You will check every answer before it is sent.',
  threshold: 5,
  status: 'open',
  sample: true,
  welcome: { file: '/asl/welcome.mp4' },
  reply: null,
  questions: [
    {
      id: 'q1',
      kind: 'choice',
      text: 'How often do you get the information you need from team meetings?',
      choices: ['Always', 'Usually', 'Sometimes', 'Rarely', 'Never'],
      asl: { file: '/asl/q1.mp4' },
    },
    { id: 'q2', kind: 'open', text: 'What is one thing that makes team meetings hard for you?', asl: { file: '/asl/q2.mp4' } },
    {
      id: 'q3',
      kind: 'choice',
      text: 'Do you feel safe giving honest feedback to your manager?',
      choices: ['Yes', 'Not sure', 'No'],
      asl: { file: '/asl/q3.mp4' },
    },
    {
      id: 'q4',
      kind: 'open',
      text: 'If you could change one thing about how this team works, what would it be?',
      asl: { file: '/asl/q4.mp4' },
    },
    { id: 'q5', kind: 'open', text: 'Is there anything else you want us to know?', optional: true, asl: { file: '/asl/q5.mp4' } },
  ],
};

/** Signed sample answers, for visitors without a camera. Each clip shows Sign-Speak's avatar signing this text. */
export const SAMPLE_ANSWERS: Record<string, { file: string; text: string }> = {
  q2: { file: '/asl/answer-q2.mp4', text: 'People talk over each other, so the interpreter cannot keep up and I miss what was decided.' },
  q4: { file: '/asl/answer-q4.mp4', text: 'Please send the agenda one day early, so I can prepare with the interpreter.' },
  q5: { file: '/asl/answer-q5.mp4', text: 'Thank you for asking us in sign language.' },
};

/** Six made-up responses, so the results page has something to show. They are labelled as made up wherever they appear. */
export const SAMPLE_SEEDS: Answer[][] = [
  [
    { questionId: 'q1', choice: 3 },
    { questionId: 'q2', text: 'People talk over each other and the interpreter cannot keep up, so I miss what was decided.' },
    { questionId: 'q3', choice: 1 },
    { questionId: 'q4', text: 'Book the interpreter for the planning meetings too, not only the big ones.' },
    { questionId: 'q5', text: 'I would like to lead a meeting one day.' },
  ],
  [
    { questionId: 'q1', choice: 1 },
    { questionId: 'q2', text: 'Meetings run long and nobody writes down the decisions.' },
    { questionId: 'q3', choice: 0 },
    { questionId: 'q4', text: 'Start on time and finish on time.' },
  ],
  [
    { questionId: 'q1', choice: 2 },
    { questionId: 'q2', text: 'We decide things in the hallway after the meeting.' },
    { questionId: 'q3', choice: 2 },
    { questionId: 'q4', text: 'Write every decision in the chat before we leave.' },
    { questionId: 'q5', text: 'The new schedule is good.' },
  ],
  [
    { questionId: 'q1', choice: 1 },
    { questionId: 'q2', text: 'The slides arrive too late to read before the meeting.' },
    { questionId: 'q3', choice: 0 },
    { questionId: 'q4', text: 'Send the agenda a day early.' },
  ],
  [
    { questionId: 'q1', choice: 4 },
    { questionId: 'q2', text: 'Nobody checks whether everyone has followed before moving on.' },
    { questionId: 'q3', choice: 1 },
    { questionId: 'q4', text: 'One person speaks at a time.' },
    { questionId: 'q5', text: 'Thank you for asking.' },
  ],
  [
    { questionId: 'q1', choice: 2 },
    { questionId: 'q2', text: 'The room is loud, and I cannot hear the people at the far end of the table.' },
    { questionId: 'q3', choice: 0 },
    { questionId: 'q4', text: 'Let us ask questions in writing after the meeting.' },
  ],
];
