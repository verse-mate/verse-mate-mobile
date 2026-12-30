import { AccessibilityInfo, Platform } from 'react-native';
import { announce } from '@/lib/announce';

let regions: { id: string; textContent: string }[] = [];
const page = {
  createElement: () => ({ style: {}, setAttribute: () => {}, textContent: '' }),
  getElementById: (id: string) => regions.find((region) => region.id === id) ?? null,
  body: { appendChild: (region: { id: string; textContent: string }) => regions.push(region) },
};
const said = () => regions[0]?.textContent;

beforeEach(() => {
  regions = [];
  Object.assign(globalThis, { document: page });
});

afterEach(() => {
  Object.assign(globalThis, { document: undefined });
});

describe('announce', () => {
  it('hands the message to the screen reader of a phone', () => {
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

    announce('2 plans');

    expect(speak).toHaveBeenCalledWith('2 plans');
    expect(regions).toEqual([]);
  });

  describe('on the web', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'web');
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.runOnlyPendingTimers();
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('empties the region before a message, so the same one twice is read twice', () => {
      announce('2 plans');
      jest.advanceTimersByTime(100);
      expect(said()).toBe('2 plans');

      announce('2 plans');
      expect(said()).toBe('');
      jest.advanceTimersByTime(100);
      expect(said()).toBe('2 plans');
      expect(regions).toHaveLength(1);
    });

    it('says only the last of two quick messages', () => {
      announce('12 plans');
      jest.advanceTimersByTime(50);
      announce('1 plan');
      jest.advanceTimersByTime(100);

      expect(said()).toBe('1 plan');
    });

    it('leaves nothing behind for a reader who walks the page later', () => {
      announce('2 plans');
      jest.advanceTimersByTime(5100);

      expect(said()).toBe('');
    });
  });
});
