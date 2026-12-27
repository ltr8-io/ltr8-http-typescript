import { brokenLengthText, type LengthConstraint } from './length.js';

/**
 * What was wrong with a text refused as the value of an `Accept` field, or as one media range of
 * it, with the index each names into the text given. The reasons a media type has keep their
 * names and their meanings, of the media range they are found in. A field's elements are judged
 * from the left, each wholly before the next; within one, the `/`, the type, the subtype, each by
 * its length then its characters, the parameters from the left, and last the weight's value.
 *
 * - `NO_SLASH`: a media range holds no `/`. The index is where the range begins.
 * - `TYPE_LENGTH`: a range's type is empty or longer than 127 characters, counted in code
 *   points. The index is where the range begins.
 * - `TYPE_CHARACTER`: a range's type holds a character a name may not hold where it stands, a `*`
 *   among them unless the range is `*` `/` `*`. The index is that character.
 * - `SUBTYPE_LENGTH`: a range's subtype is empty or longer than 127 characters. The index is
 *   where the subtype begins, after the `/`.
 * - `SUBTYPE_CHARACTER`: a range's subtype holds a character a name may not hold where it stands,
 *   and is not `*`. The index is that character.
 * - `TRAILING_WHITESPACE`: the text ends in spaces or tabs after no `;`. The index is the first
 *   of them.
 * - `SEPARATOR`: a character other than `;` where a `;`, a `,` or the end belongs. The index is
 *   that character.
 * - `PARAMETER_NAME`: a parameter is not a token name followed by `=`. The index is the first
 *   character after the name's token characters.
 * - `UNCLOSED_QUOTE`: a quoted parameter value has no closing `"`. The index is the opening `"`.
 * - `QUOTED_PAIR`: a `\` in a quoted value is not followed by a tab, a space or a visible ASCII
 *   character. The index is the `\`.
 * - `QUOTED_CHARACTER`: a quoted value holds a character it may not. The index is that character.
 * - `NO_VALUE`: a parameter's `=` is followed by neither a quoted value nor a token character. The
 *   index is the character after the `=`.
 * - `DUPLICATE_PARAMETER`: a parameter's name, without case, is one an earlier parameter of the
 *   same range has, a second `q` among them. The index is the later name's first character.
 * - `WEIGHT`: the value of a range's `q` is no RFC 9110 §12.4.2 `qvalue`: a `0` or a `1`, then
 *   optionally a `.` and up to three digits, all zero after a `1`. The index is the first
 *   character the grammar does not admit where it stands, a quote among them.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type AcceptSyntaxReason =
  | 'NO_SLASH'
  | 'TYPE_LENGTH'
  | 'TYPE_CHARACTER'
  | 'SUBTYPE_LENGTH'
  | 'SUBTYPE_CHARACTER'
  | 'TRAILING_WHITESPACE'
  | 'SEPARATOR'
  | 'PARAMETER_NAME'
  | 'UNCLOSED_QUOTE'
  | 'QUOTED_PAIR'
  | 'QUOTED_CHARACTER'
  | 'NO_VALUE'
  | 'DUPLICATE_PARAMETER'
  | 'WEIGHT';

/**
 * The option of an `Accept` format that refused a text for its length, whether or not it is an
 * `Accept` value: `MIN_LENGTH` where it is shorter than `minLength`, `MAX_LENGTH` where it is longer
 * than `maxLength`.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type AcceptConstraint = LengthConstraint;

/**
 * Thrown when a text is not the value of an `Accept` field, or not a media range where one is read
 * alone, by the refusals of an `Accept` format made without its own. {@link reason} and
 * {@link index} say what was wrong and where, and are the same in every port of this library;
 * {@link detail} and the message are for reading and may change. It holds nothing of the text, in
 * its message, its fields or a cause, and is safe to log.
 */
export class AcceptSyntaxError extends SyntaxError {
  override readonly name = 'AcceptSyntaxError';

  /** Why the text was refused. */
  readonly reason: AcceptSyntaxReason;

  /**
   * The index, from 0, that the {@link reason} names, in UTF-16 units of the text given, counted
   * from its start and not from a range's. Every reason names one.
   */
  readonly index: number;

