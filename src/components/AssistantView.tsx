import React, { useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import {
  Bot,
  CheckCircle2,
  Circle,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import {
  callAiConversationSearch,
  callPersonalAi,
  getAiHealth,
} from '../services/aiService';
import {
  createPersonalTask,
  deletePersonalTask,
  togglePersonalTask,
} from '../services/pulseService';
import { Message } from '../types/pulse';

interface AssistantViewProps {
  onOpenConversation: (conversationId: string) => void;
}

export function AssistantView({ onOpenConversation }: AssistantViewProps) {
  const { profile, conversations, tasks } = useAuth();
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState('gemini-4-hydrogen');

  const [chatHistory, setChatHistory] = useState<
    Array<{ role: 'user' | 'assistant'; text: string }>
  >([]);
  const [prompt, setPrompt] = useState('');
  const [asking, setAsking] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchingAi, setSearchingAi] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    answer: string;
    matches: Array<{ conversationId: string; title: string; sender: string; text: string }>;
  } | null>(null);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getAiHealth()
      .then((h) => {
        setAiAvailable(h.aiConfigured);
        setModelName(h.model);
      })
      .catch(() => setAiAvailable(false));
  }, []);

  if (!profile) return null;

  const handleSendPersonalAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || asking) return;
    const text = prompt.trim();
    setPrompt('');
    setError(null);
    const nextHistory = [...chatHistory, { role: 'user' as const, text }];
    setChatHistory(nextHistory);
    setAsking(true);
    try {
      const res = await callPersonalAi({
        prompt: text,
        history: chatHistory.slice(-8),
        mode: 'chat',
      });
      setChatHistory([...nextHistory, { role: 'assistant', text: res.reply || 'Done.' }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setAsking(false);
    }
  };

  const handleAiSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || searchingAi) return;
    setSearchingAi(true);
    setError(null);
    setSearchResult(null);
    try {
      // Strictly scope snippets to conversations the signed-in user belongs to
      const snippets: Array<{ conversationId: string; title: string; sender: string; text: string }> =
        [];
      const targetConvs = conversations.slice(0, 8);
      await Promise.all(
        targetConvs.map(async (conv) => {
          const snap = await getDocs(
            query(
              collection(db, 'conversations', conv.conversationId, 'messages'),
              orderBy('createdAt', 'desc'),
              limit(12)
            )
          );
          snap.docs.forEach((d) => {
            const m = d.data() as Message;
            if (!m.isDeleted && m.kind !== 'encrypted' && m.text) {
              snippets.push({
                conversationId: conv.conversationId,
                title: conv.title,
                sender: m.senderName,
                text: m.text.slice(0, 260),
              });
            }
          });
        })
      );

      if (snippets.length === 0) {
        setSearchResult({
          answer: 'No non-encrypted message history found in your conversations yet.',
          matches: [],
        });
        return;
      }

      const res = await callAiConversationSearch({
        query: searchQuery.trim(),
        snippets: snippets.slice(0, 40),
      });
      setSearchResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI search failed.');
    } finally {
      setSearchingAi(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setError(null);
    try {
      await createPersonalTask({
        userId: profile.uid,
        title: newTaskTitle.trim(),
      });
      setNewTaskTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task.');
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)] p-6 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--p-border)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)]">
              PULSE AI Workspace
            </h1>
            <p className="text-sm text-[var(--p-muted)] mt-1">
              Personal Gemini assistant, permission-scoped conversation search, and saved action items.
            </p>
          </div>
          <span className="text-xs font-mono-tabular text-[var(--p-muted)]">
            {aiAvailable === false
              ? 'Server GEMINI_API_KEY missing'
              : `Model: ${modelName}`}
          </span>
        </div>

        {error && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3.5 text-xs text-[var(--p-danger)]">
            {error}
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Personal AI Assistant Chat */}
          <section className="lg:col-span-2 rounded-2xl p-card flex flex-col h-[520px] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--p-border)] flex items-center gap-2">
              <Bot className="w-4 h-4 text-[var(--p-signal)]" />
              <h2 className="font-display text-base font-semibold text-[var(--p-text)]">
                Personal AI Assistant
              </h2>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 p-chat-canvas">
              {chatHistory.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
                  <Sparkles className="w-8 h-8 text-[var(--p-accent-text)]" />
                  <p className="text-sm font-medium text-[var(--p-text)]">
                    Ask a question, draft an announcement, or plan next steps
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 max-w-md">
                    {[
                      'Draft a friendly team kickoff message',
                      'Give me 3 polite ways to reschedule a meeting',
                      'Help me summarize key takeaways cleanly',
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setPrompt(sample)}
                        className="px-3 py-1.5 rounded-xl p-btn-secondary text-xs"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                chatHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className={`flex ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                        item.role === 'user' ? 'p-bubble-out' : 'p-bubble-in'
                      }`}
                    >
                      {item.text}
                    </div>
                  </div>
                ))
              )}
              {asking && (
                <div className="flex items-center gap-2 text-xs text-[var(--p-muted)]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--p-signal)]" />
                  Generating reply...
                </div>
              )}
            </div>

            <form
              onSubmit={handleSendPersonalAi}
              className="p-4 border-t border-[var(--p-border)] bg-[var(--p-panel)] flex items-center gap-2"
            >
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask PULSE AI anything..."
                className="flex-1 px-4 py-2.5 rounded-xl p-input text-sm"
              />
              <button
                type="submit"
                disabled={!prompt.trim() || asking}
                aria-label="Send prompt"
                className="px-4 py-2.5 rounded-xl p-btn-primary disabled:opacity-45 text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </section>

          {/* Right Column: Tasks + AI Conversation Search */}
          <div className="space-y-6">
            {/* AI Search across authorized chats */}
            <section className="rounded-2xl p-card p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[var(--p-signal)]" />
                <h2 className="font-display text-sm font-semibold text-[var(--p-text)]">
                  AI Chat Search
                </h2>
              </div>
              <p className="text-[11px] text-[var(--p-muted)]">
                Searches only recent non-encrypted messages in conversations you belong to.
              </p>
              <form onSubmit={handleAiSearch} className="flex gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="e.g., deadline or meeting link"
                  className="flex-1 px-3 py-2 rounded-xl p-input text-xs"
                />
                <button
                  type="submit"
                  disabled={!searchQuery.trim() || searchingAi}
                  className="px-3.5 py-2 rounded-xl p-btn-primary disabled:opacity-45 text-xs font-semibold"
                >
                  {searchingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Ask'}
                </button>
              </form>

              {searchResult && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-[var(--p-text-secondary)] leading-relaxed bg-[var(--p-surface)] border border-[var(--p-border)] rounded-xl p-3">
                    {searchResult.answer}
                  </p>
                  {searchResult.matches.map((m, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onOpenConversation(m.conversationId)}
                      className="w-full text-left p-2.5 rounded-xl bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border)] space-y-0.5 transition-colors"
                    >
                      <p className="text-[11px] font-semibold text-[var(--p-signal)] truncate">
                        {m.title} · {m.sender}
                      </p>
                      <p className="text-xs text-[var(--p-text-secondary)] line-clamp-2">{m.text}</p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Personal Tasks & Reminders */}
            <section className="rounded-2xl p-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-[var(--p-text)]">
                  Tasks &amp; Reminders ({tasks.length})
                </h2>
              </div>

              <form onSubmit={handleAddTask} className="flex gap-2">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Add reminder..."
                  maxLength={120}
                  className="flex-1 px-3 py-2 rounded-xl p-input text-xs"
                />
                <button
                  type="submit"
                  disabled={!newTaskTitle.trim()}
                  aria-label="Add task"
                  className="px-3 py-2 rounded-xl p-btn-primary disabled:opacity-45 text-xs"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {tasks.length === 0 ? (
                  <p className="text-xs text-[var(--p-muted)] py-2">
                    Save any chat message as a task or add one manually above.
                  </p>
                ) : (
                  tasks.map((t) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] flex items-start justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => void togglePersonalTask(profile.uid, t.id, t.completed)}
                        className="flex items-start gap-2 text-left min-w-0 flex-1"
                      >
                        {t.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-[var(--p-success)] shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-4 h-4 text-[var(--p-muted)] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p
                            className={`text-xs ${
                              t.completed ? 'line-through text-[var(--p-muted)]' : 'text-[var(--p-text)]'
                            }`}
                          >
                            {t.title}
                          </p>
                          {t.dueLabel && (
                            <p className="text-[10px] text-[var(--p-signal)] mt-0.5">{t.dueLabel}</p>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deletePersonalTask(profile.uid, t.id)}
                        aria-label="Delete task"
                        className="p-1 text-[var(--p-muted)] hover:text-[var(--p-danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
