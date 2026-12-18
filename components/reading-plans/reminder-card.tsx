import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import {
  Card,
  Chevron,
  RowCard,
  SecondaryButton,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Switch } from '@/components/ui/Switch';
import { Tappable } from '@/components/ui/Tappable';
import {
  trackReadingPlanReminderPermissionDenied,
  trackReadingPlanReminderSet,
} from '@/lib/analytics/reading-plan-events';
import {
  isGranted,
  requestNotificationPermission,
} from '@/lib/notifications/notification-permission';
import {
  canAddPlanReminder,
  loadPlanReminder,
  nextQuarterHour,
  type ReminderTime,
  removePlanReminder,
  setPlanReminder,
} from '@/lib/notifications/plan-reminders';
import type { Run } from '@/lib/reading-plans/types';
import { exactAlarmsAllowed, openExactAlarmSettings } from '@/modules/exact-alarms';
import { pageSpecs, spacing } from '@/theme/tokens';

type Notice = 'refused' | 'limit' | 'time-failed' | null;

const asDate = ({ hour, minute }: ReminderTime) => {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date;
};

export function ReminderCard({ run }: { run: Run }) {
  const { t, i18n } = useTranslation();
  const { colors, mode } = usePalette();
  const id = run.subscriptionId;
  const [time, setTime] = useState<ReminderTime | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exact, setExact] = useState(exactAlarmsAllowed);
  const saved = useRef<ReminderTime | null>(null);
  const wanted = useRef<ReminderTime | null>(null);
  const saving = useRef(false);

  useEffect(() => {
    let live = true;
    const showSaved = (value: ReminderTime | null) => {
      saved.current = value;
      setTime(value);
    };
    loadPlanReminder(id).then((stored) => {
      if (!live) return;
      if (stored === 'permission-off') setNotice('refused');
      else showSaved(stored);
    });
    return () => {
      live = false;
    };
  }, [id]);

  useEffect(() => {
    if (notice !== 'refused') return;
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') return;
      if (isGranted(await Notifications.getPermissionsAsync())) setNotice(null);
    });
    return () => subscription.remove();
  }, [notice]);

  const needsExact = time !== null && !exact;

  useEffect(() => {
    if (!needsExact) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setExact(exactAlarmsAllowed());
    });
    return () => subscription.remove();
  }, [needsExact]);

  const turnOn = async () => {
    if (!(await canAddPlanReminder(id))) {
      setNotice('limit');
      return;
    }
    if (!(await requestNotificationPermission())) {
      setNotice('refused');
      trackReadingPlanReminderPermissionDenied();
      return;
    }
    const next = nextQuarterHour(new Date());
    if ((await setPlanReminder(run, next)) === 'limit') {
      setNotice('limit');
      return;
    }
    setNotice(null);
    setExact(exactAlarmsAllowed());
    saved.current = next;
    setTime(next);
    trackReadingPlanReminderSet({ slug: run.slug, enabled: true });
  };

  const turnOff = async () => {
    await removePlanReminder(id);
    saved.current = null;
    setTime(null);
    setPicking(false);
    trackReadingPlanReminderSet({ slug: run.slug, enabled: false });
  };

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await (time ? turnOff() : turnOn());
    } finally {
      setBusy(false);
    }
  };

  const saveWanted = async () => {
    saving.current = true;
    try {
      while (wanted.current && wanted.current !== saved.current) {
        const next = wanted.current;
        try {
          await setPlanReminder(run, next);
          saved.current = next;
        } catch {
          wanted.current = null;
          setTime(saved.current);
          setNotice('time-failed');
        }
      }
    } finally {
      saving.current = false;
    }
  };

  const pick = (date: Date) => {
    const next = { hour: date.getHours(), minute: date.getMinutes() };
    wanted.current = next;
    setNotice((current) => (current === 'time-failed' ? null : current));
    setTime(next);
    if (!saving.current) void saveWanted();
  };

  const onPicked = (event: DateTimePickerEvent, date?: Date) => {
    if (event.type === 'set' && date) pick(date);
  };

  const openPicker = () => {
    if (!time) return;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: asDate(time), mode: 'time', onChange: onPicked });
    } else {
      setPicking((open) => !open);
    }
  };

  const on = time !== null;
  const label = time
    ? asDate(time).toLocaleTimeString(i18n.language, { hour: 'numeric', minute: '2-digit' })
    : '';

  return (
    <View style={styles.section}>
      <Card>
        <Tappable
          accessibilityRole="switch"
          accessibilityLabel={t('reading_plans.reminder.dailyReminder')}
          accessibilityState={{ checked: on, busy }}
          onPress={toggle}
          testID="plan-reminder-row"
          style={[
            styles.switchRow,
            {
              // The same line as between the card's other rows
              borderBottomColor: colors.border,
              borderBottomWidth: on ? StyleSheet.hairlineWidth : 0,
            },
          ]}
        >
          <View style={[styles.flex, styles.switchText]}>
            <Text style={[text.body, { color: colors.textPrimary }]}>
              {t('reading_plans.reminder.dailyReminder')}
            </Text>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {t('reading_plans.reminder.dailyReminderHint')}
            </Text>
          </View>
          {/*
            The same switch as in Settings. The whole row is the switch (it carries the role, the
            label and the tap), so this one only shows the state.
          */}
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Switch value={on} />
          </View>
        </Tappable>
        {on ? (
          <RowCard
            last={!picking}
            label={t('reading_plans.reminder.timeLabel', { time: label })}
            onPress={openPicker}
            testID="plan-reminder-time"
          >
            <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
              {t('reading_plans.reminder.time')}
            </Text>
            <Text style={[text.body, { color: colors.textSecondary }]}>{label}</Text>
            <Chevron />
          </RowCard>
        ) : null}
        {on && picking && time ? (
          <DateTimePicker
            value={asDate(time)}
            mode="time"
            display="spinner"
            themeVariant={mode}
            onChange={onPicked}
          />
        ) : null}
      </Card>
      {needsExact ? (
        <Card style={styles.messageBlock}>
          <View style={styles.message}>
            <Icon name="alarm-outline" size={pageSpecs.rowIconSize} color={colors.textSecondary} />
            <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
              {t('reading_plans.reminder.exactAlarms')}
            </Text>
          </View>
          <View style={styles.messageAction}>
            <SecondaryButton
              title={t('reading_plans.reminder.openSettings')}
              onPress={openExactAlarmSettings}
              testID="plan-reminder-allow-alarms"
            />
          </View>
        </Card>
      ) : null}
      {notice === 'refused' ? (
        <Card style={styles.messageBlock}>
          <View style={styles.message}>
            <Icon
              name="notifications-off-outline"
              size={pageSpecs.rowIconSize}
              color={colors.textSecondary}
            />
            <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
              {t('reading_plans.reminder.refused')}
            </Text>
          </View>
          <View style={styles.messageAction}>
            <SecondaryButton
              title={t('reading_plans.reminder.openSettings')}
              onPress={() => void Linking.openSettings()}
              testID="plan-reminder-open-settings"
            />
          </View>
        </Card>
      ) : null}
      {notice === 'time-failed' && time ? (
        <Card style={styles.message}>
          <Icon
            name="alert-circle-outline"
            size={pageSpecs.rowIconSize}
            color={colors.textSecondary}
          />
          <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
            {t('reading_plans.reminder.timeFailed', { time: label })}
          </Text>
        </Card>
      ) : null}
      {notice === 'limit' ? (
        <Card style={styles.message}>
          <Icon
            name="information-circle-outline"
            size={pageSpecs.rowIconSize}
            color={colors.textSecondary}
          />
          <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
            {t('reading_plans.reminder.limit')}
          </Text>
        </Card>
      ) : null}
      {on ? (
        <Text style={[text.caption, { color: colors.textSecondary }]}>
          {t('reading_plans.reminder.keepOpening')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: pageSpecs.itemGap },
  switchText: { paddingVertical: spacing.md, gap: 2 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: pageSpecs.boxPadding,
    paddingVertical: spacing.md,
  },
  message: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: pageSpecs.boxPadding,
    alignItems: 'flex-start',
  },
  messageBlock: { paddingBottom: pageSpecs.boxPadding },
  messageAction: { paddingHorizontal: pageSpecs.boxPadding },
});
