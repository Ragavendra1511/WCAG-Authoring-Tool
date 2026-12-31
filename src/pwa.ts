import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaState {
  canPrompt: boolean;
  isInstalled: boolean;
  isIos: boolean;
  isOnline: boolean;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function checkIsInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  );
}

function checkIsIos(): boolean {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

let currentState: PwaState = {
  canPrompt: false,
  isInstalled: checkIsInstalled(),
  isIos: checkIsIos(),
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true
};

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function setState(patch: Partial<PwaState>) {
  currentState = { ...currentState, ...patch };
  notify();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    setState({ canPrompt: true });
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    setState({ canPrompt: false, isInstalled: true });
  });

  window.addEventListener('online', () => setState({ isOnline: true }));
  window.addEventListener('offline', () => setState({ isOnline: false }));
}

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'manual'> {
  if (!deferredPrompt) {
    return 'manual';
  }
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  setState({ canPrompt: false });
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  if (choice.outcome === 'accepted') {
    setState({ isInstalled: true });
  }
  return choice.outcome;
}

export function usePwaState(): PwaState {
  const [state, setLocalState] = useState<PwaState>(currentState);

  useEffect(() => {
    const sync = () => setLocalState(currentState);
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return state;
}
