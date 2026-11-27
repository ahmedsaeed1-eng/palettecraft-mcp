export type Hex = `#${string}`;
type RGB = readonly [number, number, number];
type HSL = readonly [number, number, number];
export const HEX_PATTERN = /^#[\da-fA-F]{6}$/;
export function hex(value: string): Hex {
  if (typeof value !== "string" || !HEX_PATTERN.test(value)) throw new Error("Use an opaque #RRGGBB color.");
  return value.toUpperCase() as Hex;
}
export function rgb(value: string): RGB {
  const n = Number.parseInt(hex(value).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const hueWrap = (n: number) => ((n % 360) + 360) % 360;
export function hsl(value: string): HSL {
  const [r,g,b] = rgb(value).map(c => c / 255) as [number,number,number];
  const m = Math.min(r,g,b), mx = Math.max(r,g,b), delta = mx - m, light = (mx + m) / 2;
  if (delta === 0) return [0, 0, light * 100];
  const saturation = delta / (1 - Math.abs(2 * light - 1));
  const hue = mx === r ? (g - b) / delta : mx === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return [hueWrap(hue * 60), saturation * 100, light * 100];
}
export function fromHsl(hue: number, saturation: number, lightness: number): Hex {
  if (![hue, saturation, lightness].every(Number.isFinite))
    throw new Error("HSL components must be finite numbers.");
  const h = hueWrap(hue) / 60, s = clamp(saturation, 0, 100) / 100, l = clamp(lightness, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(h % 2 - 1)), m = l - c / 2;
  const base = h < 1 ? [c,x,0] : h < 2 ? [x,c,0] : h < 3 ? [0,c,x] : h < 4 ? [0,x,c] : h < 5 ? [x,0,c] : [c,0,x];
  return ("#" + base.map(channel => Math.round((channel + m) * 255).toString(16).padStart(2,"0")).join("").toUpperCase()) as Hex;
}
export function luminance(value: string): number {
  const [r,g,b] = rgb(value).map(byte => {
    const s = byte / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number,number,number];
  return 0.2126*r + 0.7152*g + 0.0722*b;
}
/** WCAG 2 relative luminance contrast for two opaque sRGB colors. */
export function contrast(foreground: string, background: string): number {
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
}
export type Threshold = 3 | 4.5 | 7;
export function roundedRatio(n: number): number {return Number(n.toFixed(3));}
/**
 * Search the same hue/saturation at all 0.1% lightness steps. For multiple
 * backgrounds optimize the minimum contrast. If no candidate meets the target,
 * return the highest-contrast candidate and accurately report failure.
 */
export function adjustForeground(value: string, backgrounds: readonly string[], minimum: Threshold = 4.5) {
  const original = hex(value);
  if (!Array.isArray(backgrounds) || !backgrounds.length) throw new Error("At least one background is required.");
  if (minimum !== 3 && minimum !== 4.5 && minimum !== 7) throw new Error("Unsupported contrast threshold.");
  const normalizedBackgrounds = backgrounds.map(hex);
  const [h,s,l] = hsl(original);
  const backgroundLuminances = normalizedBackgrounds.map(luminance);
  const score = (candidate: Hex) => {
    const a = luminance(candidate);
    return Math.min(...backgroundLuminances.map(b => (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05)));
  };
  const originalScore = score(original);
  if (originalScore >= minimum) return {color: original, ratio: originalScore, passes: true, changed: false};
  let best: {color:Hex; ratio:number; distance:number} | undefined;
  let fallback = {color:original, ratio:originalScore, distance:0};
  for (let i=0;i<=1000;i++) {
    const level = i / 10, candidate = fromHsl(h,s,level), ratio = score(candidate);
    const distance = Math.abs(level-l);
    if (ratio > fallback.ratio || (ratio === fallback.ratio && distance < fallback.distance))
      fallback = {color:candidate,ratio,distance};
    if (ratio >= minimum && (!best || distance < best.distance || (distance === best.distance && ratio > best.ratio)))
      best = {color:candidate,ratio,distance};
  }
  const selected = best ?? fallback;
  return {color:selected.color, ratio:selected.ratio, passes:selected.ratio >= minimum, changed:selected.color !== original};
}
