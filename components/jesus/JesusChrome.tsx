/**
 * The chrome every Jesus page wears: the reader-style header bar, the Bible
 * navigation modal (an event's title opens it), and the hamburger menu.
 *
 * One component so the six list pages and the event screen cannot drift into
 * different headers again — which is what happened: the event had the reader
 * bar and every page leading to it had a light back-arrow bar with no menu.
 */

import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { CommonActions, StackActions } from 'expo-router/react-navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { BibleNavigationModal } from '@/components/bible/BibleNavigationModal';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { JesusEventHeader, type JesusEventView } from '@/components/jesus/JesusEventHeader';
import { PageStatusBar } from '@/components/reading-plans/ui';
import { jesusDrawerReturn, useJesusDrawerReturn } from '@/lib/jesus/drawer-return';
import { JESUS_CONTENT_ROUTES as CONTENT_ROUTES } from '@/lib/jesus/event-lists';

/**
 * The edge swipe and the Android back button pop the stack without `useJesusBack`. For a page
 * opened from the Search drawer outside the section, the Jesus home is taken out from under it,
 * so that pop also leaves the section for the page the drawer was on, which reopens the drawer.
 */
export function useDrawerPageNativeBack() {
  const navigation = useNavigation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  useEffect(() => {
    if (from !== 'drawer') return;
    const state = navigation.getState?.();
    const [home, page] = state?.routes ?? [];
    if (state?.routes.length !== 2 || state.index !== 1 || home?.name !== 'index' || !page) return;
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ key: page.key, name: page.name, params: page.params }],
      })
    );
  }, [from, navigation]);
}

/**
 * "Back" in the Jesus section walks the TREE, not the history.
 *
 * The operator's rule, verbatim: "back should take you to a previous page in
 * the whole tree order, not necessarily directly to a last page you were on, so
 * back from the boy in the temple should take you back to the questions
 * category, and then from there back to the Jesus feature. If however you
 * searched for that specific entry … back should take you directly to the
 * Jesus feature."
 *
 * So, from a content page (an event):
 *  - opened from a SEARCH (`?from=search`) → straight to the hub;
 *  - otherwise → the nearest page below it that is NOT itself content, i.e. the
 *    category it was reached through. Hopping between related events does not
 *    stack up events to step back through.
 * List pages step back one page as normal, and the hub leaves the section.
 *
 * The hub is always at the bottom of this stack (app/jesus/_layout
 * `initialRouteName`), so a Jesus page to land on always exists. If the stack
 * cannot be read at all, it falls back to the hub rather than doing nothing.
 *
 * One exception: an event opened from a chapter ("In the life of Jesus" under
 * the text, `?from=chapter`) has no Jesus page under it, and back returns to
 * that chapter. So does back from an event reached from it by a related-event
 * hop, since those do not stack.
 *
 * And one more: a page opened from the Search drawer's Jesus tab (`?from=drawer`) goes back to
 * the page the drawer was on, which opens the drawer again on that tab. The reader picked the
 * row from that list, so that list is the page before this one.
 */
