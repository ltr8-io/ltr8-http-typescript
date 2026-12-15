import { isLongerThanCodePoints, isShorterThanCodePoints } from '@ltr8/unicode-units';

/** The lengths a parser admits a text of, as they are settled: a count of the text's code points. */
export interface Lengths {
  readonly minLength?: number;
  readonly maxLength: number;
}

/**
 * The option on a text's length that refuses one, in the order they are judged.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type LengthConstraint = 'MIN_LENGTH' | 'MAX_LENGTH';

/** The `maxLength` of a parser that is given none. */
export const USUAL_LENGTH = 1024;

/** The greatest `maxLength` a parser is made with. */
export const MOST_LENGTH = 8192;

/** The first length `text` is not of, or `undefined`. */
export function brokenLength(
  text: string,
  { minLength, maxLength }: Lengths,
): LengthConstraint | undefined {
  if (minLength !== undefined && isShorterThanCodePoints(text, minLength)) {
    return 'MIN_LENGTH';
  }
  return isLongerThanCodePoints(text, maxLength) ? 'MAX_LENGTH' : undefined;
}

/** What a text refused for a length is, in words, after a name for the text. */
export function brokenLengthText(constraint: LengthConstraint, limit: number | undefined): string {
  const said =
    constraint === 'MIN_LENGTH' ? 'is shorter than minLength' : 'is longer than maxLength';
  return limit === undefined ? said : `${said}, ${String(limit)} code points`;
}
