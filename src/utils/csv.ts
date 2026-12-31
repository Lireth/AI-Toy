/** 转义 CSV 单元格：引号双写，并给可能被表格软件当作公式的前缀加单引号 */
export function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}
