import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { setFriendsActivityChoice } from '@/lib/notifications/push-token-storage';
import { mockNotifications, mockPhone, phoneHandlers, resetMockPhone } from '../mocks/phone';
import { server } from '../mocks/server';

jest.mock('expo-notifications', () => jest.requireActual('../mocks/phone').mockNotifications);
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));

const appState = jest.spyOn(AppState, 'addEventListener');
const token = jest.spyOn(mockNotifications, 'getExpoPushTokenAsync');
const comeBack = () => {
  for (const [, heard] of appState.mock.calls) heard('active');
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetMockPhone({ permission: 'granted' });
  await setFriendsActivityChoice('user-1', 'on');
  server.use(...phoneHandlers);
});

it('tells the backend again on coming back when signing in could not', async () => {
  mockPhone.serverDown = true;
  renderHook(() => usePushNotifications());
  await waitFor(() => expect(token).toHaveBeenCalledTimes(1));
  expect(mockPhone.sends).toBeNull();

  mockPhone.serverDown = false;
  await waitFor(() => {
    comeBack();
    expect(mockPhone.sends).toMatchObject({ friendsActivity: true });
  });
});

it('tells the backend once when it heard the first time', async () => {
  renderHook(() => usePushNotifications());
  await waitFor(() => expect(mockPhone.sends).toMatchObject({ friendsActivity: true }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  comeBack();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(token).toHaveBeenCalledTimes(1);
});
