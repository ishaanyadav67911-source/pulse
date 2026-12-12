import { useState } from 'react';
import {
  ArrowRight,
  CheckCheck,
  Fingerprint,
  Lock,
  MessageSquare,
  Mic,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import heroImage from '../assets/images/hero_pulse_signal_1794577537353.jpg';
import { PulseLogo } from './PulseLogo';
import { SetupGuideModal } from './SetupGuideModal';

interface WelcomeViewProps {
  onGetStarted: (mode: 'signin' | 'signup') => void;
}

export function WelcomeView({ onGetStarted }: WelcomeViewProps) {
  const [imgError, setImgError] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text)] flex flex-col relative overflow-x-clip">
      {/* Subtle architectural radial sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[540px]"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% -10%, rgba(102, 88, 246, 0.14), transparent 72%)',
        }}
      />

      {/* Sticky 1-Row Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--p-border)] bg-[var(--p-bg)]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <a
            href="#top"
            className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] rounded-xl"
          >
            <PulseLogo size="sm" showWordmark />
          </a>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[var(--p-muted)]">
            <a
              href="#capabilities"
              className="hover:text-[var(--p-text)] transition-colors whitespace-nowrap shrink-0"
            >
              Messaging
            </a>
            <a
              href="#calling"
              className="hover:text-[var(--p-text)] transition-colors whitespace-nowrap shrink-0"
            >
              Calls &amp; Spaces
            </a>
            <a
              href="#security"
              className="hover:text-[var(--p-text)] transition-colors whitespace-nowrap shrink-0"
            >
              Identity &amp; Security
            </a>
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="hover:text-[var(--p-text)] transition-colors whitespace-nowrap shrink-0"
            >
              Spark Setup
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onGetStarted('signin')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--p-text-secondary)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              className="p-btn-primary min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 relative z-10">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
              <p className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] font-medium text-[var(--p-signal)]">
                Real-Time Messaging · P2P WebRTC · Web Crypto
              </p>

              <h1
                className="font-display font-bold tracking-[-0.03em] text-[var(--p-text)] leading-[1.06]"
                style={{ fontSize: 'clamp(2.25rem, 4.3vw, 3.8rem)', textWrap: 'balance' }}
              >
                Human connection engineered with calm precision.
              </h1>

              <p className="text-base sm:text-[17px] text-[var(--p-text-secondary)] leading-relaxed max-w-xl">
                Direct and group conversations, permanent{' '}
                <span className="font-mono-tabular text-[var(--p-text)] font-medium">
                  PLS-XXXX-XXXX
                </span>{' '}
                discovery, optional client-side AES-GCM encryption, voice notes, and WebRTC calls in
                one cohesive workspace built for Firebase Spark.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={() => onGetStarted('signup')}
                  className="p-btn-primary min-h-[48px] inline-flex items-center gap-2.5 px-6 py-3 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
                >
                  Create your PULSE ID
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onGetStarted('signin')}
                  className="p-btn-secondary min-h-[48px] px-5 py-3 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
                >
                  Sign in to existing account
                </button>
              </div>

              <div className="pt-4 border-t border-[var(--p-border)] grid grid-cols-3 gap-4 max-w-lg">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-[var(--p-muted)]">Identity</p>
                  <p className="text-xs font-semibold text-[var(--p-text)] mt-1">
                    Permanent PULSE ID
                  </p>
                </div>
                <div className="border-l border-[var(--p-border)] pl-4">
                  <p className="text-[11px] uppercase tracking-wider text-[var(--p-muted)]">Encryption</p>
                  <p className="text-xs font-semibold text-[var(--p-text)] mt-1">
                    ECDH P-256 + AES
                  </p>
                </div>
                <div className="border-l border-[var(--p-border)] pl-4">
                  <p className="text-[11px] uppercase tracking-wider text-[var(--p-muted)]">Plan</p>
                  <p className="text-xs font-semibold text-[var(--p-text)] mt-1">
                    100% Spark Free
                  </p>
                </div>
              </div>
            </div>

            {/* Product Preview Frame over Editorial Artwork */}
            <div className="lg:col-span-6">
              <div className="relative w-full rounded-[22px] overflow-hidden border border-[var(--p-border-strong)] bg-[#090B11] shadow-[var(--p-shadow-lg)] min-h-[380px] lg:min-h-[460px] flex flex-col justify-between">
                {!imgError ? (
                  <img
                    src={heroImage}
                    alt="Dark obsidian smoked glass sculpture refracting violet and cyan light waves"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="absolute inset-0 w-full h-full object-cover opacity-85"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#12162A] via-[#080A11] to-[#0B1726]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#06070B] via-[#06070B]/45 to-[#06070B]/25 pointer-events-none" />

                {/* Top Live Session Bar inside Preview */}
                <div className="relative z-10 p-5 flex items-center justify-between">
                  <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-black/55 backdrop-blur-md border border-white/12 text-xs text-white">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="font-medium">Direct Channel</span>
                    <span className="text-white/40">·</span>
                    <span className="font-mono-tabular text-[11px] text-cyan-300">
                      AES-GCM-256
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md border border-white/10 font-mono-tabular text-[11px] text-zinc-300">
                    PLS-8472-1936
                  </span>
                </div>

                {/* Tactile Conversation Preview Vignette */}
                <div className="relative z-10 p-5 sm:p-6 space-y-3 mt-auto">
                  <div className="max-w-[82%] rounded-2xl rounded-bl-md bg-[#111522]/90 backdrop-blur-xl border border-white/12 px-4 py-3 text-xs sm:text-sm text-zinc-100 shadow-lg">
                    <p>
                      Pre-call preview looks crisp — switching to workspace chat and sharing the
                      design clip now.
                    </p>
                    <p className="font-mono-tabular text-[10px] text-zinc-400 mt-1.5">14:22</p>
                  </div>

                  <div className="ml-auto max-w-[82%] rounded-2xl rounded-br-md bg-gradient-to-br from-[#6658F6] to-[#4A3CE0] px-4 py-3 text-xs sm:text-sm text-white shadow-lg border border-white/15">
                    <div className="flex items-center gap-2.5">
                      <span className="h-7 w-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                        <Mic className="w-3.5 h-3.5" />
                      </span>
                      <div className="flex-1 min-w-[140px] space-y-1">
                        <div className="h-1.5 rounded-full bg-white/25 overflow-hidden">
                          <div className="h-full w-3/5 bg-cyan-300 rounded-full" />
                        </div>
                        <div className="flex justify-between font-mono-tabular text-[10px] text-white/80">
                          <span>Voice note</span>
                          <span>0:14</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1 mt-1.5 font-mono-tabular text-[10px] text-white/80">
                      <span>14:23</span>
                      <CheckCheck className="w-3.5 h-3.5 text-cyan-300" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric Capability Architecture */}
        <section
          id="capabilities"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20 border-t border-[var(--p-border)]"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl space-y-2.5">
              <p className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[var(--p-accent-text)] font-medium">
                Architecture
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--p-text)]">
                Built for speed, privacy, and zero-surprise operation.
              </h2>
            </div>
            <p className="text-sm text-[var(--p-muted)] max-w-md">
              Every screen connects directly to live Cloud Firestore listeners with strict schema
              rules and consent-first device access.
            </p>
          </div>

          <div className="grid md:grid-cols-12 gap-4">
            <article className="md:col-span-7 p-card rounded-2xl p-7 flex flex-col justify-between gap-6">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--p-accent-text)] font-medium">
                  Messaging Engine
                </span>
                <div className="h-9 w-9 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)]">
                  <MessageSquare className="w-4 h-4" />
                </div>
              </div>
              <div className="space-y-2.5">
                <h3 className="font-display text-xl font-semibold text-[var(--p-text)]">
                  Real-Time Direct &amp; Group Threads with Voice, Video &amp; Stickers
                </h3>
                <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">
                  Quote replies, run live polls, record voice notes, shoot instant in-app camera
                  clips, browse sticker packs, or enable browser Web Crypto end-to-end encryption.
                </p>
              </div>
            </article>

            <article
              id="calling"
              className="md:col-span-5 p-card rounded-2xl p-7 flex flex-col justify-between gap-6"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--p-signal)] font-medium">
                  WebRTC Calling
                </span>
                <div className="h-9 w-9 rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] flex items-center justify-center text-[var(--p-signal)]">
                  <Video className="w-4 h-4" />
                </div>
              </div>
              <div className="space-y-2.5">
                <h3 className="font-display text-xl font-semibold text-[var(--p-text)]">
                  Pre-Call Camera &amp; Mic Check
                </h3>
                <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">
                  Verify framing, switch cameras cleanly across mobile and desktop, and fall back to
                  voice-only anytime.
                </p>
              </div>
            </article>

            <article
              id="security"
              className="md:col-span-4 p-card rounded-2xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--p-muted)] font-medium">
                  Identity
                </span>
                <Fingerprint className="w-4 h-4 text-[var(--p-signal)]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">
                  Atomic PULSE ID Isolation
                </h3>
                <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">
                  Every member receives a permanent PLS-XXXX-XXXX ID while emails and private
                  numbers remain hidden from directory search.
                </p>
              </div>
            </article>

            <article className="md:col-span-4 p-card rounded-2xl p-6 flex flex-col justify-between gap-5">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--p-muted)] font-medium">
                  Spaces
                </span>
                <Users className="w-4 h-4 text-[var(--p-accent-text)]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">
                  Communities, Groups &amp; Requests
                </h3>
                <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">
                  Approve incoming message requests before conversations open and organize topic
                  channels with role-based permissions.
                </p>
              </div>
            </article>

            <article className="md:col-span-4 p-card rounded-2xl p-6 flex flex-col justify-between gap-5">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--p-muted)] font-medium">
                  Zero Cost
                </span>
                <Lock className="w-4 h-4 text-[var(--p-success)]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">
                  100% Spark Plan Native
                </h3>
                <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">
                  Runs strictly on Firebase Spark free tier using bounded inline attachments, atomic
                  batches, and on-device Web APIs.
                </p>
              </div>
            </article>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--p-border)] py-8 relative z-10">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--p-muted)]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--p-signal)]" />
            <span>PULSE Communication Platform · Built for Firebase Spark</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="hover:text-[var(--p-text)] transition-colors"
            >
              Setup Instructions
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('signin')}
              className="hover:text-[var(--p-text)] transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              className="hover:text-[var(--p-text)] transition-colors"
            >
              Create Account
            </button>
          </div>
        </div>
      </footer>

      <SetupGuideModal open={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}
