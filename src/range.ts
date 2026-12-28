/**
 * The checks of a read's arguments that every question of the library makes: a text that is a
 * string, and a range `[from, to)` within it. A range that is none is the caller's fault and no
 * refusal of the text, so it is the host's error for an argument out of its range, and is not
 * clamped as `slice` clamps: a clamped range would read another text than the caller named.
 */

/** `text`, where it is a string. */
export function stringOf(text: unknown, name = 'text'): string {
  if (typeof text !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
  return text;
}

/**
 * Throws where `[from, to)` is not a range of `text`: either is no integer, `from` is negative or
 * above `to`, or `to` is past the end.
 */
export function checkRange(text: string, from: number, to: number): void {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    from > to ||
    to > text.length
  ) {
    throw new RangeError(
      `[${String(from)}, ${String(to)}) is not a range of a text of ${String(text.length)} UTF-16 units`,
    );
  }
}

/** The range as a string: the text itself where the range is all of it, so nothing is copied. */
export function sliced(text: string, from: number, to: number): string {
  return from === 0 && to === text.length ? text : text.slice(from, to);
}
