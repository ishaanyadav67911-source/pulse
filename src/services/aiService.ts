export type AiAssistAction =
  | 'suggest_replies'
  | 'rewrite'
  | 'grammar'
  | 'translate'
  | 'explain'
  | 'summarize'
  | 'action_items'
  | 'draft_poll';

export interface AiServiceError extends Error {
  code?: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string } & T;
  if (!res.ok) {
    const err = new Error(data.error || 'AI request failed.') as AiServiceError;
    err.code = data.code;
    throw err;
  }
  return data;
}

export async function getAiHealth(): Promise<{ ok: boolean; aiConfigured: boolean; model: string }> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    return { ok: false, aiConfigured: false, model: 'gemini-4-hydrogen' };
  }
  return res.json() as Promise<{ ok: boolean; aiConfigured: boolean; model: string }>;
}

export async function callConversationAi(params: {
  action: AiAssistAction;
  text?: string;
  targetLanguage?: string;
  tone?: string;
  conversationTitle?: string;
  messages?: Array<{ sender: string; text: string }>;
}) {
  return postJson<{
    result?: string;
    suggestions?: string[];
    poll?: { question: string; options: string[] };
  }>('/api/ai/assist', params);
}

export async function callPersonalAi(params: {
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  mode?: 'chat' | 'extract_task';
}) {
  return postJson<{
    reply?: string;
    task?: { title: string; dueLabel: string };
  }>('/api/ai/personal', params);
}

export async function callAiConversationSearch(params: {
  query: string;
  snippets: Array<{ conversationId: string; title: string; sender: string; text: string }>;
}) {
  return postJson<{
    answer: string;
    matches: Array<{ conversationId: string; title: string; sender: string; text: string }>;
  }>('/api/ai/search', params);
}
