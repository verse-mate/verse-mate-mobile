import ExpoModulesCore
import UIKit

/**
 One native text view for a whole block of decorated text.

 Counterpart to `../android/.../VMTextView.kt`. The contract it has to honour is the JS one, not the
 Kotlin one: same props, same events, same character-offset semantics, so `lib/text`'s compiler and
 every consumer work unchanged across platforms.

 ## Why UITextView rather than UILabel or raw CoreText

 Selection. Android got it from `setTextIsSelectable`, and the equivalent on iOS is a
 non-editable-but-selectable `UITextView` — which brings the loupe, the grab handles and the Copy
 menu for free. A `UILabel` has none of that and a CoreText-drawing `UIView` would mean
 reimplementing text interaction from scratch.

 It costs some care in setup: `UITextView` owns an internal scroll view and default insets, so
 `isScrollEnabled`, `textContainerInset` and `lineFragmentPadding` all have to be neutralised or the
 drawn text sits at a different origin than the measured text, and every line geometry the JS side
 anchors popovers to is off by the inset.

 It is still ONE view per block, which is the entire point — the React path emitted one `Text` per
 styled run.
 */
final class VMTextView: ExpoView {
  /**
   Built with an explicit TextKit 1 stack.

   Not because TextKit 2 caused the clipping — it did not, and a probe proved it (`textLayoutManager` read
   nil, i.e. TextKit 1 was already active, while the text was still cut). It is here because this class
   reads the legacy `layoutManager` for underline geometry, line reporting and now glyph drawing, so
   depending on which engine a plain `UITextView()` happens to give us is an ambiguity worth removing.
   `UITextView(frame:textContainer:)` with an `NSLayoutManager`-backed container opts in permanently.

   The actual bug was that UITextView does not paint all the text it has laid out — see `draw(_:)`.
   */
  /// The whole TextKit 1 stack. The STORAGE is held here on purpose: `NSTextStorage` owns its layout
  /// managers, not the reverse, so a locally-created storage would deallocate and leave the layout
  /// manager without one. Keeping the tuple alive keeps the chain alive.
  ///
  /// `0 as CGFloat` is not noise — `CGSize(width: 0, …)` selects the `Int` overload, and
  /// `.greatestFiniteMagnitude` does not exist on `Int`, which fails as
  /// "ambiguous use of 'greatestFiniteMagnitude'".
  private let textKit: (view: VMMenuTextView, storage: NSTextStorage) = {
    let storage = NSTextStorage()
    let layoutManager = NSLayoutManager()
    // Lay the WHOLE block out, always. This is the switch that was cutting the text.
    //
    // `allowsNonContiguousLayout` lets NSLayoutManager lay out glyphs on demand and out of order, and
    // UITextView turns it on for performance. Under it, only the portion the view currently believes it
    // needs gets laid out and drawn — the rest is blank until something asks for it, which is why
    // scrolling always repaired it permanently.
    //
    // It also explains why every geometry probe looked innocent: querying `usedRect` or a glyph range
    // FORCES layout for the queried range, so each measurement made itself correct as it was taken
    // (bounds == frame == container == contentSize in 300+ passes), and the underlines — which we draw
    // from explicit range queries — were right in every single failed capture while the text was cut.
    // Same layout manager, but our reads forced layout and UITextView's draw did not.
    layoutManager.allowsNonContiguousLayout = false
    storage.addLayoutManager(layoutManager)
    // Height unbounded: the view is sized by Yoga from a pre-measured height, and the width tracks the
    // text view, so only the height needs to be permissive.
    let container = NSTextContainer(size: CGSize(width: 0 as CGFloat, height: .greatestFiniteMagnitude))
    container.widthTracksTextView = true
    layoutManager.addTextContainer(container)
    return (VMMenuTextView(frame: .zero, textContainer: container), storage)
  }()

  private var textView: VMMenuTextView { textKit.view }

  /// Populated by the module's Prop setters; a single `spec` keeps measure and draw from diverging.
  private(set) var spec = VMTextSpec()

  /// The last built attributed string, so a width change can re-apply it without rebuilding.
  private var builtText: NSAttributedString?

  /// Set while reporting layout, so the reported geometry cannot re-enter and loop.
  private var isReportingLayout = false

  /// Last selection dispatched to JS, so an unchanged selection is not re-emitted.
  /// See `handleSelectionChanged()` for the measurement behind this; mirrors Android's
  /// `lastSelStart`/`lastSelEnd`.
  private var lastSelStart = Int.min
  private var lastSelEnd = Int.min

