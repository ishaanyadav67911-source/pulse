import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_TEXT = 'gemini-4-hydrogen';

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyAiError(error: unknown): { status: number; code: string; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message:
        'Free Gemini API quota is temporarily exhausted. Core messaging remains active; please retry shortly.',
    };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message:
        'Gemini API key is missing or invalid in Settings > Secrets. AI features are paused while messaging works normally.',
    };
  }
  return {
    status: 500,
    code: 'AI_ERROR',
    message: raw || 'Unable to reach Gemini AI right now.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const ai = createAiClient();
    res.json({
      ok: true,
      aiConfigured: Boolean(ai),
      model: MODEL_TEXT,
    });
  });

  // Conversation Assistant: suggest replies, rewrite, grammar, translate, explain, summarize, action items, draft poll
  app.post('/api/ai/assist', async (req, res) => {
    const ai = createAiClient();
    if (!ai) {
      res.status(503).json({
        code: 'NOT_CONFIGURED',
        error:
          'GEMINI_API_KEY is not configured in Settings > Secrets. Core PULSE messaging continues to work without AI.',
      });
      return;
    }

    const {
      action,
      text = '',
      targetLanguage = 'English',
      tone = 'professional',
      messages = [],
      conversationTitle = 'Conversation',
    } = req.body as {
      action?: string;
      text?: string;
      targetLanguage?: string;
      tone?: string;
      messages?: Array<{ sender: string; text: string }>;
      conversationTitle?: string;
    };

    const transcript = (Array.isArray(messages) ? messages : [])
      .slice(-40)
      .map((m) => `${String(m.sender || 'User').slice(0, 40)}: ${String(m.text || '').slice(0, 500)}`)
      .join('\n');

    try {
      if (action === 'suggest_replies') {
        const response = await ai.models.generateContent({
          model: MODEL_TEXT,
          contents: `Conversation (${conversationTitle}):\n${transcript}\n\nGenerate 3 concise, natural reply options.`,
          config: {
            systemInstruction:
              'You are PULSE Assistant. Return strictly a JSON array of 3 short natural reply strings (under 140 characters each).',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '[]').trim()) as string[];
        res.json({ suggestions: Array.isArray(parsed) ? parsed.slice(0, 3) : [] });
        return;
      }

      if (action === 'draft_poll') {
        const response = await ai.models.generateContent({
          model: MODEL_TEXT,
          contents: `Recent group discussion (${conversationTitle}):\n${transcript}\n\nOptional topic hint: ${String(text).slice(0, 200)}`,
          config: {
            systemInstruction:
              'Create one crisp, relevant poll based on the discussion with a clear question (max 120 chars) and 2 to 4 short options (max 50 chars each).',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['question', 'options'],
            },
          },
        });
        const poll = JSON.parse((response.text ?? '{}').trim()) as {
          question?: string;
          options?: string[];
        };
        res.json({
          poll: {
            question: String(poll.question || 'Quick decision').slice(0, 140),
            options: (Array.isArray(poll.options) ? poll.options : ['Yes', 'No'])
              .slice(0, 4)
              .map((o) => String(o).slice(0, 60)),
          },
        });
        return;
      }

      let prompt = '';
      let systemInstruction =
        'You are PULSE AI Assistant inside a secure messaging app. Be concise, accurate, and directly useful. Never invent facts not present in the context.';

      switch (action) {
        case 'rewrite':
          prompt = `Rewrite the following draft message in a ${tone} tone while preserving its meaning. Return only the rewritten message text:\n\n${String(text).slice(0, 2000)}`;
          break;
        case 'grammar':
          prompt = `Fix spelling, punctuation, and grammar in this message without changing its voice. Return only the corrected text:\n\n${String(text).slice(0, 2000)}`;
          break;
        case 'translate':
          prompt = `Translate the following message accurately into ${String(targetLanguage).slice(0, 40)}. Return only the translation:\n\n${String(text).slice(0, 2000)}`;
          break;
        case 'explain':
          prompt = `Explain what this message means clearly in 2-4 sentences:\n\n${String(text).slice(0, 2000)}`;
          break;
        case 'summarize':
          prompt = `Summarize this conversation (${conversationTitle}) into key takeaways and open questions in under 150 words:\n\n${transcript}`;
          break;
        case 'action_items':
          prompt = `Extract concrete action items, owners (if mentioned), and decisions from this conversation (${conversationTitle}) as clean bullet points:\n\n${transcript}`;
          break;
        default:
          res.status(400).json({ error: 'Unsupported AI assist action.' });
          return;
      }

      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: prompt,
        config: { systemInstruction },
      });

      res.json({ result: (response.text ?? '').trim() });
    } catch (err) {
      const classified = classifyAiError(err);
      res.status(classified.status).json({ code: classified.code, error: classified.message });
    }
  });

  // Personal AI Assistant (Q&A, drafting, task/reminder extraction)
  app.post('/api/ai/personal', async (req, res) => {
    const ai = createAiClient();
    if (!ai) {
      res.status(503).json({
        code: 'NOT_CONFIGURED',
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const { prompt = '', history = [], mode = 'chat' } = req.body as {
      prompt?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      mode?: 'chat' | 'extract_task';
    };

    try {
      if (mode === 'extract_task') {
        const response = await ai.models.generateContent({
          model: MODEL_TEXT,
          contents: `Turn this note or message into a structured reminder/task:\n\n${String(prompt).slice(0, 1500)}`,
          config: {
            systemInstruction:
              'Extract a concise task title (max 80 chars) and optional due note (max 60 chars, e.g., "Tomorrow 9 AM" or "None").',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                dueLabel: { type: Type.STRING },
              },
              required: ['title', 'dueLabel'],
            },
          },
        });
        const task = JSON.parse((response.text ?? '{}').trim()) as {
          title?: string;
          dueLabel?: string;
        };
        res.json({
          task: {
            title: String(task.title || 'Follow up').slice(0, 80),
            dueLabel: String(task.dueLabel || '').slice(0, 60),
          },
        });
        return;
      }

      const contextLines = (Array.isArray(history) ? history : [])
        .slice(-8)
        .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${String(h.text).slice(0, 600)}`)
        .join('\n');

      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: contextLines
          ? `${contextLines}\nUser: ${String(prompt).slice(0, 2000)}`
          : String(prompt).slice(0, 2000),
        config: {
          systemInstruction:
            'You are PULSE Personal AI, an organized, concise assistant helping users draft messages, plan tasks, and answer questions clearly.',
        },
      });

      res.json({ reply: (response.text ?? '').trim() });
    } catch (err) {
      const classified = classifyAiError(err);
      res.status(classified.status).json({ code: classified.code, error: classified.message });
    }
  });

  // Permission-scoped AI Search across messages already authorized & loaded for the current user
  app.post('/api/ai/search', async (req, res) => {
    const ai = createAiClient();
    if (!ai) {
      res.status(503).json({
        code: 'NOT_CONFIGURED',
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const { query = '', snippets = [] } = req.body as {
      query?: string;
      snippets?: Array<{ conversationId: string; title: string; sender: string; text: string }>;
    };

    if (!query.trim() || !Array.isArray(snippets) || snippets.length === 0) {
      res.json({ answer: 'No matching authorized messages found.', matches: [] });
      return;
    }

    const formatted = snippets
      .slice(0, 60)
      .map(
        (s, idx) =>
          `[${idx}] (${String(s.title).slice(0, 40)}) ${String(s.sender).slice(0, 30)}: ${String(s.text).slice(0, 300)}`
      )
      .join('\n');

    try {
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `User question: ${String(query).slice(0, 300)}\n\nAuthorized conversation snippets:\n${formatted}`,
        config: {
          systemInstruction:
            'Answer the user search query strictly from the provided authorized snippets. Return JSON with a concise answer and array of matching snippet indices (max 5).',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING },
              matchedIndices: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
            },
            required: ['answer', 'matchedIndices'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        answer?: string;
        matchedIndices?: number[];
      };
      const matches = (Array.isArray(parsed.matchedIndices) ? parsed.matchedIndices : [])
        .filter((i) => Number.isInteger(i) && i >= 0 && i < snippets.length)
        .slice(0, 5)
        .map((i) => snippets[i]);

      res.json({
        answer: String(parsed.answer || 'No clear match found.').slice(0, 500),
        matches,
      });
    } catch (err) {
      const classified = classifyAiError(err);
      res.status(classified.status).json({ code: classified.code, error: classified.message });
    }
  });

  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const appUrl = process.env.APP_URL?.trim() || '';
    const isHostedHttps = appUrl.startsWith('https://');
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {
          server: httpServer,
          ...(isHostedHttps ? { clientPort: 443 } : {}),
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PULSE server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
