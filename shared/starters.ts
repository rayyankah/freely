import type { QuestionKind } from './types.js';

export interface StarterQuestion {
  kind: QuestionKind;
  text: string;
  choices?: string[];
  optional?: boolean;
}

/** Ready-made surveys, so that a person can start from something finished and change what they like. */
export const STARTERS: { id: string; label: string; title: string; questions: StarterQuestion[] }[] = [
  {
    id: 'staff',
    label: 'Staff at work',
    title: 'Staff survey 2027',
    questions: [
      { kind: 'choice', text: 'How often do you get the information you need from meetings?', choices: ['Always', 'Usually', 'Sometimes', 'Rarely', 'Never'] },
      { kind: 'open', text: 'What makes your work harder than it should be?' },
      { kind: 'choice', text: 'Do you feel safe giving honest feedback to your manager?', choices: ['Yes', 'Not sure', 'No'] },
      { kind: 'open', text: 'What should we change first?' },
    ],
  },
  {
    id: 'school',
    label: 'Students or parents',
    title: 'School survey 2027',
    questions: [
      { kind: 'choice', text: 'How well do teachers and students understand each other here?', choices: ['Very well', 'Well', 'Not well', 'Badly'] },
      { kind: 'open', text: 'When do you feel left out at this school?' },
      { kind: 'open', text: 'What does the school do well?' },
      { kind: 'open', text: 'What should the school change first?' },
    ],
  },
  {
    id: 'community',
    label: 'A Deaf community',
    title: 'Community survey 2027',
    questions: [
      { kind: 'choice', text: 'How easy was it to get an interpreter when you needed one this year?', choices: ['Very easy', 'Easy', 'Hard', 'Very hard', 'I did not need one'] },
      { kind: 'open', text: 'Which service is hardest to use in ASL, and what happens when you try?' },
      { kind: 'open', text: 'What should we ask the government to change first?' },
    ],
  },
];
