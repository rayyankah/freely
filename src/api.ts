import type { Answer, NewSurveyInput, PublicSurvey, Reply, Results } from '../shared/types.js';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function req<T>(method: string, path: string, body?: unknown, ownerKey?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(ownerKey ? { 'x-owner-key': ownerKey } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline', 'Freely could not reach its server. Check your connection and try again. Nothing you have entered is lost.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } } & T;
  if (!res.ok) throw new ApiError(res.status, data.error?.code ?? 'error', data.error?.message ?? 'Something went wrong. Please try again.');
  return data;
}

export interface LiveTicket {
  clientSecret: string;
  expiresAt: number;
  iceServers: RTCIceServer[];
  handsFree: boolean;
  continuous: boolean;
}

export const api = {
  health: () => req<{ ok: boolean; signSpeak: boolean; store: string; model: string; passcode: boolean }>('GET', 'health'),
  survey: (id: string) => req<PublicSurvey>('GET', `surveys/${encodeURIComponent(id)}`),
  create: (input: NewSurveyInput) => req<{ survey: PublicSurvey; ownerKey: string }>('POST', 'surveys', input),
  respond: (id: string, answers: Answer[]) => req<{ stored: Answer[]; kept: boolean; count?: number }>('POST', `surveys/${encodeURIComponent(id)}/responses`, { answers }),
  results: (id: string, key?: string) => req<Results & { madeUp?: boolean }>('GET', `surveys/${encodeURIComponent(id)}/results`, undefined, key),
  owner: (id: string, key: string) => req<PublicSurvey & { count: number }>('GET', `surveys/${encodeURIComponent(id)}/owner`, undefined, key),
  close: (id: string, key: string, open = false) => req<PublicSurvey>('POST', `surveys/${encodeURIComponent(id)}/close`, { open }, key),
  reply: (id: string, key: string, text: string) => req<Reply>('POST', `surveys/${encodeURIComponent(id)}/reply`, { text }, key),
  signQuestions: (id: string, key: string) => req<PublicSurvey>('POST', `surveys/${encodeURIComponent(id)}/asl`, {}, key),
  call: (surveyId: string, mode: 'camera' | 'sample', handsFree: boolean, passcode?: string) =>
    req<LiveTicket>('POST', 'call', { surveyId, mode, handsFree, passcode }),
  feedback: (segmentIds: string[], rating: 'good' | 'bad', correction?: string) => req<{ sent: number }>('POST', 'feedback', { segmentIds, rating, correction }),
  sign: (text: string, surveyId: string, key?: string) => req<{ generationId: string; status: string }>('POST', 'sign', { text, surveyId }, key),
  signStatus: (generationId: string) => req<{ status: string; url?: string; error?: string }>('GET', `sign/${encodeURIComponent(generationId)}`),
};
