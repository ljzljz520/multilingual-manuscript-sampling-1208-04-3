export const DEFAULT_LINES_PER_PAGE = 12;
export const MIN_WIDTH = 8;
export const MAX_WIDTH = 200;

export function assertWidth(width) {
  if (!Number.isInteger(width) || width < MIN_WIDTH || width > MAX_WIDTH) {
    throw new RangeError(`分页宽度须为 ${MIN_WIDTH}–${MAX_WIDTH} 的整数，收到：${width}`);
  }
}

export function wrapLine(line, width) {
  const chars = [...line];
  if (chars.length === 0) return [''];
  const out = [];
  for (let i = 0; i < chars.length; i += width) {
    out.push(chars.slice(i, i + width).join(''));
  }
  return out;
}

export function toDisplayLines(text, width) {
  const out = [];
  for (const sourceLine of text.split('\n')) {
    out.push(...wrapLine(sourceLine, width));
  }
  return out;
}

export function paginate(text, width, linesPerPage = DEFAULT_LINES_PER_PAGE) {
  assertWidth(width);
  const display = toDisplayLines(text, width);
  const pages = [];
  for (let i = 0; i < display.length; i += linesPerPage) {
    pages.push(display.slice(i, i + linesPerPage));
  }
  return pages;
}

export function pageCount(text, width, linesPerPage = DEFAULT_LINES_PER_PAGE) {
  assertWidth(width);
  return Math.ceil(toDisplayLines(text, width).length / linesPerPage);
}
