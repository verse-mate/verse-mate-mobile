import { act, renderHook } from '@testing-library/react-native';
import i18next from 'i18next';
import { createElement, type ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { usePlanReminders } from '@/hooks/use-plan-reminders';
import { LanguageSettled } from '@/lib/i18n/app-language';
import { refreshPlanReminders } from '@/lib/notifications/plan-reminders';
import es from '@/locales/es.json';

jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/contexts/OfflineContext', () => ({ useOfflineContext: jest.fn() }));
jest.mock('@/lib/notifications/plan-reminders', () => ({ refreshPlanReminders: jest.fn() }));

const refreshed = () => jest.mocked(refreshPlanReminders).mock.calls.length;
const online = (isOnline: boolean) =>
  jest.mocked(useOfflineContext as jest.Mock).mockReturnValue({ isOnline });

describe('usePlanReminders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useAuth as jest.Mock).mockReturnValue({ user: { id: 'ana' }, isLoading: false });
    online(true);
    i18next.addResourceBundle('es', 'translation', es);
  });
  afterEach(() => act(async () => void (await i18next.changeLanguage('en'))));

  it('renames the reminders as soon as the language changes', async () => {
    renderHook(usePlanReminders);
    expect(refreshed()).toBe(1);

    await act(async () => void (await i18next.changeLanguage('es')));

    expect(refreshed()).toBe(2);
  });

  it('waits until the language of the app is known', () => {
    renderHook(usePlanReminders, {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(LanguageSettled.Provider, { value: false }, children),
    });

    expect(refreshed()).toBe(0);
  });

  it('renames them when the connection is back after a change made without one', async () => {
    online(false);
    const { rerender } = renderHook(usePlanReminders);
    await act(async () => void (await i18next.changeLanguage('es')));
    expect(refreshed()).toBe(0);

    online(true);
    rerender({});

    expect(refreshed()).toBe(1);
  });
});