  /// NOT `onPress`. Expo maps a view event `onPress` to `topPress`, which React
  /// Native already registers as a bubbling event for Pressability, and the view
  /// config registry rejects the same name being both: "Event cannot be both
  /// direct and bubbling: topPress". That threw the moment the first VMText
  /// rendered, so the reader crashed into its error boundary on iOS.
  private let onTextPress = EventDispatcher()
  private let onRangeTap = EventDispatcher()
  private let onTextLayout = EventDispatcher()
  private let onSelectionChange = EventDispatcher()
  private let onSelectionAction = EventDispatcher()

  /// The app's items in the selection menu, ahead of the system's (Copy, Look Up, …).
  ///
  /// Andy asked for Olive Tree's gesture: hold a word, drag to extend over a few words or a whole
  /// verse, and act on it from the menu (Highlight, Define). UITextView already does the hold, the
  /// drag, the handles and the loupe; this only adds entries to the menu it shows.
  private var selectionActions: [(id: String, label: String)] = []
  /// Ids of the actions that sit behind the menu's "more" arrow (a submenu) instead of in its row.
  private var moreActionIds: Set<String> = []

  /// Decode `id~label|id~label~more` (see `encodeSelectionActions` in VMText.tsx).
  func setSelectionActions(_ encoded: String?) {
    var more = Set<String>()
    selectionActions = (encoded ?? "")
      .split(separator: "|", omittingEmptySubsequences: true)
      .compactMap { chunk in
        let parts = chunk.split(separator: "~", omittingEmptySubsequences: false)
        guard parts.count >= 2, !parts[0].isEmpty, !parts[1].isEmpty else { return nil }
        if parts.count > 2, parts[2] == "more" { more.insert(String(parts[0])) }
        return (String(parts[0]), String(parts[1]))
      }
    moreActionIds = more
    textView.trimsSystemMenu = !selectionActions.isEmpty
    textView.keepsSystemCopy = !selectionActions.contains { $0.id == "copy" }
  }