  /** What is wrong, as words that follow the text or a name for it, with the index. */
  readonly detail: string;

  /** Of the reason and the index refused. */
  constructor(reason: AcceptSyntaxReason, index: number) {
    const detail = detailOf(reason, index);
    super(`not an Accept value: the text ${detail}`);
    this.reason = reason;
    this.index = index;
    this.detail = detail;
  }
}

/**
 * Thrown by the refusals of an `Accept` format made without its own, when its options refuse a
 * text for its length: a different class from {@link AcceptSyntaxError}, so that text not of the
 * grammar and text the options decline are told apart. It holds nothing of the text: the message
 * names the option, its bound and the text's length.
 */
export class AcceptConstraintError extends RangeError {
  override readonly name = 'AcceptConstraintError';

  /** The option that refused the text. */
  readonly constraint: AcceptConstraint;

  /** The `minLength` or `maxLength` the {@link constraint} names, in code points. */
  readonly bound: number;

  /** The text's length in code points, where it was given. A refusal of this library's gives it. */
  declare readonly count?: number;

  /** Of the length refused, the bound it held the text to and the text's length. */
  constructor(constraint: AcceptConstraint, bound: number, count?: number) {
    super(`Accept refused: the text ${brokenLengthText(constraint, bound, count)}`);
    this.constraint = constraint;
    this.bound = bound;
    if (count !== undefined) {
      this.count = count;
    }
  }
}

/**
 * Every error a read of `Accept` raises for its text, by the library's refusals: an
 * {@link AcceptSyntaxError} or an {@link AcceptConstraintError}. It is a union of its own, beside
 * `MediaTypeParserError` and not within it: a read of `Accept` raises neither of the media type's
 * kinds, and a read of a media type neither of these. {@link isAcceptParserError} tells one from
 * any other value.
 *
 * A minor version may add a kind of refusal, as it may a reason, so a caller that narrows over the
 * kinds keeps a default arm.
 */
export type AcceptParserError = AcceptSyntaxError | AcceptConstraintError;

/**
 * Whether `error` is one of the {@link AcceptParserError} kinds. It is `instanceof` over the
 * kinds, so it never throws.
 */
export function isAcceptParserError(error: unknown): error is AcceptParserError {
  return error instanceof AcceptSyntaxError || error instanceof AcceptConstraintError;
}

function detailOf(reason: AcceptSyntaxReason, index: number): string {
  const where = `index ${String(index)}`;
  switch (reason) {
    case 'NO_SLASH':
      return `has a media range with no '/' beginning at ${where}, and a range is a type and a subtype`;
    case 'TYPE_LENGTH':
      return `has a media range at ${where} whose type is not 1 to 127 characters (RFC 6838 §4.2)`;
    case 'TYPE_CHARACTER':
      return `has a character at ${where} in a media range's type that a type may not hold (RFC 6838 §4.2)`;
    case 'SUBTYPE_LENGTH':
      return `has a media range whose subtype at ${where} is not 1 to 127 characters (RFC 6838 §4.2)`;
    case 'SUBTYPE_CHARACTER':
      return `has a character at ${where} in a media range's subtype that a subtype may not hold (RFC 6838 §4.2)`;
    case 'TRAILING_WHITESPACE':
      return `ends in whitespace from ${where}`;
    case 'SEPARATOR':
      return `has a character at ${where} where ';', ',' or the end belongs`;
    case 'PARAMETER_NAME':
      return `has a parameter that is not a token name, '=', and a value, its name ending at ${where}`;
    case 'UNCLOSED_QUOTE':
      return `has a quoted parameter value opened at ${where} and never closed`;
    case 'QUOTED_PAIR':
      return `has a backslash at ${where} escaping nothing it may escape`;
    case 'QUOTED_CHARACTER':
      return `has a character at ${where} in a quoted parameter value, where it may not stand`;
    case 'NO_VALUE':
      return `has a parameter with no value at ${where}`;
    case 'DUPLICATE_PARAMETER':
      return `has a parameter at ${where} whose name an earlier one of its range has`;
    case 'WEIGHT':
      return `has a weight with a character at ${where} that a weight of 0 to 1 with up to three decimal digits does not hold (RFC 9110 §12.4.2)`;
  }
}
