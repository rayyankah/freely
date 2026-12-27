/** Types shared by the browser and the server. */

export type QuestionKind = 'open' | 'choice';

/** Where the signed (ASL) version of a text lives: a file shipped with the site, or a Sign-Speak avatar job. */
export interface AslRef {
  file?: string;
  generationId?: string;
}

export interface Question {
  id: string;
  kind: QuestionKind;
  text: string;
  choices?: string[];
  optional?: boolean;
  asl?: AslRef;
}

export interface Reply {
  text: string;
  asl?: AslRef;
}

export interface PublicSurvey {
  id: string;
  title: string;
  org: string;
  intro: string;
  questions: Question[];
  /** Nothing can be read until the survey is closed and at least this many people have answered. */
  threshold: number;
  status: 'open' | 'closed';
  /** The built-in sample. Its organisation and its seeded answers are fictional. */
  sample?: boolean;
  welcome?: AslRef;
  reply?: Reply | null;
}

/**
 * One answer, as stored. There is deliberately no time, no device, and no mark of whether it was
 * signed or typed: in a team with one Deaf person, that mark alone would name them.
 */
export interface Answer {
  questionId: string;
  text?: string;
  choice?: number;
}

export interface QuestionResult {
  questionId: string;
  kind: QuestionKind;
  text: string;
  choices?: string[];
  /** How many people answered this question. */
  total: number;
  /** True when fewer than the threshold answered it, so its answers stay hidden. */
  hidden: boolean;
  counts?: number[];
  answers?: string[];
}

export type Results =
  | { locked: true; count: number; threshold: number; open: boolean }
  | { locked: false; count: number; threshold: number; questions: QuestionResult[] };

export interface NewSurveyInput {
  title: string;
  org: string;
  intro?: string;
  threshold?: number;
  questions: { kind: QuestionKind; text: string; choices?: string[]; optional?: boolean }[];
}