  /// iOS 15's menu validates the app's items up the responder chain to here (see the extension below).
  override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
    canPerformLegacyAction(action) ?? super.canPerformAction(action, withSender: sender)
  }

  /// Report a chosen menu item with the selection it applies to, then drop the selection: the app
  /// opens its own sheet next, and handles left on the text underneath it read as still active.
  fileprivate func dispatchSelectionAction(id: String, range: NSRange) {
    guard range.length > 0 else { return }
    onSelectionAction(["id": id, "start": range.location, "end": range.location + range.length])
    textView.selectedTextRange = nil
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)

    // THIS view must be transparent, not just the text view inside it.
    //
    // `UIView.isOpaque` defaults to **true**, and this class overrides `draw(_:)` to stroke underlines
    // without ever filling `rect`. An opaque view whose `draw` leaves pixels untouched shows undefined
    // backing store, which composites as BLACK — so every verse block rendered as an opaque black box.
    // It looked like a theme bug but is not: it is the same black in light and dark mode and in a shade
    // that appears nowhere in the palette, because it is not a colour anyone chose. Andy caught it on
    // TestFlight build 105; in dark mode it hides against the dark page, in light mode it makes dark text
    // on a black card, effectively unreadable.
    //
    // Setting both is deliberate: `backgroundColor = .clear` gives `draw(_:)` a transparent base, and
    // `isOpaque = false` tells CoreAnimation the view genuinely has transparent pixels so it does not
    // assume full coverage. Either alone leaves the artifact in some compositing paths.
    backgroundColor = .clear
    isOpaque = false
    // Any size change repaints the whole view. The default (.scaleToFill) stretches the previous
    // backing store into the new bounds until something else asks for a redraw.
    contentMode = .redraw

    textView.isEditable = false
    textView.isSelectable = true
    textView.isScrollEnabled = false
    textView.showsVerticalScrollIndicator = false
    textView.showsHorizontalScrollIndicator = false
    // After `isScrollEnabled`, which is what turns height tracking on — see `unboundContainerHeight()`.
    unboundContainerHeight()
    textView.backgroundColor = .clear
    // Zeroed so the text's origin matches what `measure` computed. Left at their defaults, the text
    // is inset by 8pt vertically and 5pt horizontally and every measured height is short by 16pt.
    textView.textContainerInset = .zero
    textView.textContainer.lineFragmentPadding = 0
    textView.textContainer.lineBreakMode = .byWordWrapping
    // Container width follows the view, so a resize re-wraps rather than keeping the old line breaks.
    // `isScrollEnabled = false` usually implies this, but stating it makes the contract explicit — the
    // width-change path in `layoutSubviews` depends on it being true.
    textView.textContainer.widthTracksTextView = true
    // Underlines are custom-drawn on this view, beneath the text, so the text view must not paint
    // over them with its own opaque background.
    textView.isOpaque = false
    textView.delegate = self
    // Scripture is read, not rewritten: no Writing Tools entry in the menu or floating button.
    if #available(iOS 18.0, *) {
      textView.writingToolsBehavior = .none
    }
    // Taps are ours; selection gestures stay the text view's. A tap recogniser added to the text view
    // would fight its own; adding it to the container and forwarding the point avoids that.
    textView.isUserInteractionEnabled = true

    addSubview(textView)

    let tap = UITapGestureRecognizer(target: self, action: #selector(handleTap(_:)))
    // Do NOT cancel the text view's own recognisers: long-press must still start a selection.
    tap.cancelsTouchesInView = false
    addGestureRecognizer(tap)

    // Selection changes arrive via the DELEGATE, not NotificationCenter.
    //
    // `UITextView.textDidChangeSelectionNotification` DOES NOT EXIST. UITextView publishes
    // textDidBeginEditing / textDidChange / textDidEndEditing; selection is reported only through
    // `UITextViewDelegate.textViewDidChangeSelection(_:)`. Writing this port from memory of the API
    // invented that notification and it cost an EAS build:
    //   XCODE_BUILD_ERROR: type 'UITextView' has no member 'textDidChangeSelectionNotification'
    // The delegate is already assigned above, so the correct version is strictly less code — no
    // observer to register, none to tear down.
  }

  // MARK: - Spec

  func updateSpec(_ transform: (inout VMTextSpec) -> Void) {
    var next = spec
    transform(&next)
    guard next != spec else { return }
    spec = next
    // Kept so a width change can RE-APPLY the same string without paying `buildAttributedString()`
    // again — see `invalidateTextLayout()`, which needs to force UITextView to rebuild its interior.
    let attributed = next.buildAttributedString()
    builtText = attributed
    textView.attributedText = attributed
    unboundContainerHeight()
    // Belt and braces with `allowsNonContiguousLayout = false`: ask for the whole block up front so the
    // first paint has everything, rather than relying on the view to request it.
    textView.layoutManager.ensureLayout(for: textView.textContainer)
    // New content means any selection JS knew about is gone, and this view may be reused for a
    // different piece of text. Clearing the dedup state guarantees the first selection event after a
    // change is always delivered, so suppressing duplicates can never suppress news. Matches Android.
    lastSelStart = Int.min
    lastSelEnd = Int.min
    setNeedsLayout()
    // Underlines are drawn from `ranges`, so a range change has to repaint even when the text did
    // not change — a highlight toggling colour is exactly that case.
    setNeedsDisplay()
  }

  // MARK: - Layout

  /**
   Keep the text container's HEIGHT unbounded, whatever UITextView does with it.

   A UITextView with scrolling off sizes its container to its own bounds (`heightTracksTextView`), and
   TextKit lays out only the line fragments that fit in the container. This view's height comes from
   `measureHeight` (ceil of the used rect), but Yoga then snaps the frame to the pixel grid by its
   ABSOLUTE position, so a paragraph can end up a fraction of a point shorter than measured. The last
   line no longer fits, is never laid out, and neither UITextView nor `draw(_:)` paints it — its words
   and their underlines simply absent, with the space for them still there.

   The most likely cause of Andy's report on App Store build 121 (2 Samuel 9:12, iPhone, dark mode):
   "several folks seeing text 'missing' … fixes itself if you switch from dark to light and back … not
   sure why it only happens on some lines". What the screenshots establish: the paragraph keeps the
   space for its last line, and that line is pure page background — no glyphs in any colour and none
   of its dotted underlines, which `draw(_:)` strokes from the same layout. So the line was never laid
   out, not drawn in the wrong colour. Only some paragraphs, because it depends on where each lands on
   the pixel grid; cleared by the toggle, because any re-layout moves them. The 2026-07 probe for the
   cut-right-side bug logged `textContainer.size` equal to `bounds` on every pass. Not reproduced on a
   simulator (that class of bug never has been), so this is a fix by mechanism, to be confirmed on
   device.
   */
  private func unboundContainerHeight() {
    let container = textView.textContainer
    container.heightTracksTextView = false
    if container.size.height < .greatestFiniteMagnitude {
      container.size = CGSize(width: container.size.width, height: .greatestFiniteMagnitude)
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let previousWidth = textView.frame.width
    textView.frame = bounds
    unboundContainerHeight()

    // Re-lay-out on a width change. Kept because it is correct — Android reconciles the same way
    // (VMTextView.kt:117-121, "Yoga owns the width … Re-apply at the real width rather than trust it") —
    // but note it was NOT the fix for the reported clipping: instrumentation showed the width never
    // changes on the swipe path (bounds == frame == container == contentSize across 300+ passes), so this
    // branch simply never ran there. It does cover the toggle path, which resizes an existing view.
    if abs(previousWidth - bounds.width) > 0.5 {
      invalidateTextLayout()
    }

    // Repaint after layout and again on the next tick. Also not the fix — a repaint of a fully laid-out
    // block still left the text cut, which is what pointed at drawing rather than layout. Retained
    // because it is cheap, coalesced, and keeps the underline pass in step with any late geometry change.
    schedulePostLayoutRepaint()

    reportTextLayout()
  }

  /**
   Drop the cached glyph layout and force a repaint at the current width.

   `invalidateDisplay` is separate from `invalidateLayout` on purpose: recomputing where glyphs go does
   not by itself repaint them, and the blank-right-side symptom is a paint problem. `setNeedsDisplay()`
   covers OUR `draw(_:)` too, since the underline pass reads the same layout and would otherwise stroke
   lines at the previous width's coordinates.

   The container size is deliberately NOT assigned here — `widthTracksTextView` (set in init) already
   makes it follow the text view, and assigning it manually fights that tracking.
   */
  /// Set while a deferred repaint is queued, so a burst of layout passes queues exactly one.
  private var repaintScheduled = false

  /**
   Force the text to repaint now and again on the next runloop tick.

   `invalidateDisplay` over the whole range is what makes the layout manager re-render glyphs rather than
   reuse whatever it already put on screen; `setNeedsDisplay()` on both this view and the text view covers
   our underline pass and the text itself. This is deliberately unconditional — the failure happens with
   perfectly consistent geometry, so there is no condition to key off.
   */
  private func schedulePostLayoutRepaint() {
    repaintNow()
    guard !repaintScheduled else { return }
    repaintScheduled = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.repaintScheduled = false
      self.repaintNow()
    }
  }

  private func repaintNow() {
    guard bounds.width > 0, !spec.text.isEmpty else { return }
    let full = NSRange(location: 0, length: (spec.text as NSString).length)
    textView.layoutManager.invalidateDisplay(forCharacterRange: full)
    textView.setNeedsDisplay()
    setNeedsDisplay()
  }

  private func invalidateTextLayout() {
    guard bounds.width > 0, !spec.text.isEmpty else { return }
    let full = NSRange(location: 0, length: (spec.text as NSString).length)
    textView.layoutManager.invalidateLayout(forCharacterRange: full, actualCharacterRange: nil)
    textView.layoutManager.invalidateDisplay(forCharacterRange: full)

    // Invalidating the layout manager is NOT sufficient, and a captured screenshot proved it:
    // after a rapid toggle every line of text was cut at one hard vertical edge at ~31% of the width
    // while the dotted underlines ran the FULL width. Those underlines come from our own `draw(_:)`
    // reading this same layout manager — so glyph layout was already correct and full-width. The text
    // itself is drawn by the UITextView, which IS a UIScrollView and clips to a `contentSize` derived
    // from the text layout. That contentSize was still the old narrow one, so glyphs past it were never
    // painted. Hence: correct underlines, truncated text.
    //
    // Re-applying the (cached) attributed string is what makes UITextView rebuild its interior,
    // contentSize included — the same "re-apply at the real width rather than trust it" move Android
    // makes in VMTextView.kt:117-121. `layoutIfNeeded` then commits it inside this layout pass rather
    // than a frame later, which is what stops the blank frame from ever being shown.
    //
    // Skipped while a selection is active: re-assigning attributedText clears it, and a width change
    // during an active selection is far rarer than mid-transition ones.
    if textView.selectedRange.length == 0, let attributed = builtText {
      textView.attributedText = attributed
    }
    textView.setNeedsLayout()
    textView.layoutIfNeeded()
    setNeedsDisplay()
  }

  /**
   Report per-line geometry by character offset, for anchoring popovers and tooltips.

   Shape matches the Android payload exactly (`start`, `end`, `x`, `y`, `width`, `height`,
   `baseline`) because `TextLineLayout` in src/types.ts is what both feed, and the lexicon popover's
   positioning code is shared.
   */
  private func reportTextLayout() {
    guard !isReportingLayout, bounds.width > 0, !spec.text.isEmpty else { return }
    isReportingLayout = true
    defer { isReportingLayout = false }

    let layoutManager = textView.layoutManager
    let container = textView.textContainer
    layoutManager.ensureLayout(for: container)

    var lines: [[String: Any]] = []
    var glyphIndex = 0
    let glyphCount = layoutManager.numberOfGlyphs

    while glyphIndex < glyphCount {
      var lineRange = NSRange(location: 0, length: 0)
      let rect = layoutManager.lineFragmentUsedRect(
        forGlyphAt: glyphIndex, effectiveRange: &lineRange
      )
      let charRange = layoutManager.characterRange(forGlyphRange: lineRange, actualGlyphRange: nil)
      // Baseline as a distance from the line's TOP, matching Android, rather than iOS's
      // ascender-relative convention — otherwise a shared popover anchor lands a line off.
      let baseline = layoutManager.location(forGlyphAt: lineRange.location).y

      lines.append([
        "start": charRange.location,
        "end": charRange.location + charRange.length,
        "x": rect.origin.x,
        "y": rect.origin.y,
        "width": rect.width,
        "height": rect.height,
        "baseline": baseline,
      ])
      glyphIndex = NSMaxRange(lineRange)
    }

    onTextLayout(["lines": lines])
  }

  // MARK: - Drawing

  /**
   Draw the custom underlines.

   Beneath the text, in `draw(_:)` on the container rather than the text view, so the text view's own
   rendering composites on top without the underline being clipped to a glyph run.

   `NSUnderlineStyle` is not used for the reason given in VMTextSpec: it cannot do hairline dotted
   gold at a fractional thickness, and the lexicon design needs exactly that.
   */
  override func draw(_ rect: CGRect) {
    super.draw(rect)
    guard let context = UIGraphicsGetCurrentContext(), !spec.text.isEmpty else { return }

    let layoutManager = textView.layoutManager
    let container = textView.textContainer
    layoutManager.ensureLayout(for: container)
    let nsText = spec.text as NSString

    drawHighlights(in: context, layoutManager: layoutManager, container: container, text: nsText)

    for range in spec.ranges {
      guard let style = range.underlineStyle, !style.isEmpty else { continue }
      let start = min(max(range.start, 0), nsText.length)
      let end = min(max(range.end, start), nsText.length)
      if end <= start { continue }

      let charRange = NSRange(location: start, length: end - start)
      let glyphRange = layoutManager.glyphRange(forCharacterRange: charRange, actualCharacterRange: nil)

      context.saveGState()
      context.setStrokeColor(range.underlineColor.cgColor)
      context.setLineWidth(range.underlineThicknessPt)
      if style == "dotted" {
        // Phase 0 with a dot/gap pair scaled to thickness, so a hairline reads as dots rather than
        // as a dashed line at small sizes.
        context.setLineDash(phase: 0, lengths: [range.underlineThicknessPt, range.underlineThicknessPt * 2])
      } else if style == "dashed" {
        context.setLineDash(phase: 0, lengths: [range.underlineThicknessPt * 4, range.underlineThicknessPt * 3])
      }

      // A range can wrap, so stroke per line fragment rather than one rect for the whole range.
      layoutManager.enumerateLineFragments(forGlyphRange: glyphRange) { _, usedRect, _, lineGlyphRange, _ in
        let intersection = NSIntersectionRange(glyphRange, lineGlyphRange)
        guard intersection.length > 0 else { return }
        let segment = layoutManager.boundingRect(forGlyphRange: intersection, in: container)
        // Just below the used rect's baseline area; half the thickness keeps a fractional width
        // centred on a device pixel rather than straddling two.
        let y = usedRect.maxY - range.underlineThicknessPt
        context.move(to: CGPoint(x: segment.minX, y: y))
        context.addLine(to: CGPoint(x: segment.maxX, y: y))
        context.strokePath()
      }
      context.restoreGState()
    }

    // Draw the GLYPHS ourselves, after the underlines so the text sits on top.
    //
    // This is the fix, and it is the one the evidence pointed at from the first screenshot. UITextView
    // does not paint text it has already laid out. Proven, not assumed: `firstUnlaidCharacterIndex()`
    // reports the FULL string length for every block (271 of 271, 264 of 264, …) with
    // `hasNonContiguousLayout = no`, while the screen still showed lines cut mid-word. Layout complete,
    // paint incomplete.
    //
    // Everything else was ruled out by measurement first: TextKit 2's viewport (`tk2=no`), a width or
    // contentSize mismatch (`bounds == frame == container == contentSize` across 300+ passes), stale paint
    // (an unconditional repaint plus a deferred tick changed nothing), and lazy layout (this probe).
    //
    // The tell was always the dotted underlines: complete in EVERY failed capture, from this same layout
    // manager and this same string. Our drawing works; UITextView's does not. So we draw the text too, and
    // Android does the equivalent — it owns its layout and pins it for measurement parity.
    //
    // Origin `.zero` is correct because `textContainerInset` is zeroed, `lineFragmentPadding` is 0 and the
    // text view's frame is this view's bounds, so container coordinates and view coordinates coincide —
    // the same assumption the underline pass above already relies on.
    //
    // UITextView still paints whatever it manages to, on top of this. That is harmless: identical glyphs
    // at identical positions from the same layout, and wherever it paints nothing, ours shows through.
    // Leaving it in place keeps system selection, the loupe and the Copy menu, which is the entire reason
    // this class uses a UITextView rather than a UILabel.
    // `container` and `layoutManager` are already bound at the top of this function by the underline pass.
    let allGlyphs = layoutManager.glyphRange(for: container)
    guard allGlyphs.length > 0 else { return }
    layoutManager.drawBackground(forGlyphRange: allGlyphs, at: .zero)
    layoutManager.drawGlyphs(forGlyphRange: allGlyphs, at: .zero)
  }

  /**
   Paint every range's background as a rounded rectangle per line, hugging the glyphs.

   Vertically it runs from the font's ascender to its descender around the line's baseline, plus a
   hair of padding, instead of over the whole line fragment: with an exact line height TextKit puts the
   extra leading above the text, so a fragment-sized box sat high and cut the descenders off. Each line
   a range wraps onto gets its own rounded piece, like a highlighter pass per line.
   */
  private func drawHighlights(
    in context: CGContext,
    layoutManager: NSLayoutManager,
    container: NSTextContainer,
    text nsText: NSString
  ) {
    let storage = textView.textStorage
    let fallbackFont = vmFont(family: spec.fontFamily, size: spec.fontSizePt, bold: false, italic: false)
    let viewWidth = bounds.width
    for range in spec.ranges {
      guard let color = range.backgroundColor else { continue }
      let start = min(max(range.start, 0), nsText.length)
      let end = min(max(range.end, start), nsText.length)
      if end <= start { continue }
      let glyphRange = layoutManager.glyphRange(
        forCharacterRange: NSRange(location: start, length: end - start), actualCharacterRange: nil
      )
      context.saveGState()
      context.setFillColor(color.cgColor)
      layoutManager.enumerateLineFragments(forGlyphRange: glyphRange) { lineRect, _, _, lineGlyphs, _ in
        var piece = NSIntersectionRange(glyphRange, lineGlyphs)
        guard piece.length > 0 else { return }
        // A trailing space at a wrap is part of the range but not something to paint.
        while piece.length > 0 {
          let last = layoutManager.characterIndexForGlyph(at: NSMaxRange(piece) - 1)
          guard last < nsText.length,
                let scalar = UnicodeScalar(nsText.character(at: last)),
                CharacterSet.whitespaces.contains(scalar) else { break }
          piece.length -= 1
        }
        guard piece.length > 0 else { return }
        let charIndex = layoutManager.characterIndexForGlyph(at: piece.location)
        let font = (storage.attribute(.font, at: charIndex, effectiveRange: nil) as? UIFont)
          ?? fallbackFont
        let baseline = lineRect.minY + layoutManager.location(forGlyphAt: piece.location).y
        let bounds = layoutManager.boundingRect(forGlyphRange: piece, in: container)
        // Kept inside the view: a highlight starting a line would otherwise lose its left corner to
        // the view's edge, since the padding reaches past x = 0.
        var rect = vmHighlightRect(
          minX: bounds.minX, maxX: bounds.maxX, baseline: baseline,
          ascender: font.ascender, descender: font.descender, fontSize: font.pointSize
        )
        let left = max(rect.minX, 0)
        let right = min(rect.maxX, viewWidth)
        rect.origin.x = left
        rect.size.width = max(right - left, 0)
        let radius = vmHighlightCornerRadius(for: rect, fontSize: font.pointSize)
        context.addPath(UIBezierPath(roundedRect: rect, cornerRadius: radius).cgPath)
        context.fillPath()
      }
      context.restoreGState()
    }
  }

  // MARK: - Interaction

  @objc private func handleTap(_ recognizer: UITapGestureRecognizer) {
    // A tap that lands while text is selected should dismiss the selection rather than be reported
    // as a fresh tap — the same "tap away to dismiss" behaviour the operator asked for on Android.
    if let selected = textView.selectedTextRange, !selected.isEmpty {
      textView.selectedTextRange = nil
      return
    }

    let point = recognizer.location(in: textView)

    let offset = characterOffset(at: point)
    guard offset >= 0 else { return }

    // LAST interactive range containing the offset wins. Ranges are emitted sorted by layer, so the
    // last match is the highest layer and a lexicon word inside a highlight opens the lexicon, which
    // is what the JS side documents and what Android has always done. This loop used to run forwards
    // and return the FIRST match, which is the lowest layer, so the same tap opened the highlight
    // here and the word card there.
    for (index, range) in spec.ranges.enumerated().reversed() where range.interactive {
      if offset >= range.start, offset < range.end {
        onRangeTap(["index": index, "charOffset": offset])
        return
      }
    }
    onTextPress(["charOffset": offset, "x": point.x, "y": point.y])
  }

  /// Nearest character offset to a point, or -1 when the point is outside the text.
  private func characterOffset(at point: CGPoint) -> Int {
    let layoutManager = textView.layoutManager
    let container = textView.textContainer
    layoutManager.ensureLayout(for: container)

    // Snap y to its line BEFORE resolving x, which is what Android does with
    // getLineForVertical + getOffsetForHorizontal. Without this, `glyphIndex(for:in:)` finds the
    // nearest glyph in TWO dimensions, so a tap in the leading above a short glyph resolves to the
    // line above. That matters most for a verse number, whose target is only as tall as its line
    // unless the whole line band maps to it.
    var resolved = point
    let allGlyphs = NSRange(location: 0, length: layoutManager.numberOfGlyphs)
    layoutManager.enumerateLineFragments(forGlyphRange: allGlyphs) { rect, _, _, _, stop in
      if point.y >= rect.minY, point.y <= rect.maxY {
        resolved.y = rect.midY
        stop.pointee = true
      }
    }

    var fraction: CGFloat = 0
    let glyphIndex = layoutManager.glyphIndex(for: resolved, in: container, fractionOfDistanceThroughGlyph: &fraction)
    guard layoutManager.numberOfGlyphs > 0 else { return -1 }
    let charIndex = layoutManager.characterIndexForGlyph(at: glyphIndex)
    // `glyphIndex(for:)` clamps to the nearest glyph rather than failing, so a tap past the last line
    // reports the final character. That matches Android's behaviour and is what the caller wants:
    // "which verse did I tap" has an answer even for a tap in the trailing whitespace.
    return charIndex
  }

  /// Emit a selection only when it actually changed.
  ///
  /// Mirrors the Android view's `lastSelStart`/`lastSelEnd`, and exists for the same measured reason:
  /// on Android, `receiveEvent('topSelectionChange')` fired **1254 times in six seconds** across three
  /// view toggles (1518 `text.selectionEvent` counted on the JS side in one session), overwhelmingly
  /// "still nothing selected" for views that never had a selection. Cheap natively, but every one
  /// crosses into JS.
  ///
  /// UIKit is at least as chatty as Android here — `textViewDidChangeSelection` fires on caret moves
  /// and on every `attributedText` assignment — so shipping the dedup on only one platform would mean
  /// the two behave differently for no reason.
  fileprivate func handleSelectionChanged() {
    var start = -1
    var end = -1
    if let selected = textView.selectedTextRange {
      let from = textView.offset(from: textView.beginningOfDocument, to: selected.start)
      let to = textView.offset(from: textView.beginningOfDocument, to: selected.end)
      // A caret reports start == end; normalise to -1/-1 so JS gets one unambiguous
      // "nothing selected" signal rather than having to know the convention.
      if from != to {
        start = from
        end = to
      }
    }
    guard start != lastSelStart || end != lastSelEnd else { return }
    lastSelStart = start
    lastSelEnd = end
    onSelectionChange(["start": start, "end": end])
  }
}

