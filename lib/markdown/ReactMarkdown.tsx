/**
 * The React implementation of markdown rendering, plus the app's shared parser.
 *
 * Split out from `Markdown` so the native renderer can use this as its FALLBACK without an import
 * cycle: this file is a leaf, `NativeMarkdown` imports it, and `Markdown` chooses between them.
 *
 * ## Why this wrapper exists
 *
 * `react-native-markdown-display` declares its parser as a DEFAULT PARAMETER:
 *
 * ```js
 * markdownit = MarkdownIt({ typographer: true })
 * ```
 *
 * A default parameter is evaluated on every call, so every render of every
 * `<Markdown>` builds a brand-new MarkdownIt — and MarkdownIt's constructor
 * compiles LinkifyIt's regex set. The library's own
 * `useMemo(() => markdownit, [markdownit])` cannot help, because the identity it
 * memoises on is new each time.
 *
 * A Hermes CPU profile of six chapter swipes measured `regExpConstructor` at
 * **178ms of self time**, entirely under `LinkifyIt.compile <- MarkdownIt`. That
 * is more than the app spent in its own native text measurement (167ms), and
 * about 85% of all markdown cost was constructing the parser rather than parsing
 * anything.
 *
 * Passing one module-level instance removes that work. The parser is stateless
 * across `render` calls — MarkdownIt is designed to be reused, and this is
 * exactly what the library's `markdownit` prop is for — so sharing it is safe.
 *
 * Import this instead of the library directly. `typographer: true` is kept so
 * output is byte-identical to what the library's default produced.
 */

import MarkdownDisplay, { MarkdownIt } from 'react-native-markdown-display';
import { type ComponentProps, useMemo } from 'react';
import { quoteBlockRule } from './quote-rule';

/**
 * One parser for the whole app, built on first use.
 *
 * Shared rather than a `useMemo` on purpose: a hook-level memo is still
 * per-component-instance, and the app mounts many `<Markdown>`s at once (the
 * Insight subtree alone renders one per section).
 */
let sharedParser: ReturnType<typeof MarkdownIt> | undefined;
export function getSharedParser() {
  // Lazy, and tolerant of a mock that has no parser to give. A module-scope call runs at IMPORT
  // time, so any suite mocking react-native-markdown-display without re-exporting MarkdownIt
  // failed to load this file at all — "MarkdownIt is not a function" took down the whole
  // StudyPanel suite before a single test ran. `undefined` makes the library fall back to its own
  // default parameter, which is correct under a mock and never happens in the app.
  if (typeof MarkdownIt !== 'function') return undefined;
  sharedParser ??= MarkdownIt({ typographer: true });
  return sharedParser;
}

export type MarkdownProps = ComponentProps<typeof MarkdownDisplay>;

export function ReactMarkdown(props: MarkdownProps) {
  // An explicit `markdownit` in props still wins, so a caller that needs its own
  // configured parser is not blocked by this.
  // Quotes are drawn the app's one way unless a caller brings its own quote rule.
  const { rules, style } = props;
  const withQuoteRule = useMemo(
    () => ({ blockquote: quoteBlockRule(style as Record<string, unknown> | undefined), ...rules }),
    [rules, style]
  );
  return <MarkdownDisplay markdownit={getSharedParser()} {...props} rules={withQuoteRule} />;
}

export default ReactMarkdown;
