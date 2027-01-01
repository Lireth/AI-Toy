export type RgbColor = readonly [number, number, number];

const HEX_COLOR_PATTERN = /^#?([\da-f]{3}|[\da-f]{6})$/i;

export function parseHexColor(hex: string): RgbColor | null {
  const match = HEX_COLOR_PATTERN.exec(hex.trim());
  if (!match) return null;
  const value = match[1].length === 3
    ? match[1].split('').map((char) => char + char).join('')
    : match[1];
  const numeric = Number.parseInt(value, 16);
  return [(numeric >> 16) & 255, (numeric >> 8) & 255, numeric & 255];
}

function toHex(color: RgbColor): string {
  return `#${color.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

export function blendColors(foreground: string, background: string, alpha: number): string {
  const fg = parseHexColor(foreground);
  const bg = parseHexColor(background);
  if (!fg || !bg) return background;
  return toHex([
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ]);
}

function relativeLuminance(color: RgbColor): number {
  const [r, g, b] = color.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const fg = parseHexColor(foreground);
  const bg = parseHexColor(background);
  if (!fg || !bg) return 1;
  const fgLuminance = relativeLuminance(fg);
  const bgLuminance = relativeLuminance(bg);
  const lighter = Math.max(fgLuminance, bgLuminance);
  const darker = Math.min(fgLuminance, bgLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastText(hex: string): string {
  const darkContrast = contrastRatio('#171717', hex);
  const lightContrast = contrastRatio('#FFFFFF', hex);
  if (darkContrast >= lightContrast) return darkContrast >= 4.5 ? '#171717' : '#000000';
  return '#FFFFFF';
}

/** 必要时向黑或白渐变，确保小号强调色文字在目标表面上可读。 */
export function getAccessibleAccent(hex: string, background: string, minRatio = 4.5): string {
  const source = parseHexColor(hex);
  const bg = parseHexColor(background);
  if (!source || !bg) return '#6577D8';
  if (contrastRatio(hex, background) >= minRatio) return toHex(source);

  const towardWhite = contrastRatio('#FFFFFF', background) > contrastRatio('#000000', background);
  const target: RgbColor = towardWhite ? [255, 255, 255] : [0, 0, 0];
  for (let step = 1; step <= 25; step += 1) {
    const amount = step / 25;
    const current: RgbColor = [
      source[0] + (target[0] - source[0]) * amount,
      source[1] + (target[1] - source[1]) * amount,
      source[2] + (target[2] - source[2]) * amount,
    ];
    if (contrastRatio(toHex(current), background) >= minRatio) return toHex(current);
  }
  return towardWhite ? '#FFFFFF' : '#000000';
}

export function getAccessibleAccentOnSoft(hex: string, surface: string, alpha: number): string {
  return getAccessibleAccent(hex, blendColors(hex, surface, alpha));
}
