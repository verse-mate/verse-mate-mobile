import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useDeleteAccount } from '@/hooks/useDeleteAccount';
import { getAccessToken } from '@/lib/auth/token-storage';
import { BADGE_ACTIVITY_KEY, BADGE_SERVER_KEY } from '@/lib/badges/activity';

jest.mock('@/contexts/AuthContext');
jest.mock('@/lib/auth/token-storage');
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn() }) }));

const logout = jest.fn().mockResolvedValue(undefined);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem(`${BADGE_ACTIVITY_KEY}:u1`, '{"wordsLookedUp":["H0776"]}');
  await AsyncStorage.setItem(`${BADGE_ACTIVITY_KEY}:u2`, '{"wordsLookedUp":["G0026"]}');
  await AsyncStorage.setItem(`${BADGE_SERVER_KEY}:u1`, '{"wordsLookedUp":["H0430"]}');
  await AsyncStorage.setItem(`${BADGE_SERVER_KEY}:u2`, '{"wordsLookedUp":["G0025"]}');
  jest.mocked(useAuth).mockReturnValue({ user: { id: 'u1' }, logout } as never);
  jest.mocked(getAccessToken).mockResolvedValue('token');
});

const answer = (status: number) =>
  jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(status === 200 ? null : '{}', { status }) as never);

describe('useDeleteAccount', () => {
  it('deletes the deleted account badge counts and no one else', async () => {
    answer(200);
    const { result } = renderHook(() => useDeleteAccount());

    await act(() => result.current.deleteAccount('pw'));

    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:u1`)).toBeNull();
    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:u2`)).not.toBeNull();
    expect(await AsyncStorage.getItem(`${BADGE_SERVER_KEY}:u1`)).toBeNull();
    expect(await AsyncStorage.getItem(`${BADGE_SERVER_KEY}:u2`)).not.toBeNull();
    expect(logout).toHaveBeenCalled();
  });

  it('keeps the badge counts when the deletion is refused', async () => {
    answer(401);
    const { result } = renderHook(() => useDeleteAccount());

    await act(() => result.current.deleteAccount('wrong'));

    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:u1`)).not.toBeNull();
    expect(logout).not.toHaveBeenCalled();
  });
});
