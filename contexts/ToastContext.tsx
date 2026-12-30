import type React from 'react';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Toast, type ToastKind } from '@/components/ui/Toast';

export interface ToastOptions {
  /** `success` (the default), `error` or `info`: picks the icon and how long the message stays */
  kind?: ToastKind;
  /** Milliseconds; leave it out to use the kind's own time */
  duration?: number;
  /** The message names a person: it stays out of the screen recordings */
  masked?: boolean;
}

interface ToastContextType {
  showToast: (message: string, options?: ToastOptions) => void;
  hideToast: () => void;
}

interface Shown {
  id: number;
  message: string;
  kind: ToastKind;
  duration?: number;
  masked?: boolean;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

/**
 * The app's one toast: `useToast().showToast('Copied')`, or
 * `showToast(message, { kind: 'error' })` for a failure. A new message replaces the one on screen.
 * See `components/ui/Toast.tsx` for what a toast is for and how it looks.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null);

  const showToast = useCallback((message: string, options?: ToastOptions) => {
    setShown((previous) => ({
      id: (previous?.id ?? 0) + 1,
      message,
      kind: options?.kind ?? 'success',
      duration: options?.duration,
      masked: options?.masked,
    }));
  }, []);

  const hideToast = useCallback(() => setShown(null), []);

  const value = useMemo(() => ({ showToast, hideToast }), [showToast, hideToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toast
        visible={shown !== null}
        id={shown?.id}
        message={shown?.message ?? ''}
        kind={shown?.kind}
        duration={shown?.duration}
        masked={shown?.masked}
        onHide={hideToast}
      />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