export function useJesusBack(): () => void {
  const navigation = useNavigation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  return useCallback(() => {
    const state = navigation.getState?.();
    const routes = state?.routes ?? [];
    const current = state?.index ?? routes.length - 1;
    const here = routes[current]?.name;

    if (!state) {
      // Nothing to reason about: best effort, but never out of the section.
      if (router.canGoBack()) router.back();
      else router.replace('/jesus');
      return;
    }
    if (here === 'index') {
      // The hub is the section's root — back leaves it for wherever it was
      // opened from (the reader, usually).
      if (router.canGoBack()) router.back();
      else router.replace('/');
      return;
    }

    const leaveSection = () => {
      const parent = navigation.getParent();
      if (parent?.canGoBack()) parent.goBack();
      else router.replace('/');
    };

    if (from === 'drawer') {
      // Opened from the Search drawer's Jesus tab: back returns to the page the drawer was on,
      // and that page opens the drawer again. The Jesus home sits under every Jesus page, so
      // with only the home underneath the drawer was on a page outside the section.
      jesusDrawerReturn.request();
      if (current > 0 && routes[current - 1]?.name !== 'index') {
        navigation.dispatch(StackActions.pop(1));
      } else {
        leaveSection();
      }
      return;
    }

    let target = current - 1;
    if (CONTENT_ROUTES.has(here)) {
      if (from === 'chapter') {
        leaveSection();
        return;
      }
      if (from === 'search') {
        target = routes.findIndex((r) => r.name === 'index');
      } else {
        while (target >= 0 && CONTENT_ROUTES.has(routes[target]?.name)) target -= 1;
      }
    }
    if (target < 0) {
      // No Jesus page under this one. A page opened from a chapter or from the Search drawer has
      // none, and neither has an event reached from it: back returns to that chapter (or to the
      // drawer). Anything else lands on the hub.
      const first = routes[0]?.params as { from?: string } | undefined;
      if (first?.from === 'drawer') jesusDrawerReturn.request();
      if (first?.from === 'chapter' || first?.from === 'drawer') leaveSection();
      else router.replace('/jesus');
      return;
    }
    navigation.dispatch(StackActions.pop(current - target));
  }, [navigation, from]);
}

export interface JesusChromeControls {
  onBack: () => void;
  onTitlePress?: () => void;
  onMenuPress: () => void;
}

export function JesusChrome({
  title,
  subtitle,
  onBack,
  backTestID,
  titleTestID,
  view,
  onViewChange,
  passage,
  split,
}: {
  title: string;
  /** The header's second line — the Bible version, where there is scripture. */
  subtitle?: string;
  /** Override for "back"; defaults to the tree walk in useJesusBack. */
  onBack?: () => void;
  backTestID?: string;
  titleTestID?: string;
  view?: JesusEventView;
  onViewChange?: (view: JesusEventView) => void;
  /**
   * The chapter an event's scripture starts in. With it the title opens the book list at that
   * chapter, as a chapter's own title does. Pages without scripture (the home, the lists) have
   * a plain title: there the arrow opened a Bible book list from a page that is not a passage.
   */
  passage?: { bookId: number; chapter: number };
  /**
   * The two-panel view of an event: drawn in place of the header bar, each panel with its own
   * bar. The chrome still owns back, the book list and the menu, and hands them over.
   */
  split?: (chrome: JesusChromeControls) => ReactNode;
}) {
  const treeBack = useJesusBack();
  useDrawerPageNativeBack();
  const [navOpen, setNavOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Back from a page opened from this page's drawer (its Jesus tab) opens the drawer again
  useJesusDrawerReturn(setNavOpen);

  return (
    <>
      <PageStatusBar />
      {split ? (
        split({
          onBack: onBack ?? treeBack,
          onTitlePress: passage ? () => setNavOpen(true) : undefined,
          onMenuPress: () => setMenuOpen(true),
        })
      ) : (
        <JesusEventHeader
          title={title}
          subtitle={subtitle}
          view={view}
          onViewChange={onViewChange}
          onTitlePress={passage ? () => setNavOpen(true) : undefined}
          onMenuPress={() => setMenuOpen(true)}
          onBack={onBack ?? treeBack}
          backTestID={backTestID}
          titleTestID={titleTestID}
        />
      )}
      {navOpen && passage ? (
        <BibleNavigationModal
          visible={navOpen}
          // The selector opens where the event's scripture is, and a book pick
          // leaves for the reader.
          currentBookId={passage.bookId}
          currentChapter={passage.chapter}
          onClose={() => setNavOpen(false)}
          onSelectChapter={(bookId, chapter) => {
            setNavOpen(false);
            router.push(`/bible/${bookId}/${chapter}`);
          }}
          // Without this the Topics tab listed topics that did nothing when tapped.
          onSelectTopic={(topicId, category) => {
            setNavOpen(false);
            router.push({ pathname: '/topics/[topicId]', params: { topicId, category } });
          }}
        />
      ) : null}
      <HamburgerMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
