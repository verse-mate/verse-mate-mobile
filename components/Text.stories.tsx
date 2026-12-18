import type { Meta, StoryObj } from '@storybook/react-native';
import { Text as RNText, View } from 'react-native';
import { createTextStyles, type RecipeTheme } from '@/theme/recipes';
import { getColors, radii, spacing, typography } from '@/theme/tokens';

const lightTheme: RecipeTheme = { colors: getColors('light'), typography, spacing, radii };
const darkTheme: RecipeTheme = { colors: getColors('dark'), typography, spacing, radii };

type TextVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'screenTitle'
  | 'reading'
  | 'body'
  | 'label'
  | 'caption'
  | 'eyebrow';

const ALL_VARIANTS: TextVariant[] = [
  'display',
  'title',
  'heading',
  'screenTitle',
  'reading',
  'body',
  'label',
  'caption',
  'eyebrow',
];

const SAMPLE_TEXT: Record<TextVariant, string> = {
  display: 'Genesis 1',
  title: 'The Creation Account',
  heading: 'Day One — Light',
  screenTitle: 'Genesis 1',
  reading: 'In the beginning, God created the heavens and the earth.',
  body: 'And the earth was without form, and void; and darkness was upon the face of the deep.',
  label: 'Cross-reference: 2 Peter 3:5',
  caption: '12 of 31',
  eyebrow: 'CHAPTER ONE',
};

interface TextPreviewProps {
  variant: TextVariant;
}

function TextPreview({ variant }: TextPreviewProps) {
  const lightStyles = createTextStyles(lightTheme);
  const darkStyles = createTextStyles(darkTheme);

  return (
    <View style={{ gap: spacing.lg, padding: spacing.lg }}>
      <View style={{ backgroundColor: lightTheme.colors.background, padding: spacing.md }}>
        <RNText style={lightStyles[variant]}>{SAMPLE_TEXT[variant]}</RNText>
      </View>
      <View style={{ backgroundColor: darkTheme.colors.background, padding: spacing.md }}>
        <RNText style={darkStyles[variant]}>{SAMPLE_TEXT[variant]}</RNText>
      </View>
    </View>
  );
}

function TextScale() {
  const lightStyles = createTextStyles(lightTheme);
  const darkStyles = createTextStyles(darkTheme);

  return (
    <View style={{ gap: spacing.lg, padding: spacing.lg }}>
      <View
        style={{
          backgroundColor: lightTheme.colors.background,
          padding: spacing.md,
          gap: spacing.sm,
        }}
      >
        {ALL_VARIANTS.map((v) => (
          <RNText key={`light-${v}`} style={lightStyles[v]}>
            {v} — {SAMPLE_TEXT[v]}
          </RNText>
        ))}
      </View>
      <View
        style={{
          backgroundColor: darkTheme.colors.background,
          padding: spacing.md,
          gap: spacing.sm,
        }}
      >
        {ALL_VARIANTS.map((v) => (
          <RNText key={`dark-${v}`} style={darkStyles[v]}>
            {v} — {SAMPLE_TEXT[v]}
          </RNText>
        ))}
      </View>
    </View>
  );
}

const meta = {
  title: 'Recipes/Text',
  component: TextPreview,
  argTypes: {
    variant: {
      control: { type: 'select' },
      options: ALL_VARIANTS,
    },
  },
  args: { variant: 'body' satisfies TextVariant },
} satisfies Meta<typeof TextPreview>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Display: Story = { args: { variant: 'display' } };
export const Title: Story = { args: { variant: 'title' } };
export const Heading: Story = { args: { variant: 'heading' } };
export const ScreenTitle: Story = { args: { variant: 'screenTitle' } };
export const Reading: Story = { args: { variant: 'reading' } };
export const Body: Story = { args: { variant: 'body' } };
export const Label: Story = { args: { variant: 'label' } };
export const Caption: Story = { args: { variant: 'caption' } };
export const Eyebrow: Story = { args: { variant: 'eyebrow' } };

/**
 * Shows the entire scale in one view — useful for visual proofreading
 * against design references.
 */
export const FullScale: StoryObj<typeof TextScale> = {
  render: () => <TextScale />,
};
