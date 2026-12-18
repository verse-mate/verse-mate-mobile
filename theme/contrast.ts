/**
 * WCAG contrast between two `#rrggbb` colours, and the choice of whichever of two inks reads
 * better on a given background.
 */

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

export function readableInk(background: string, dark: string, light: string): string {
  return contrastRatio(dark, background) >= contrastRatio(light, background) ? dark : light;
}
