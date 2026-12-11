import { requireOptionalNativeModule } from 'expo-modules-core';

type ExactAlarmsModule = {
  canScheduleExactAlarms(): boolean;
  openExactAlarmSettings(): void;
};

const native = requireOptionalNativeModule<ExactAlarmsModule>('ExactAlarms');

export function exactAlarmsAllowed(): boolean {
  return native ? native.canScheduleExactAlarms() : true;
}

export function openExactAlarmSettings(): void {
  native?.openExactAlarmSettings();
}
