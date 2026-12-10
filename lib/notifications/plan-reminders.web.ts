import type { Run } from '@/lib/reading-plans/types';

export async function syncPlanReminder(_run: Pick<Run, 'subscriptionId'>, _now?: Date): Promise<void> {}

export async function removePlanReminder(_subscriptionId: string): Promise<void> {}

export async function clearPlanReminders(): Promise<void> {}

export async function refreshPlanReminders(): Promise<void> {}
