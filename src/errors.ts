import { codePointLength } from '@ltr8/unicode-units';
import { brokenLengthText, type LengthConstraint } from './length.js';
import { slashOf, subtypeEnd, type MediaTypeSyntaxReason } from './mediaType.js';

/**
 * The option of a format that refused a text or the media type it spells, in the order a format
 * judges them, so that a text that breaks two is refused for the first:
 *
 * - `MIN_LENGTH`: the text is shorter than `minLength`, and may be a media type or not.
 * - `MAX_LENGTH`: the text is longer than `maxLength`, and may be a media type or not.
 * - `TYPES`: the media type's type is not one that `types` lists.
 * - `SUFFIXES`: the media type's subtype neither is, nor ends with `+` and, a suffix that
 *   `suffixes` lists.
 *
 * Each is named as the option that refuses, in upper case. The first two reach a refusal's
 * `length` alone, with their figures, and the other two its `constraint` alone. A parameter under
 * `refuseParameters` is no constraint: the text is refused as syntax, for `PARAMETER`.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type MediaTypeConstraint = LengthConstraint | MediaTypeValueConstraint;

/** The constraints of a media type's length, which a refusal's `length` is handed. */
export type MediaTypeLengthConstraint = LengthConstraint;

/**
 * The options that judge the media type a text spells, and not the text, which a refusal's
 * `constraint` is handed. A minor version may add one.
 */
export type MediaTypeValueConstraint = 'TYPES' | 'SUFFIXES';

/**
 * Thrown when a text is not a media type, or, for `PARAMETER`, not one of the format's, which
 * refuses parameters. {@link reason} and {@link index} say what was wrong and where, and are the
 * same in every port of this library. {@link detail} and the message are for reading and may
 * change. The error holds nothing of the text, in its message, its fields or a cause, and is safe
 * to log: the message states the reason in words, the index where there is one and, of a name too
 * long, its length.
 * A caller that shows the text quotes it itself, by ltr8-unicode-units' `quote`.
 */
export class MediaTypeSyntaxError extends SyntaxError {
  override readonly name = 'MediaTypeSyntaxError';

  /** Why the text was refused. */
  readonly reason: MediaTypeSyntaxReason;

  /**
   * The index, from 0, that the {@link reason} names, absent where it is `NO_SLASH`, which names
   * none, and where a write of a media type is refused for `PARAMETER`, which names none. It
   * counts UTF-16 units, as `String.prototype.charCodeAt` takes it. Every character before it is
   * ASCII, so it is the same counted in code points or in UTF-8 octets, but where the reason is
   * `MEDIA_RANGE` and the index is the subtype's `*`: the type before it is not judged yet, and
   * may hold any character.
   */
  declare readonly index?: number;

  /**
   * What is wrong, as words that follow the text or a name for it, with the index where the
   * reason names one: `is a media range, Accept's pattern over media types, with a wildcard at
   * index 5`. A caller's own message leads with its own subject and ends with this. It holds no
   * character of the text.
   */
  readonly detail: string;

  /**
   * Of the reason and the index refused, in the text over `[from, to)`, the whole of it where no
   * range is given: the text is counted, for the length of a name too long, and is not kept.
   */
  constructor(
    reason: MediaTypeSyntaxReason,
    index: number | undefined,
    text: string,
    from = 0,
    to: number = text.length,
  ) {
    const detail = detailOf(reason, index, text, from, to);
    // A text with a parameter is a media type of the grammar, which the format's option refuses,
    // and the words name it so, as a constraint's do.
    super(
      reason === 'PARAMETER'
        ? `media type refused: the media type ${detail}`
        : `not a media type: the text ${detail}`,
    );
    this.reason = reason;
    if (index !== undefined) {
      this.index = index;
    }
    this.detail = detail;
  }
}

/**
 * Thrown by a raising read when an option refuses the text's length, at its default where none is
 * given, or the media type the text spells: a different class from {@link MediaTypeSyntaxError}, so
 * that text not of the grammar and text outside the options are told apart. The message is for
 * reading and may change. The error holds nothing of the text nor of the media type, and is safe
 * to log: the message names the option and, of a length, its bound and the text's length.
 */
export class MediaTypeConstraintError extends RangeError {
  override readonly name = 'MediaTypeConstraintError';

  /** The first option, in the order they are judged, that refused the text or the media type. */
  readonly constraint: MediaTypeConstraint;

