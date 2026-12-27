import * as Clipboard from 'expo-clipboard';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useSendInvitation } from '@/hooks/plan-groups/use-send-invitation';
import { initI18n } from '@/lib/i18n';

const mockTrack = jest.fn();
const mockShowToast = jest.fn();
jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { track: (...told: unknown[]) => mockTrack(...told) },
}));
jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));
jest.mock('@/hooks/reading-plans/use-plan-progress', () => ({
  usePlanReader: () => ({ date: '2027-01-07' }),
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', regionCode: 'US' }],
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const PLAN = { slug: 'hope', title: 'Hope', durationDays: 7, startDate: '2027-01-08' };
const MESSAGE = expect.stringMatching(/Hope(.|\n)*\/join\/K7Q2WXYZ$/);

let root: Root;
let invitation: ReturnType<typeof useSendInvitation>;

function Probe() {
  invitation = useSendInvitation();
  return null;
}

const withShare = (share?: () => Promise<void>) =>
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });

beforeEach(async () => {
  await initI18n();
  jest.clearAllMocks();
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  withShare(undefined);
});

describe('sending an invitation from a browser', () => {
  it('copies it and says so where there is no share sheet', async () => {
    withShare(undefined);
    await act(async () => invitation.send(PLAN, 'K7Q2WXYZ'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(MESSAGE);
    expect(mockShowToast).toHaveBeenCalledWith('Invitation copied. Paste it in a message.');
    expect(mockTrack.mock.calls).toEqual([
      ['PLAN_INVITATION_SENT', { slug: 'hope', how: 'copied' }],
    ]);
  });

  it('uses the share sheet where there is one, and closing it copies nothing', async () => {
    const share = jest.fn(() => Promise.reject(new DOMException('closed', 'AbortError')));
    withShare(share);
    await act(async () => invitation.send(PLAN, 'K7Q2WXYZ'));
    expect(share).toHaveBeenCalledWith({ text: MESSAGE });
    expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('copies it when the browser refuses to share', async () => {
    withShare(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
    await act(async () => invitation.send(PLAN, 'K7Q2WXYZ'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(MESSAGE);
  });
});
