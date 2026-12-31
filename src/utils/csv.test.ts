import { describe, expect, it } from 'vitest';
import { escapeCsvCell } from './csv';

describe('CSV 单元格转义', () => {
  it('普通文本用引号包裹并双写内部引号', () => {
    expect(escapeCsvCell('hello')).toBe('"hello"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it('公式前缀文本会被加上单引号避免被表格软件执行', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(escapeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(escapeCsvCell('-1')).toBe('"\'-1"');
    expect(escapeCsvCell('@cmd')).toBe('"\'@cmd"');
  });
});
