import type { Ionicons } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Toast } from '@/components/ui/Toast';

type ToastIcon = keyof typeof Ionicons.glyphMap;

interface ToastContextType {
  showToast: (message: string, duration?: number, icon?: ToastIcon) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('');
  const [duration, setDuration] = useState(2000);
  const [icon, setIcon] = useState<ToastIcon | undefined>(undefined);

  const showToast = useCallback((msg: string, dur = 2000, shown?: ToastIcon) => {
    setMessage(msg);
    setDuration(dur);
    setIcon(shown);
    setVisible(true);
  }, []);

  const hideToast = useCallback(() => {
    setVisible(false);
  }, []);

  const value = useMemo(() => ({ showToast, hideToast }), [showToast, hideToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toast
        visible={visible}
        message={message}
        duration={duration}
        icon={icon}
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
