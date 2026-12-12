import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { AuthView } from './components/AuthView';
import { DashboardShell } from './components/DashboardShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingView } from './components/OnboardingView';
import { PermissionOnboardingView } from './components/PermissionOnboardingView';
import { PermissionPromptModal } from './components/PermissionPromptModal';
import { VerifyEmailView } from './components/VerifyEmailView';
import { WelcomeView } from './components/WelcomeView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PermissionProvider } from './context/PermissionContext';

function getOnboardingDoneKey(uid: string) {
  return `pulse_perm_onboarding_done_${uid}`;
}

function PulseRouter() {
  const { firebaseUser, authReady, profile, profileLoaded } = useAuth();
  const [unauthScreen, setUnauthScreen] = useState<'welcome' | 'auth'>('welcome');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [permOnboardingDone, setPermOnboardingDone] = useState(true);

  useEffect(() => {
    if (!profile?.uid) {
      setPermOnboardingDone(true);
      return;
    }
    try {
      const done = localStorage.getItem(getOnboardingDoneKey(profile.uid)) === '1';
      setPermOnboardingDone(done);
    } catch {
      setPermOnboardingDone(true);
    }
  }, [profile?.uid]);

  const completePermissionOnboarding = () => {
    if (profile?.uid) {
      try {
        localStorage.setItem(getOnboardingDoneKey(profile.uid), '1');
      } catch {
        // Ignore storage errors
      }
    }
    setPermOnboardingDone(true);
  };

  const reopenPermissionOnboarding = () => {
    setPermOnboardingDone(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text-secondary)] flex items-center justify-center gap-3 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--p-accent-text)]" />
        <span>Initializing PULSE...</span>
      </div>
    );
  }

  if (!firebaseUser) {
    if (unauthScreen === 'auth') {
      return (
        <AuthView
          initialMode={authMode}
          onBack={() => setUnauthScreen('welcome')}
        />
      );
    }
    return (
      <WelcomeView
        onGetStarted={(mode) => {
          setAuthMode(mode);
          setUnauthScreen('auth');
        }}
      />
    );
  }

  if (!firebaseUser.emailVerified) {
    return <VerifyEmailView />;
  }

  if (!profileLoaded) {
    return (
      <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text-secondary)] flex items-center justify-center gap-3 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--p-accent-text)]" />
        <span>Loading your profile...</span>
      </div>
    );
  }

  if (!profile) {
    return <OnboardingView />;
  }

  if (!permOnboardingDone) {
    return (
      <PermissionOnboardingView
        userName={profile.displayName}
        onComplete={completePermissionOnboarding}
      />
    );
  }

  return <DashboardShell onOpenPermissionSetup={reopenPermissionOnboarding} />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <PermissionProvider>
            <PulseRouter />
            <PermissionPromptModal />
          </PermissionProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
