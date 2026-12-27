import { isLongerThanCodePoints, isShorterThanCodePoints } from '@ltr8/unicode-units';

/** The lengths a format admits a text of, as they are settled: a count of the text's code points. */
export interface Lengths {
  readonly minLength: number;
  readonly maxLength: number;
}

/**
 * The option on a text's length that refuses one, in the order they are judged.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type LengthConstraint = 'MIN_LENGTH' | 'MAX_LENGTH';

/** The `maxLength` of a format that is given none. */
export const USUAL_LENGTH = 1024;

/** The greatest `maxLength` a format is made with. */
export const MOST_LENGTH = 8192;

/**
 * The first length the text over `[from, to)` is not of, or `undefined`, counting no further than
 * the bounds need.
 */
export function brokenLength(
  text: string,
  from: number,
  to: number,
  { minLength, maxLength }: Lengths,
): LengthConstraint | undefined {
  if (minLength > 0 && isShorterThanCodePoints(text, from, to, minLength)) {
    return 'MIN_LENGTH';
  }
  return isLongerThanCodePoints(text, from, to, maxLength) ? 'MAX_LENGTH' : undefined;
}

/** The bound `constraint` names, of the lengths a format holds. */
export function boundOf(constraint: LengthConstraint, { minLength, maxLength }: Lengths): number {
  return constraint === 'MIN_LENGTH' ? minLength : maxLength;
}

/** The first length a text of `count` code points is not of, or `undefined`. */
export function brokenCount(
  count: number,
  { minLength, maxLength }: Lengths,
): LengthConstraint | undefined {
  return count < minLength ? 'MIN_LENGTH' : count > maxLength ? 'MAX_LENGTH' : undefined;
}

/** Whether `length` is an integer a length option takes: `least` to {@link MOST_LENGTH}. */
export function isLength(length: number, least: number): boolean {
  return Number.isInteger(length) && length >= least && length <= MOST_LENGTH;
}

/** A length option as given: `undefined` where it is unset, and a number where it is set. */
export function lengthOption(option: string, given: unknown): number | undefined {
  if (given === undefined) {
    return undefined;
  }
  if (typeof given !== 'number') {
    throw new TypeError(`${option} must be a number`);
  }
  // Adding 0 makes a length written -0 the zero every other is.
  return given + 0;
}

/** What a text refused for a length is, in words, after a name for the text. */
export function brokenLengthText(
  constraint: LengthConstraint,
  bound: number | undefined,
  count?: number,
): string {
  const said =
    constraint === 'MIN_LENGTH' ? 'is shorter than minLength' : 'is longer than maxLength';
  const held = bound === undefined ? said : `${said}, ${String(bound)} code points`;
  return count === undefined ? held : `${held}: it is ${String(count)}`;
}
