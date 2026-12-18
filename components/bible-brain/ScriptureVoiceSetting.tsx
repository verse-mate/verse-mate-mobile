/**
 * "Narration voice" in Settings, under Language Preferences.
 *
 * There is still no audio-*language* picker: the voices offered are the ones
 * Bible Brain has for the language of the translation being read. What this
 * adds is the choice *within* that language, which until now only existed
 * implicitly — the app picked one and the only place you could see the others
 * was the downloads screen.
 *
 * Offline, the list narrows to voices with chapters actually on disk. Showing
 * a voice that cannot play is worse than a short list, and "why is this one
 * greyed out" is answered by the row itself rather than by a toast after the
 * tap.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useScriptureDownload } from '@/hooks/bible-brain/use-scripture-download';
import { useScriptureForVersion } from '@/hooks/bible-brain/use-scripture-for-version';
import { pickAudioFileset } from '@/hooks/bible-brain/use-scripture-versions';
import { useScriptureVoice } from '@/hooks/bible-brain/use-scripture-voice';
import type { ScriptureVersion } from '@/lib/bible-brain/api';
import { isSameTranslation } from '@/lib/bible-brain/language';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  iconSizes,
  iconSpecs,
  interaction,
  lineHeights,
  radii,
  spacing,
} from '@/theme/tokens';

/** Both filesets of a version, NT and OT, ignoring the ones it does not have. */
function filesetsOf(version: ScriptureVersion): string[] {
  return (['NT', 'OT'] as const)
    .map((testament) => pickAudioFileset(version, testament))
    .filter((id): id is string => id !== null);
}

