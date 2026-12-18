import Svg, { Path, type SvgProps } from 'react-native-svg';
import { useTheme } from '@/contexts/ThemeContext';

export const IconReadingPlans = (props: SvgProps) => {
  const { colors } = useTheme();
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" {...props}>
      <Path
        d="M6.6 20.5C6.16 20.5 5.79 20.35 5.47 20.03C5.16 19.71 5 19.34 5 18.9L5 6.6C5 6.16 5.16 5.79 5.47 5.47C5.79 5.16 6.16 5 6.6 5L18.4 5C18.84 5 19.21 5.16 19.53 5.47C19.84 5.79 20 6.16 20 6.6L20 18.9C20 19.34 19.84 19.71 19.53 20.03C19.21 20.35 18.84 20.5 18.4 20.5L6.6 20.5ZM5.5 9.5L19.5 9.5M8.5 3L8.5 6.5M16.5 3L16.5 6.5M9.25 14.75L11.5 17L15.75 12.75"
        stroke={props.color || colors.textPrimary}
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};
