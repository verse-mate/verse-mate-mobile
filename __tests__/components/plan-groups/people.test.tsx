import { fireEvent, render, screen } from '@testing-library/react-native';
import { useWindowDimensions } from 'react-native';
import { PeopleRow, PersonRow } from '@/components/plan-groups/people';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { initI18n } from '@/lib/i18n';
import { type Member, startsLabel } from '@/lib/plan-groups/group';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const member = (firstName: string, over: Partial<Member> = {}): Member => ({
  id: firstName.toLowerCase(),
  firstName,
  fullName: `${firstName} Lima`,
  picture: null,
  hidden: false,
  you: false,
  host: false,
  finishedDays: [],
  ...over,
});
const ana = member('Ana', { you: true, host: true, finishedDays: [1, 2, 3] });
const bruno = member('Bruno', { finishedDays: [1, 3] });
const clara = member('Clara', { finishedDays: [1] });
const eva = member('Eva', { hidden: true, finishedDays: [3] });

const show = (node: React.ReactElement) => render(<ThemeProvider>{node}</ThemeProvider>);

const textAt = (fontScale: number) =>
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });

beforeAll(async () => {
  await initI18n();
});
beforeEach(() => textAt(1));

describe('the row of people', () => {
  it('is one button that says who has read the day', () => {
    const open = jest.fn();
    show(<PeopleRow people={[ana, bruno, clara]} day={3} onPress={open} />);
    const row = screen.getByRole('button', {
      name: 'People in this plan. Ana has read this day. Bruno has read this day. Clara has not read this day yet.',
    });
    fireEvent.press(row);
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('puts a check on those who have read the day, and on no one else', () => {
    show(<PeopleRow people={[ana, bruno, clara]} day={3} onPress={jest.fn()} />);
    expect(screen.getByTestId('person-read-ana')).toBeTruthy();
    expect(screen.getByTestId('person-read-bruno')).toBeTruthy();
    expect(screen.queryByTestId('person-read-clara')).toBeNull();
  });

  it('never says the name of a person the team hid', () => {
    show(<PeopleRow people={[ana, eva]} day={3} onPress={jest.fn()} />);
    expect(screen.getByRole('button').props.accessibilityLabel).toBe(
      'People in this plan. Ana has read this day. VerseMate reader has read this day.'
    );
    expect(screen.queryByText(/Eva/)).toBeNull();
  });

  it('scrolls sideways with large text', () => {
    const { rerender } = show(<PeopleRow people={[ana, bruno]} day={1} onPress={jest.fn()} />);
    expect(screen.queryByTestId('plan-people-scroll')).toBeNull();

    textAt(3);
    rerender(
      <ThemeProvider>
        <PeopleRow people={[ana, bruno]} day={1} onPress={jest.fn()} />
      </ThemeProvider>
    );
    expect(screen.getByTestId('plan-people-scroll')).toBeTruthy();
    expect(screen.getByRole('button')).toBeTruthy();
  });
});

describe('a person in the list', () => {
  it('says the whole name and the days finished, and opens', () => {
    const open = jest.fn();
    show(<PersonRow person={clara} onPress={open} />);
    fireEvent.press(screen.getByRole('button', { name: 'Clara Lima. 1 day finished' }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('says who the host is and which one is the reader, whose row opens nothing', () => {
    show(<PersonRow person={ana} onPress={jest.fn()} />);
    expect(screen.getByLabelText('Ana Lima. You. Host. 3 days finished')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('You · Host · 3 days finished')).toBeTruthy();
  });
});

describe('when a plan starts', () => {
  const t = ((key: string, values?: { date?: string }) =>
    values?.date ? `Starts ${values.date}` : key) as never;

  it.each([
    ['2027-01-08', 'reading_plans.friends.startsTomorrow'],
    ['2027-01-11', 'Starts January 11'],
  ])('on %s reads "%s" on January 7', (start, words) => {
    expect(startsLabel(start, '2027-01-07', 'en-US', t)).toBe(words);
  });
});
