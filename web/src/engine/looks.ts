/** Color looks: each turns a finished color into another. They are baked into a small cube of colors once, so that any look costs one lookup for every pixel. */
export type RGB = [number, number, number];
export interface Look { id: string; name: string; /** tint of the dark and of the light parts, and how much color and contrast remain */ dark: RGB; light: RGB; color: number; contrast: number; /** how far black is lifted */ lift: number }
export const LOOKS: Look[] = [
  { id: 'film', name: 'Film', dark: [-0.01, 0.006, 0.022], light: [0.03, 0.012, -0.03], color: 0.94, contrast: 1.1, lift: 0.022 },
  { id: 'evening', name: 'Teal and orange', dark: [-0.045, 0.012, 0.045], light: [0.06, 0.008, -0.065], color: 1.12, contrast: 1.08, lift: 0 },
  { id: 'postcard', name: 'Old postcard', dark: [0.05, 0.02, -0.01], light: [0.035, 0.005, -0.1], color: 0.66, contrast: 0.9, lift: 0.07 },
  { id: 'cold', name: 'Winter', dark: [-0.02, 0, 0.035], light: [-0.03, 0.005, 0.035], color: 0.78, contrast: 1.05, lift: 0.01 },
  { id: 'silver', name: 'Black and white', dark: [0, 0, 0], light: [0, 0, 0], color: 0, contrast: 1.2, lift: 0.012 },
];
export const lookOf = (id: unknown) => LOOKS.find((l) => l.id === id) ?? LOOKS[0];
const fit = (x: number) => Math.min(1, Math.max(0, x)), step = (a: number, b: number, x: number) => { const t = fit((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function graded(l: Look, c: RGB): RGB {
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], lit = step(0.25, 0.85, y), ends = Math.min(1, y * 8) * Math.min(1, (1 - y) * 8); // black and white themselves are not tinted
  return c.map((v, i) => { let x = y + (v - y) * l.color; const s = x * x * (3 - 2 * x); x += (s - x) * (l.contrast - 1) * 2; x += (l.dark[i] * (1 - lit) + l.light[i] * lit) * ends; return fit(l.lift + x * (1 - l.lift)); }) as RGB;
}
export const CUBE = 25;
/** The cube of colors as bytes: red runs fastest, then green, then blue. */
export function cube(l: Look, n = CUBE): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n * n * n * 4); let o = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { const c = graded(l, [r / (n - 1), g / (n - 1), b / (n - 1)]); out[o++] = Math.round(c[0] * 255); out[o++] = Math.round(c[1] * 255); out[o++] = Math.round(c[2] * 255); out[o++] = 255; }
  return out;
}
