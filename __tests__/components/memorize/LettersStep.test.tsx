import { fireEvent, render, screen } from '@testing-library/react-native';
import { LettersStep } from '@/components/memorize/LettersStep';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { splitWords } from '@/lib/memorize/words';

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Error: 'error' },
}));

const TEXT = 'all things to those who love God';

function renderStep() {
  const onFinish = jest.fn();
  render(
    <ThemeProvider>
      <LettersStep
        text={TEXT}
        words={splitWords(TEXT)}
        draft={{ seed: 0, done: [], missed: [] }}
        onDraft={jest.fn()}
        onFinish={onFinish}
      />
    </ThemeProvider>
  );
  return { onFinish, input: screen.getByTestId('memorize-word-input') };
}

/** Types a word letter by letter, the way a keyboard reports it. */
function typeWord(input: ReturnType<typeof screen.getByTestId>, word: string) {
  for (let i = 1; i <= word.length; i++) fireEvent.changeText(input, word.slice(0, i));
}

describe('LettersStep', () => {
  it('counts no miss when the field still holds the finished word as the space arrives', () => {
    const { onFinish, input } = renderStep();
    for (const word of TEXT.split(' ')) {
      typeWord(input, word);
      // The word was right and the step moved on, but on a phone the field can still hold it
      // when the space comes: "things " while the next word is "to", which starts the same way
      fireEvent.changeText(input, `${word} `);
    }
    expect(onFinish).toHaveBeenCalledWith(0, 7);
  });

  it('takes the next word when it arrives behind the finished one', () => {
    const { onFinish, input } = renderStep();
    typeWord(input, 'all');
    fireEvent.changeText(input, 'all t');
    fireEvent.changeText(input, 'all things');
    for (const word of ['to', 'those', 'who', 'love', 'God']) typeWord(input, word);
    expect(onFinish).toHaveBeenCalledWith(0, 7);
  });

  it('still counts a wrong word as a miss', () => {
    const { onFinish, input } = renderStep();
    typeWord(input, 'all');
    fireEvent.changeText(input, 'trees ');
    fireEvent.changeText(input, 'things ');
    for (const word of ['to', 'those', 'who', 'love', 'God']) typeWord(input, word);
    expect(onFinish).toHaveBeenCalledWith(1, 7);
  });
});
