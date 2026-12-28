import { trailSpring } from '@/components/ui/SwitcherSlide';
import { animations } from '@/theme/tokens';

const token = animations.tabSlide.spring;

/** How far past its target a spring goes, in points, for a move of `distance` points. */
const overshoot = (
  { damping, stiffness, mass }: { damping: number; stiffness: number; mass: number },
  distance: number
) => {
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  return zeta >= 1 ? 0 : distance * Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
};

describe('the tab pill settling into place', () => {
  it('keeps the token spring where the distance is unknown or short, as on the header toggle', () => {
    expect(trailSpring(0)).toBe(token);
    expect(trailSpring(60)).toBe(token);
  });

  it('passes its place by no more than a few points on a full-width switcher', () => {
    // Memorize's two tabs on a phone: about 190 points apart
    expect(overshoot(token, 190)).toBeGreaterThan(6);
    const spring = trailSpring(190);
    expect(overshoot(spring, 190)).toBeCloseTo(animations.tabSlide.overshoot, 5);
    expect(spring.stiffness).toBe(token.stiffness);
  });
});