export function ScriptureVoiceSetting() {
  const { colors } = useTheme();
  const { isOnline } = useOfflineContext();
  const { versions, preferred, language, readingVersionKey, isLoading, unavailableForLanguage } =
    useScriptureForVersion();
  const { voiceAbbr, setVoiceAbbr } = useScriptureVoice();
  const { downloadedChapters } = useScriptureDownload();

  const [expanded, setExpanded] = useState(false);
  const [downloadedAbbrs, setDownloadedAbbrs] = useState<Set<string> | null>(null);

  const narrated = useMemo(
    () => versions.filter((version) => version.audio_filesets.length > 0),
    [versions]
  );

  // Which voices have anything on disk. Needed to render the offline list, and
  // worth showing online too — it is the difference between instant playback
  // and a network round-trip per chapter.
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      narrated.map(async (version) => {
        for (const filesetId of filesetsOf(version)) {
          const chapters = await downloadedChapters(filesetId);
          if (chapters.length > 0) return version.abbr;
        }
        return null;
      })
    ).then((hits) => {
      if (cancelled) return;
      const next = new Set(hits.filter((abbr): abbr is string => abbr !== null));
      // Belt and braces against a render loop: a fresh Set is a new object
      // every time, so setting it unconditionally re-renders even when
      // nothing on disk has changed.
      setDownloadedAbbrs((prev) =>
        prev && prev.size === next.size && [...next].every((abbr) => prev.has(abbr)) ? prev : next
      );
    });
    return () => {
      cancelled = true;
    };
  }, [narrated, downloadedChapters]);

  const selectable = useMemo(() => {
    if (isOnline) return narrated;
    if (!downloadedAbbrs) return [];
    return narrated.filter((version) => downloadedAbbrs.has(version.abbr));
  }, [isOnline, narrated, downloadedAbbrs]);

  if (isLoading) {
    return (
      <View style={styles.stateBlock} testID="scripture-voice-loading">
        <ActivityIndicator color={colors.goldText} />
      </View>
    );
  }

  // Nothing to choose between — say why rather than showing an empty control.
  if (!language || unavailableForLanguage || narrated.length === 0) {
    return (
      <View style={styles.stateBlock}>
        <Text style={[styles.stateText, { color: colors.textSecondary }]}>
          {language
            ? 'No narrated audio is available for this language yet.'
            : 'Narration is not offered for the language of your Bible version.'}
        </Text>
      </View>
    );
  }

  const summary = voiceAbbr
    ? (narrated.find((v) => v.abbr === voiceAbbr)?.name ?? voiceAbbr)
    : `Automatic${preferred ? ` · ${preferred.name}` : ''}`;

  const renderRow = (
    key: string,
    title: string,
    meta: string | null,
    selected: boolean,
    onPress: () => void
  ) => (
    <Pressable
      key={key}
      testID={`scripture-voice-option-${key}`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { borderBottomColor: colors.borderSecondary },
        // Selected like every other picker in Settings: grey fill, gold text
        selected && { backgroundColor: colors.control },
        pressed && { opacity: interaction.pressedOpacity },
      ]}
    >
      <View style={styles.optionText}>
        <Text
          style={[styles.optionTitle, { color: selected ? colors.goldText : colors.textPrimary }]}
          numberOfLines={2}
        >
          {title}
        </Text>
        {meta ? (
          <Text style={[styles.optionMeta, { color: colors.textSecondary }]}>{meta}</Text>
        ) : null}
      </View>
      {selected ? <Icon name="checkmark" size={iconSizes.control} color={colors.goldText} /> : null}
    </Pressable>
  );

  return (
    <View testID="scripture-voice-setting">
      <Tappable
        testID="scripture-voice-toggle"
        accessibilityRole="button"
        accessibilityLabel={`Narration voice, currently ${summary}`}
        accessibilityState={{ expanded }}
        style={[
          styles.selectButton,
          // The same box as the pickers above it on the settings page
          { borderColor: colors.borderSecondary },
          fieldSurfaceOf(colors, colors.card),
        ]}
        onPress={() => setExpanded(!expanded)}
      >
        {/* The "Narration voice" label sits above the box, like every other field on the page */}
        <Text style={[styles.selectValue, { color: colors.textPrimary }]} numberOfLines={1}>
          {summary}
        </Text>
        <Icon
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={iconSpecs.chevronSize}
          color={colors.textSecondary}
        />
      </Tappable>

      {expanded ? (
        <View
          style={[
            styles.picker,
            { borderColor: colors.borderSecondary },
            fieldSurfaceOf(colors, colors.card),
          ]}
          testID="scripture-voice-picker"
        >
          {!isOnline && selectable.length === 0 ? (
            <Text style={[styles.stateText, { color: colors.textSecondary, padding: spacing.md }]}>
              You are offline and no narration has been downloaded yet.
            </Text>
          ) : (
            <ScrollView style={styles.pickerScroll} nestedScrollEnabled>
              {renderRow(
                'automatic',
                'Automatic',
                preferred ? `Currently ${preferred.name}` : 'Matches your translation',
                voiceAbbr === null,
                () => {
                  void setVoiceAbbr(null);
                  setExpanded(false);
                }
              )}
              {selectable.map((version) => {
                const bits = [
                  readingVersionKey && isSameTranslation(version.abbr, readingVersionKey)
                    ? 'your version'
                    : null,
                  version.has_verse_timing ? 'follows along' : null,
                  downloadedAbbrs?.has(version.abbr)
                    ? 'downloaded'
                    : version.offline_capable
                      ? 'can be downloaded'
                      : 'streaming only',
                ].filter(Boolean);
                return renderRow(
                  version.abbr,
                  version.name,
                  bits.join(' · '),
                  voiceAbbr === version.abbr,
                  () => {
                    void setVoiceAbbr(version.abbr);
                    setExpanded(false);
                  }
                );
              })}
            </ScrollView>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stateBlock: { paddingVertical: spacing.md, alignItems: 'center' },
  stateText: {
    fontSize: fontSizes.bodySmall,
    textAlign: 'center',
    lineHeight: lineHeights.bodySmall,
  },
  selectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: controlSpecs.radius,
    borderWidth: 1,
    minHeight: controlSpecs.height,
  },
  selectValue: { flex: 1, fontSize: fontSizes.body },
  picker: { marginTop: spacing.sm, borderRadius: radii.lg, borderWidth: 1, overflow: 'hidden' },
  pickerScroll: { maxHeight: 280 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { fontSize: fontSizes.body, lineHeight: lineHeights.body },
  optionMeta: { fontSize: fontSizes.caption },
});
