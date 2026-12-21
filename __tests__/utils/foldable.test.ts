import { FOLDABLE_MODELS, isFoldable } from '@/utils/foldable';

describe('isFoldable', () => {
  it('is true only for a foldable iPhone model', () => {
    expect(isFoldable('iPhone19,4')).toBe(true); // iPhone Duo
    expect(isFoldable('iPhone17,2')).toBe(false); // iPhone 16 Pro Max
    expect(isFoldable(null)).toBe(false);
    expect(FOLDABLE_MODELS.has('iPhone19,4')).toBe(true);
  });

  it('reads the running device by default, which the jest mock leaves unset', () => {
    expect(isFoldable()).toBe(false);
  });
});