  /**
   * The number of code points the text was held to, the `minLength` or `maxLength` the
   * {@link constraint} names; absent for every other constraint, which holds no length.
   */
  declare readonly bound?: number;

  /**
   * The text's length in code points, which the {@link bound} refused, the figure a caller's
   * length refusal is handed: of a read, the text's or the range's; of a write, the text the write
   * would have written. Absent for every other constraint. A refusal of this library's gives it.
   */
  declare readonly count?: number;

  /**
   * Of a length refused, with the bound it held the text to and the text's length, which the
   * message states; and of any other option.
   */
  constructor(constraint: LengthConstraint, bound?: number, count?: number);
  constructor(constraint: MediaTypeValueConstraint);
  constructor(constraint: MediaTypeConstraint, bound?: number, count?: number) {
    const length = constraint === 'MIN_LENGTH' || constraint === 'MAX_LENGTH';
    super(
      length
        ? `media type refused: the text ${brokenLengthText(constraint, bound, count)}`
        : `media type refused: the media type ${refusalOf(constraint)}`,
    );
    this.constraint = constraint;
    if (length && bound !== undefined) {
      this.bound = bound;
    }
    if (length && count !== undefined) {
      this.count = count;
    }
  }
}

/**
 * Every error a read of this library raises for its text: a {@link MediaTypeSyntaxError} where the
 * text is not a media type, a {@link MediaTypeConstraintError} where an option refuses the text's
 * length or the media type it spells. Each keeps its host superclass, `SyntaxError` and
 * `RangeError`, and {@link isMediaTypeParserError} tells either from any other value.
 *
 * A minor version may add a kind of refusal, as it may a reason, so a caller that narrows over the
 * kinds keeps a default arm.
 */
export type MediaTypeParserError = MediaTypeSyntaxError | MediaTypeConstraintError;

/**
 * Whether `error` is one of the {@link MediaTypeParserError} kinds: what catching every refusal of
 * a read and no other error asks. It is `instanceof` over the kinds, so it never throws.
 */
export function isMediaTypeParserError(error: unknown): error is MediaTypeParserError {
  return error instanceof MediaTypeSyntaxError || error instanceof MediaTypeConstraintError;
}

function refusalOf(constraint: MediaTypeValueConstraint): string {
  switch (constraint) {
    case 'TYPES':
      return 'has a type that is not admitted';
    case 'SUFFIXES':
      return 'has a subtype that neither is nor ends with an admitted suffix';
  }
}

function detailOf(
  reason: MediaTypeSyntaxReason,
  at: number | undefined,
  text: string,
  from: number,
  to: number,
): string {
  // `NO_SLASH` names no index, and its sentence reads none; nor does `PARAMETER`'s of a write.
  const index = at ?? from;
  const where = `index ${String(index)}`;
  const slash = slashOf(text, from, to);
  switch (reason) {
    case 'NO_SLASH':
      return "has no '/', and a media type is a type and a subtype";
    case 'MEDIA_RANGE':
      return `is a media range, Accept's pattern over media types, with a wildcard at ${where}`;
    case 'TYPE_LENGTH':
      return length('type', codePointLength(text, from, slash), where);
    case 'TYPE_CHARACTER':
      return character('type', where, index === from);
    case 'SUBTYPE_LENGTH':
      return length('subtype', codePointLength(text, index, subtypeEnd(text, index, to)), where);
    case 'SUBTYPE_CHARACTER':
      return character('subtype', where, index === slash + 1);
    case 'TRAILING_WHITESPACE':
      return `ends in whitespace from ${where}`;
    case 'SEPARATOR':
      return `has a character at ${where} where ';' or the end belongs`;
    case 'PARAMETER':
      return at === undefined
        ? 'has a parameter, and the format refuses parameters'
        : `has a parameter at ${where}, and the format refuses parameters`;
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
      return `has a parameter at ${where} whose name an earlier one has, and parameters are a map`;
  }
}

function length(part: string, characters: number, where: string): string {
  return `has a ${part} of ${String(characters)} characters at ${where}, and a ${part} is 1 to 127 (RFC 6838 §4.2)`;
}

function character(part: string, where: string, first: boolean): string {
  return first
    ? `has a ${part} beginning at ${where} with a character other than a letter or digit, and a ${part} begins with one (RFC 6838 §4.2)`
    : `has a character at ${where} in its ${part}, and a ${part} is letters, digits and ! # $ & - ^ _ . + (RFC 6838 §4.2)`;
}
