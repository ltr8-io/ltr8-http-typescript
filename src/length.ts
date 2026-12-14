/** The lengths a parser admits a text of, as they are settled: a count of the text's UTF-8 bytes. */
export interface Lengths {
  readonly minLength?: number;
  readonly maxLength: number;
}

/** The option on a text's length that refuses one, in the order they are judged. */
export type LengthConstraint = 'MIN_LENGTH' | 'MAX_LENGTH';

/** The `maxLength` of a parser that is given none. */
export const USUAL_LENGTH = 1024;

/** The greatest `maxLength` a parser is made with. */
export const MOST_LENGTH = 8192;

/**
 * The UTF-8 bytes of the text, counted no further than past `most`. A lone surrogate, which has no
 * UTF-8, counts three.
 */
function bytesOf(text: string, most: number): number {
  let bytes = 0;
  for (let i = 0; i < text.length && bytes <= most; i++) {
    const point = text.codePointAt(i) ?? 0;
    if (point > 0xffff) {
      bytes += 4;
      i++;
    } else {
      bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : 3;
    }
  }
  return bytes;
}

/**
 * Whether the text is of more than `most` bytes. One of `n` units is of `n` to `3n`, so only one
 * between is counted.
 */
function isLonger(text: string, most: number): boolean {
  return text.length > most || (text.length * 3 > most && bytesOf(text, most) > most);
}

/** The first length `text` is not of, or `undefined`. */
export function brokenLength(
  text: string,
  { minLength, maxLength }: Lengths,
): LengthConstraint | undefined {
  if (minLength !== undefined && !isLonger(text, minLength - 1)) {
    return 'MIN_LENGTH';
  }
  return isLonger(text, maxLength) ? 'MAX_LENGTH' : undefined;
}

/** What a text refused for a length is, in words, after the text itself. */
export function brokenLengthText(constraint: LengthConstraint, limit: number | undefined): string {
  const said =
    constraint === 'MIN_LENGTH' ? 'is shorter than minLength' : 'is longer than maxLength';
  return limit === undefined ? said : `${said}, ${String(limit)} UTF-8 bytes`;
}
