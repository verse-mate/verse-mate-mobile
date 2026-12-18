/**
 * App Error Boundary
 *
 * Catches React errors globally to prevent full app crashes.
 * Displays a friendly error UI with recovery options.
 */

import { router } from 'expo-router';
import { usePostHog } from 'posthog-react-native';
import { Component, type ErrorInfo, type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Tappable } from '@/components/ui/Tappable';
import { colors, controlSpecs, fontWeights, radii, spacing, typography } from '@/theme/tokens';

interface Props {
  children: ReactNode;
  posthog?: ReturnType<typeof usePostHog> | null;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

/**
 * Wrapper component to inject PostHog into error boundary
 */
export function AppErrorBoundary({ children }: Omit<Props, 'posthog'>) {
  const posthog = usePostHog();
  const posthogRef = useRef(posthog);

  useEffect(() => {
    posthogRef.current = posthog;
  }, [posthog]);

  return <AppErrorBoundaryClass posthog={posthogRef.current}>{children}</AppErrorBoundaryClass>;
}

class AppErrorBoundaryClass extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    // Update state so the next render will show the fallback UI
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Log error details to console
    console.error('AppErrorBoundary caught an error:', error);
    console.error('Error Info:', errorInfo);
    console.error('Component Stack:', errorInfo.componentStack);

    // Update state with error info
    this.setState({
      error,
      errorInfo,
    });

    // Capture error with PostHog analytics
    // Cast componentStack to string since it may be null/undefined in some cases
    this.props.posthog?.captureException(error, {
      componentStack: errorInfo.componentStack ?? '',
    });
  }

  handleReset = () => {
    // Reset error boundary state
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });
  };

  handleGoHome = () => {
    // Reset state and navigate to home
    this.handleReset();
    router.replace('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <View style={styles.content}>
            <Text style={styles.title}>Oops! Something went wrong</Text>

            <Text style={styles.message}>
              {this.state.error?.message || 'An unexpected error occurred'}
            </Text>

            <View style={styles.buttonContainer}>
              <Tappable style={[styles.button, styles.primaryButton]} onPress={this.handleReset}>
                <Text style={styles.buttonText}>Try Again</Text>
              </Tappable>

              <Tappable style={[styles.button, styles.secondaryButton]} onPress={this.handleGoHome}>
                <Text style={[styles.buttonText, styles.secondaryButtonText]}>Go to Home</Text>
              </Tappable>
            </View>

            {__DEV__ && this.state.errorInfo && (
              <ScrollView style={styles.debugContainer}>
                <Text style={styles.debugTitle}>Error Stack (Development Only):</Text>
                <Text style={styles.debugText}>{this.state.error?.stack}</Text>
                <Text style={styles.debugTitle}>Component Stack:</Text>
                <Text style={styles.debugText}>{this.state.errorInfo.componentStack}</Text>
              </ScrollView>
            )}
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

// This screen is the last resort when rendering fails, so it does not read the theme
// context (which may be what failed). It always uses the dark palette from the tokens.
const palette = colors.dark;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  content: {
    width: '100%',
    maxWidth: 500,
    alignItems: 'center',
  },
  title: {
    ...typography.title,
    color: palette.textPrimary,
    marginBottom: spacing.lg,
    textAlign: 'center',
  },
  message: {
    ...typography.body,
    color: palette.textSecondary,
    marginBottom: spacing.xxxl,
    textAlign: 'center',
  },
  buttonContainer: {
    width: '100%',
    gap: controlSpecs.gap,
  },
  button: {
    paddingHorizontal: spacing.xxxl,
    borderRadius: controlSpecs.radius,
    minHeight: controlSpecs.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    backgroundColor: palette.gold,
  },
  secondaryButton: {
    // Button rule: grey fill, no outline
    backgroundColor: palette.control,
  },
  buttonText: {
    ...typography.body,
    fontSize: controlSpecs.labelFontSize,
    fontWeight: fontWeights.onGold,
    color: palette.onGold,
  },
  secondaryButtonText: {
    color: palette.textPrimary,
    fontWeight: controlSpecs.labelFontWeight,
  },
  debugContainer: {
    marginTop: spacing.xxxl,
    padding: spacing.lg,
    backgroundColor: palette.backgroundSecondary,
    borderRadius: radii.lg,
    maxHeight: 300,
    width: '100%',
  },
  debugTitle: {
    ...typography.label,
    fontWeight: fontWeights.semibold,
    color: palette.goldText,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  debugText: {
    ...typography.caption,
    color: palette.textTertiary,
    fontFamily: 'monospace',
  },
});
