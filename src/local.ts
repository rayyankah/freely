import type { Answer, Reply } from '../shared/types.js';

/** A draft answer, kept only in this tab until it is sent. */
export interface Draft {
  text?: string;
  choice?: number;
  /** Shown to the respondent only. It is never sent: see shared/types.ts. */
  how?: 'signed' | 'sample' | 'typed';
  confirmed?: boolean;
  segmentIds?: string[];
}

const draftKey = (id: string) => `freely:draft:${id}`;

function read<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(storage: Storage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the page still works, a reload just loses the draft */
  }
}

export const drafts = {
  get: (surveyId: string) => read<Record<string, Draft>>(sessionStorage, draftKey(surveyId), {}),
  set: (surveyId: string, all: Record<string, Draft>) => write(sessionStorage, draftKey(surveyId), all),
  clear: (surveyId: string) => sessionStorage.removeItem(draftKey(surveyId)),
};

export const passcode = {
  get: () => sessionStorage.getItem('freely:passcode') ?? '',
  set: (v: string) => sessionStorage.setItem('freely:passcode', v),
};

/** Whether the person has read, in this tab, who gets their video. Asked before the camera is first used. */
export const cameraNotice = {
  seen: () => sessionStorage.getItem('freely:camera') === 'agreed',
  accept: () => sessionStorage.setItem('freely:camera', 'agreed'),
};

/** Answers this browser sent to the sample survey, so its results page can include them. */
export const sampleSent = {
  get: () => read<Answer[][]>(localStorage, 'freely:sample-sent', []),
  add: (answers: Answer[]) => write(localStorage, 'freely:sample-sent', [...sampleSent.get(), answers].slice(-20)),
  clear: () => localStorage.removeItem('freely:sample-sent'),
};

export interface MadeSurvey {
  id: string;
  title: string;
  ownerKey: string;
}

/** The reply a visitor writes as the sample's library. It stays in this browser. */
export const sampleReply = {
  get: () => read<Reply | null>(localStorage, 'freely:sample-reply', null),
  set: (reply: Reply) => write(localStorage, 'freely:sample-reply', reply),
};

/** A half-written survey, so a reload does not lose it. */
export const newSurvey = {
  get: <T>(fallback: T) => read<T>(sessionStorage, 'freely:new', fallback),
  set: (value: unknown) => write(sessionStorage, 'freely:new', value),
  clear: () => sessionStorage.removeItem('freely:new'),
};

/** Surveys made in this browser, with their owner keys. The keys never leave this browser except to open results. */
export const mine = {
  list: () => read<MadeSurvey[]>(localStorage, 'freely:mine', []),
  add: (s: MadeSurvey) => write(localStorage, 'freely:mine', [s, ...mine.list().filter((x) => x.id !== s.id)].slice(0, 20)),
  key: (id: string) => mine.list().find((x) => x.id === id)?.ownerKey,
};

/** Replies this browser has seen, so the survey page can say "new". */
export const seenReply = {
  get: (id: string) => localStorage.getItem(`freely:reply:${id}`) ?? '',
  set: (id: string, text: string) => localStorage.setItem(`freely:reply:${id}`, text),
};
