import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { NotificationsOff } from '@/components/reading-plans/notifications-off';
import { SwitchRow } from '@/components/reading-plans/rows';
import {
  Card,
  Chevron,
  RowCard,
  SecondaryButton,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { useOnceAllowed } from '@/hooks/use-once-allowed';
import {
  trackReadingPlanReminderPermissionDenied,
  trackReadingPlanReminderSet,
} from '@/lib/analytics/reading-plan-events';
import { requestNotificationPermission } from '@/lib/notifications/notification-permission';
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

  useOnceAllowed(notice === 'refused', () => setNotice(null));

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
        <SwitchRow
          last={!on}
          title={t('reading_plans.reminder.dailyReminder')}
          hint={t('reading_plans.reminder.dailyReminderHint')}
          on={on}
          busy={busy}
          onPress={() => void toggle()}
          testID="plan-reminder-row"
        />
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
        <NotificationsOff
          message={t('reading_plans.reminder.refused')}
          testID="plan-reminder-open-settings"
        />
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
  message: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: pageSpecs.boxPadding,
    alignItems: 'flex-start',
  },
  messageBlock: { paddingBottom: pageSpecs.boxPadding },
  messageAction: { paddingHorizontal: pageSpecs.boxPadding },
});
