/**
 * Whether this phone folds (iPhone Duo), by its model identifier.
 *
 * Not `expo-hinge`'s `isAvailable()`: that is true on every device running iOS 27.1 or later (it means the
 * hinge API exists, not that the device has a hinge), so gating on it kept the fold probe on every iPhone.
 */
import * as Device from 'expo-device';

/** Model identifiers of foldable iPhones. iPhone Duo = iPhone19,4 (Xcode's iPhone Duo simulator profile). */
export const FOLDABLE_MODELS: ReadonlySet<string> = new Set(['iPhone19,4']);

export function isFoldable(modelId: string | null | undefined = Device.modelId): boolean {
  return modelId != null && FOLDABLE_MODELS.has(modelId);
}
