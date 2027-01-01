import { describe, expect, it } from 'vitest';
import { blendColors, contrastRatio, getAccessibleAccent, getAccessibleAccentOnSoft, getContrastText, parseHexColor } from './color';

describe('theme color contrast', () => {
  it('解析并校验十六进制颜色', () => {
    expect(parseHexColor('#6577D8')).toEqual([101, 119, 216]);
    expect(parseHexColor('abc')).toEqual([170, 187, 204]);
    expect(parseHexColor('url(x)')).toBeNull();
  });

  it('按 WCAG 相对亮度计算对比度', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBe(1);
  });

  it('为实色背景选择对比度更高的前景色', () => {
    expect(contrastRatio(getContrastText('#FFE15A'), '#FFE15A')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(getContrastText('#6577D8'), '#6577D8')).toBeGreaterThanOrEqual(4.5);
  });

  it('为浅色与深色表面生成可读的强调色文字', () => {
    for (const background of ['#F4F5F7', '#171A20']) {
      const accent = getAccessibleAccent('#6577D8', background);
      expect(contrastRatio(accent, background)).toBeGreaterThanOrEqual(4.5);
    }
    expect(getAccessibleAccent('#6577D8', '#F4F5F7')).not.toBe('#6577D8');
  });

  it('在 accent-soft 实际背景上保持 4.5:1 对比度', () => {
    for (const [surface, alpha] of [['#F4F5F7', 0.1], ['#171A20', 0.2]] as const) {
      const soft = blendColors('#6577D8', surface, alpha);
      const accent = getAccessibleAccentOnSoft('#6577D8', surface, alpha);
      expect(contrastRatio(accent, soft)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