extension VMTextView: UITextViewDelegate {
  /// Editing is off; this view is selectable but not editable.
  func textViewShouldBeginEditing(_ textView: UITextView) -> Bool { false }

  /// The only route by which UITextView reports a selection change — see the note in `init`.
  func textViewDidChangeSelection(_ textView: UITextView) {
    handleSelectionChanged()
    if #unavailable(iOS 16.0) {
      installLegacyMenuItems()
    }
  }

  /// iOS 16+: the app's items and nothing of the system's, except Copy when the app has none.
  ///
  /// Andy asked for the rest to go (2026-11-01): Writing Tools, Look Up, Translate, Search Web and
  /// Share… crowded the app's items, and Share… sent bare text, so the share sheet showed a generic
  /// text icon instead of VerseMate's. The reader supplies its own Copy and Share (with the verse
  /// reference and a link), so there the menu is exactly the app's list, in its order.
  ///
  /// `range` is the selection the menu is for, captured when the menu opens, so the action reports
  /// exactly what the reader saw selected even if the selection moves afterwards.
  @available(iOS 16.0, *)
  func textView(
    _ textView: UITextView,
    editMenuForTextIn range: NSRange,
    suggestedActions: [UIMenuElement]
  ) -> UIMenu? {
    guard !selectionActions.isEmpty, range.length > 0 else { return nil }
    let action: ((id: String, label: String)) -> UIAction = { item in
      UIAction(title: item.label) { [weak self] _ in
        self?.dispatchSelectionAction(id: item.id, range: range)
      }
    }
    let row = selectionActions.filter { !moreActionIds.contains($0.id) }.map(action)
    let behindArrow = selectionActions.filter { moreActionIds.contains($0.id) }.map(action)
    // The arrow is a submenu of only the rest, so opening it shows Note and Share — not iOS's own
    // overflow, which re-lists every item (Andy, 2026-11-02).
    let more: [UIMenuElement] = behindArrow.isEmpty
      ? []
      : [UIMenu(title: "", image: UIImage(systemName: "chevron.forward"), children: behindArrow)]
    let appCopies = selectionActions.contains { $0.id == Self.appCopyActionId }
    return UIMenu(children: row + (appCopies ? [] : Self.copyOnly(suggestedActions)) + more)
  }

  /// An app action with this id replaces the system's Copy.
  private static let appCopyActionId = "copy"

  /// The system's Copy command (localized, with its icon), wherever it sits in the suggested menu tree.
  @available(iOS 16.0, *)
  private static func copyOnly(_ elements: [UIMenuElement]) -> [UIMenuElement] {
    elements.compactMap { element in
      if let command = element as? UICommand {
        return command.action == #selector(UIResponderStandardEditActions.copy(_:)) ? command : nil
      }
      if let menu = element as? UIMenu {
        let kept = copyOnly(menu.children)
        return kept.isEmpty ? nil : menu.replacingChildren(kept)
      }
      return nil
    }
  }
}

