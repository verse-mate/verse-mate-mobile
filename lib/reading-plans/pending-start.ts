let pendingSlug: string | null = null;

export function holdPlanStart(slug: string): void {
  pendingSlug = slug;
}

export function dropPlanStart(): void {
  pendingSlug = null;
}

export function takePlanStart(slug: string): boolean {
  if (pendingSlug !== slug) return false;
  pendingSlug = null;
  return true;
}
