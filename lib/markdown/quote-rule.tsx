/**
 * How a markdown quote is drawn by the React renderer: the app's `QuoteBlock`, the same gold rule
 * hugging the letters that the native renderer and the drawers use. Without this the library draws
 * its own box with a full-height border, and each stylesheet restyled it a little differently.
 */

import type { ReactNode } from 'react';
import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import type { ASTNode, RenderRules } from 'react-native-markdown-display';
import { QuoteBlock } from '@/components/ui/QuoteBlock';

type StyleMap = Record<string, unknown> | undefined;

/** The library's own paragraph margins, used when a stylesheet does not set them */
const LIBRARY_PARAGRAPH_MARGIN = 10;
const LIBRARY_FONT_SIZE = 14;

function flat(styles: StyleMap, key: string): TextStyle & ViewStyle {
  return (StyleSheet.flatten(styles?.[key] as TextStyle | undefined) ?? {}) as TextStyle & ViewStyle;
}

/** The quote rule for a stylesheet: the rule is sized from that stylesheet's reading text. */
export function quoteBlockRule(style: StyleMap): RenderRules['blockquote'] {
  const body = flat(style, 'body');
  const paragraph = flat(style, 'paragraph');
  const quoteText = flat(style, 'blockquote_text');
  const quote = flat(style, 'blockquote');

  const fontSize = quoteText.fontSize ?? paragraph.fontSize ?? body.fontSize ?? LIBRARY_FONT_SIZE;
  const lineHeight =
    quoteText.lineHeight ?? paragraph.lineHeight ?? body.lineHeight ?? fontSize * 1.2;
  const leadingSpace = Number(
    paragraph.marginTop ?? paragraph.marginVertical ?? LIBRARY_PARAGRAPH_MARGIN
  );
  const trailingSpace = Number(
    paragraph.marginBottom ?? paragraph.marginVertical ?? LIBRARY_PARAGRAPH_MARGIN
  );
  // Only the space around the quote comes from the stylesheet; the look is QuoteBlock's.
  const spacing: ViewStyle = {
    marginTop: quote.marginTop ?? quote.marginVertical,
    marginBottom: quote.marginBottom ?? quote.marginVertical,
  };

  return function QuoteRule(node: ASTNode, children: ReactNode[]) {
    return (
      <QuoteBlock
        key={node.key}
        fontSize={fontSize}
        lineHeight={lineHeight}
        leadingSpace={leadingSpace}
        trailingSpace={trailingSpace}
        style={spacing}
        ruleColor={quote.borderLeftColor as string | undefined}
      >
        {children}
      </QuoteBlock>
    );
  };
}