// MARK: - Selection menu before iOS 16

/// The reader's text view. Only exists for iOS 15's menu, which lists every action the first responder
/// says it can perform: with the app's items present, the text view's own (Look Up, Share…, Select All)
/// are refused, leaving the app's items and Copy. iOS 16+ trims the menu in `editMenuForTextIn`.
final class VMMenuTextView: UITextView {
  var trimsSystemMenu = false
  /// False when the app supplies its own Copy, which then replaces the system's.
  var keepsSystemCopy = true

  override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
    if #unavailable(iOS 16.0), trimsSystemMenu,
      !(keepsSystemCopy && action == #selector(UIResponderStandardEditActions.copy(_:))),
      // The app's items are implemented on VMTextView, not here: those still go up the chain.
      responds(to: action)
    {
      return false
    }
    return super.canPerformAction(action, withSender: sender)
  }
}

/// iOS 15 has no `editMenuForTextIn`; its menu is `UIMenuController`, which takes items with fixed
/// selectors. Five slots cover the app's actions (the reader uses all five). The text view is first responder,
/// so UIKit validates and sends these up the responder chain to this view, its superview.
extension VMTextView {
  private static let legacySelectors: [Selector] = [
    #selector(VMTextView.vmSelectionAction0),
    #selector(VMTextView.vmSelectionAction1),
    #selector(VMTextView.vmSelectionAction2),
    #selector(VMTextView.vmSelectionAction3),
    #selector(VMTextView.vmSelectionAction4),
  ]

  fileprivate func canPerformLegacyAction(_ action: Selector) -> Bool? {
    guard let slot = Self.legacySelectors.firstIndex(of: action) else { return nil }
    return slot < selectionActions.count && textView.selectedRange.length > 0
  }

  fileprivate func installLegacyMenuItems() {
    guard textView.selectedRange.length > 0 else { return }
    UIMenuController.shared.menuItems = zip(selectionActions, Self.legacySelectors).map {
      UIMenuItem(title: $0.0.label, action: $0.1)
    }
  }

  @objc fileprivate func vmSelectionAction0() { performLegacySelectionAction(0) }
  @objc fileprivate func vmSelectionAction1() { performLegacySelectionAction(1) }
  @objc fileprivate func vmSelectionAction2() { performLegacySelectionAction(2) }
  @objc fileprivate func vmSelectionAction3() { performLegacySelectionAction(3) }
  @objc fileprivate func vmSelectionAction4() { performLegacySelectionAction(4) }

  private func performLegacySelectionAction(_ slot: Int) {
    guard slot < selectionActions.count else { return }
    dispatchSelectionAction(id: selectionActions[slot].id, range: textView.selectedRange)
  }
}
