import { codePointLength } from '@ltr8/unicode-units';
import {
  acceptOf,
  acceptTextLength,
  acceptText,
  acceptSnapshot,
  mediaRangeSnapshot,
  mediaRangeText,
  mediaRangeTextLength,
  scanAccept,
  scanMediaRange,
  type Accept,
  type MediaRange,
} from './accept.js';
import {
  AcceptConstraintError,
  AcceptSyntaxError,
  type AcceptConstraint,
  type AcceptSyntaxReason,
} from './acceptErrors.js';
import type { Refused } from './fieldGrammar.js';
import {
  boundOf,
  brokenCount,
  brokenLength,
  isLength,
  lengthOption,
  MOST_LENGTH,
  USUAL_LENGTH,
  type LengthConstraint,
} from './length.js';
import { checkRange, sliced, stringOf } from './range.js';
import { refusalOption } from './refusal.js';

/**
 * What a read of an {@link AcceptFormat} throws in place of a value it refuses. Each method is
 * handed the very text the read was given and the range, the format that refused, and why, and
 * answers the error to throw. It is called only where a read refuses, and never by a quiet read
 * or a check. No method has a default: a caller spreads {@link ACCEPT_READ_REFUSAL} to answer some
 * kinds as the library does.
 */
export interface AcceptReadRefusal {
  /**
   * The error for `[from, to)` of `text`, which is not an `Accept` value, or not a media range
   * where one is read alone, for `reason` at `index`, an index into `text` counted from its start.
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: AcceptFormat,
    reason: AcceptSyntaxReason,
    index: number,
  ): Error;
  /**
   * The error for `[from, to)` of `text`, whose length of `count` code points breaks `constraint`,
   * which is `bound`: it is judged before anything else of the text.
   */
  length(
    text: string,
    from: number,
    to: number,
    format: AcceptFormat,
    constraint: AcceptConstraint,
    count: number,
    bound: number,
  ): Error;
}

/**
 * What a write of an {@link AcceptFormat} throws in place of what it refuses. It is handed text,
 * never a value: a write of a value is refused only for its length, which is handed no text, only
 * the count and the bound; a write of a text refused for its syntax is handed the caller's own
 * text. No method has a default.
 */
export interface AcceptWriteRefusal {
  /**
   * The error for `text`, written as given, which the format's read refuses for `reason` at
   * `index`, an index into `text`. A write of a value never reaches it.
   */
  syntax(text: string, format: AcceptFormat, reason: AcceptSyntaxReason, index: number): Error;
  /**
   * The error for a text, as given or the canonical text of an `Accept` or a range, of `count`
   * code points, counted and not made, which breaks `constraint`, which is `bound`.
   */
  length(format: AcceptFormat, constraint: AcceptConstraint, count: number, bound: number): Error;
}

/**
 * The refusal an `Accept` format reads with where it is given none: an {@link AcceptSyntaxError} or
 * an {@link AcceptConstraintError}, holding nothing of the text.
 */
export const ACCEPT_READ_REFUSAL: AcceptReadRefusal = Object.freeze({
  syntax: (
    _text: string,
    _from: number,
    _to: number,
    _format: AcceptFormat,
    reason: AcceptSyntaxReason,
    index: number,
  ) => new AcceptSyntaxError(reason, index),
  length: (
    _text: string,
    _from: number,
    _to: number,
    _format: AcceptFormat,
    constraint: AcceptConstraint,
    count: number,
    bound: number,
  ) => new AcceptConstraintError(constraint, bound, count),
});

/**
 * The refusal an `Accept` format writes with where it is given none: an {@link AcceptSyntaxError}
 * or an {@link AcceptConstraintError}, holding nothing of the text or the value.
 */
export const ACCEPT_WRITE_REFUSAL: AcceptWriteRefusal = Object.freeze({
  syntax: (_text: string, _format: AcceptFormat, reason: AcceptSyntaxReason, index: number) =>
    new AcceptSyntaxError(reason, index),
  length: (_format: AcceptFormat, constraint: AcceptConstraint, count: number, bound: number) =>
    new AcceptConstraintError(constraint, bound, count),
});

const READ_METHODS = ['syntax', 'length'] as const;

/**
 * What an `Accept` format admits beyond the grammar, and how it refuses. Every option is optional,
 * and one left out, or given as `undefined`, is at its default.
 */
export interface AcceptFormatOptions {
  /**
   * The least length of a text admitted, in code points: an integer of 0 or more and no more than
   * {@link maxLength}. Default 0, any.
   */
  readonly minLength?: number;
  /**
   * The greatest length of a text admitted, in code points: an integer of 1 to 8,192. Default
   * 1,024, a media type's own default; 8,192 is eight times it, and the length a server commonly
   * holds a whole field line to. It bounds the number of elements too, empty ones among them.
   */
  readonly maxLength?: number;
  /** What a read throws in place of a value it refuses. Default {@link ACCEPT_READ_REFUSAL}. */
  readonly readRefusal?: AcceptReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link ACCEPT_WRITE_REFUSAL}. */
  readonly writeRefusal?: AcceptWriteRefusal;
}

/** The options an `Accept` format holds, frozen, the defaults in force. It holds no refusal. */
export interface ResolvedAcceptFormatOptions {
  readonly minLength: number;
  readonly maxLength: number;
}

/**
 * Reads the value of an `Accept` field (RFC 9110 §12.5.1) and one media range of it, and writes
 * each: made by {@link acceptFormat}. A field is read by RFC 9110 §5.6.1's list rule, each element
 * as a media range; a range is read by the same code as a media type, with `*` where a range admits
 * it and a weight. It is frozen, and its functions need no `this`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units, and every index it
 * hands or throws is into the text given. The length of the text, in code points, is judged first;
 * a text of a length the format refuses may be no `Accept` value. A value this format reads is a
 * value it writes, for every option but the bound on the length, which judges the text read: the
 * canonical text may be shorter or longer than the text was.
 */
export interface AcceptFormat {
  /** The options the format holds. */
  readonly options: ResolvedAcceptFormatOptions;

  /**
   * The `Accept` value the field value over `[from, to)` spells.
   *
   * @throws what the format's read refusal answers, by default an `AcceptSyntaxError` or an
   *   `AcceptConstraintError`, where the text is refused
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => Accept;
  /**
   * What {@link read} answers, or `undefined` where it would refuse the text. A `text` that is not
   * a string is `undefined`.
   *
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly tryRead: (text: string, from?: number, to?: number) => Accept | undefined;
  /**
   * The one media range over `[from, to)`, an element of a field read alone, by the same code as
   * each element {@link read} reads, held to the format's lengths. The range holds no comma
   * outside a quoted string and no whitespace at its start: a list read would have split it.
   *
   * @throws what the format's read refusal answers, where the text is refused
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly readMediaRange: (text: string, from?: number, to?: number) => MediaRange;
  /**
   * What {@link readMediaRange} answers, or `undefined` where it would refuse the text.
   *
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly tryReadMediaRange: (text: string, from?: number, to?: number) => MediaRange | undefined;
  /**
   * The field value over `[from, to)` as given, if {@link read} would read it. It is not the
   * canonical text.
   *
   * @throws what the format's read refusal answers, where the text is refused
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /**
   * What {@link readString} answers, or `undefined` where it would refuse the text.
   *
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /**
   * Whether {@link read} would answer a value. What is not a string is not one.
   *
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * Whether {@link readMediaRange} would answer a range. What is not a string is not one.
   *
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly isValidMediaRange: (text: string, from?: number, to?: number) => boolean;

  /**
   * The canonical text of `accept`, `acceptText`'s, which {@link read} reads back to the same
   * ranges, where its length, counted and not made, is within the format's.
   *
   * @throws what the format's write refusal's `length` answers, handed no text
   * @throws TypeError if `accept` is no `Accept` value
   */
  readonly write: (accept: Accept) => string;
  /**
   * The canonical text of `range`, `mediaRangeText`'s, which {@link readMediaRange} reads back to
   * an equal range, where its length is within the format's.
   *
   * @throws what the format's write refusal's `length` answers, handed no text
   * @throws TypeError if `range` is no media range
   */
  readonly writeMediaRange: (range: MediaRange) => string;
  /**
   * `text` as given, where {@link readString} reads it.
   *
   * @throws what the format's write refusal answers, handed `text` itself
   * @throws TypeError if `text` is not a string
   */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write `accept`. No refusal is called and no error made, and what
   * is no `Accept` of its shape and grammar answers `false`.
   */
  readonly isWritable: (accept: Accept) => boolean;
  /**
   * Whether {@link writeMediaRange} would write `range`; what is no media range of its shape and
   * grammar answers `false`.
   */
  readonly isWritableMediaRange: (range: MediaRange) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

/** The scan's answer where the text is admitted. */
const PASSED = undefined;

type Scanned = LengthConstraint | Refused<AcceptSyntaxReason> | typeof PASSED;

/**
 * A format of `Accept` values under these options. With no option it reads as
 * {@link STANDARD_ACCEPT_FORMAT} does.
 *
 * @throws RangeError if `minLength` is negative or not an integer, `maxLength` is not an integer of
 *   1 to 8,192, or `minLength` is above `maxLength`, given or by default
 * @throws TypeError if `options` is not an object, a length is not a number, or a refusal is not
 *   an object whose every method is a function
 */
export function acceptFormat(options: AcceptFormatOptions = {}): AcceptFormat {
  if (Object(options) !== options) {
    throw new TypeError('options must be an object');
  }
  const minLength = lengthOption('minLength', options.minLength) ?? 0;
  const maxLength = lengthOption('maxLength', options.maxLength) ?? USUAL_LENGTH;
  if (!isLength(minLength, 0)) {
    throw new RangeError(`minLength must be an integer of 0 to ${String(MOST_LENGTH)}`);
  }
  if (!isLength(maxLength, 1)) {
    throw new RangeError(`maxLength must be an integer of 1 to ${String(MOST_LENGTH)}`);
  }
  if (minLength > maxLength) {
    throw new RangeError(
      `minLength, ${String(minLength)}, is above maxLength, ${String(maxLength)}, and no text is of both`,
    );
  }
  const settled: ResolvedAcceptFormatOptions = Object.freeze({ minLength, maxLength });
  const readRefusal = refusalOption(
    'readRefusal',
    options.readRefusal,
    READ_METHODS,
    ACCEPT_READ_REFUSAL,
  );
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    READ_METHODS,
    ACCEPT_WRITE_REFUSAL,
  );

  /** The one read behind every form: the length, then a list or one range alone. */
  function scan(
    text: string,
    from: number,
    to: number,
    field: boolean,
    into: MediaRange[] | undefined,
  ): Scanned {
    const length = brokenLength(text, from, to, settled);
    if (length !== undefined) {
      return length;
    }
    return field ? scanAccept(text, from, to, into) : scanMediaRange(text, from, to, into);
  }

  function refusedRead(
    scanned: Exclude<Scanned, undefined>,
    text: string,
    from: number,
    to: number,
  ): Error {
    if (typeof scanned === 'string') {
      return readRefusal.length(
        text,
        from,
        to,
        format,
        scanned,
        codePointLength(text, from, to),
        boundOf(scanned, settled),
      );
    }
    return readRefusal.syntax(text, from, to, format, scanned.reason, scanned.index);
  }

  function reading<T>(
    field: boolean,
    make: (ranges: MediaRange[]) => T,
  ): (text: string, from?: number, to?: number) => T {
    return (text, from = 0, to) => {
      const string = stringOf(text);
      const end = ranged(string, from, to);
      const ranges: MediaRange[] = [];
      const scanned = scan(string, from, end, field, ranges);
      if (scanned !== PASSED) {
        throw refusedRead(scanned, string, from, end);
      }
      return make(ranges);
    };
  }

  function quiet<T>(
    field: boolean,
    make: (ranges: MediaRange[]) => T,
  ): (text: string, from?: number, to?: number) => T | undefined {
    return (text, from = 0, to) => {
      if (typeof text !== 'string') return undefined;
      const end = ranged(text, from, to);
      const ranges: MediaRange[] = [];
      return scan(text, from, end, field, ranges) === PASSED ? make(ranges) : undefined;
    };
  }

  function checking(field: boolean): (text: string, from?: number, to?: number) => boolean {
    return (text, from = 0, to) => {
      if (typeof text !== 'string') return false;
      const end = ranged(text, from, to);
      return scan(text, from, end, field, undefined) === PASSED;
    };
  }

  const read = reading(true, acceptOf);
  const readMediaRange = reading(false, onlyRange);

  function readString(text: string, from = 0, to?: number): string {
    const string = stringOf(text);
    const end = ranged(string, from, to);
    const scanned = scan(string, from, end, true, undefined);
    if (scanned !== PASSED) {
      throw refusedRead(scanned, string, from, end);
    }
    return sliced(string, from, end);
  }

  function tryReadString(text: string, from = 0, to?: number): string | undefined {
    if (typeof text !== 'string') return undefined;
    const end = ranged(text, from, to);
    return scan(text, from, end, true, undefined) === PASSED ? sliced(text, from, end) : undefined;
  }

  const isValid = checking(true);

  /** The length refusal of a value whose canonical text is `count` code points, or nothing. */
  function judgeLength(count: number): void {
    const broken = brokenCount(count, settled);
    if (broken !== undefined) {
      throw writeRefusal.length(format, broken, count, boundOf(broken, settled));
    }
  }

  function write(accept: Accept): string {
    const copied = checkedAccept(accept);
    judgeLength(acceptTextLength(copied));
    return acceptText(copied);
  }

  function writeMediaRange(range: MediaRange): string {
    const copied = checkedRange(range);
    judgeLength(mediaRangeTextLength(copied));
    return mediaRangeText(copied);
  }

  function isWritable(accept: Accept): boolean {
    const copied = acceptSnapshot(accept);
    return copied !== undefined && brokenCount(acceptTextLength(copied), settled) === undefined;
  }

  function isWritableMediaRange(range: MediaRange): boolean {
    const copied = mediaRangeSnapshot(range);
    return copied !== undefined && brokenCount(mediaRangeTextLength(copied), settled) === undefined;
  }

  function writeString(text: string): string {
    const string = stringOf(text);
    const scanned = scan(string, 0, string.length, true, undefined);
    if (scanned === PASSED) return string;
    if (typeof scanned === 'string') {
      throw writeRefusal.length(
        format,
        scanned,
        codePointLength(string),
        boundOf(scanned, settled),
      );
    }
    throw writeRefusal.syntax(string, format, scanned.reason, scanned.index);
  }

  const format: AcceptFormat = Object.freeze({
    options: settled,
    read,
    tryRead: quiet(true, acceptOf),
    readMediaRange,
    tryReadMediaRange: quiet(false, onlyRange),
    readString,
    tryReadString,
    isValid,
    isValidMediaRange: checking(false),
    write,
    writeMediaRange,
    writeString,
    isWritable,
    isWritableMediaRange,
    isWritableString: (text: string) => isValid(text),
  });
  return format;
}

/** The `Accept` format of the standard's reading: no option set, and the library's refusals. */
export const STANDARD_ACCEPT_FORMAT: AcceptFormat = acceptFormat();

/** The range a read of one alone found. */
function onlyRange(ranges: readonly MediaRange[]): MediaRange {
  const [range] = ranges;
  if (range === undefined) {
    throw new Error('a read of a media range found none');
  }
  return range;
}

function ranged(text: string, from: number, to: number | undefined): number {
  // `null` is no bound, and is refused as a range that is none, so only `undefined` is absent.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const end = to === undefined ? text.length : to;
  checkRange(text, from, end);
  return end;
}

/** A copy of `accept`, read once, where it is an `Accept` of its shape and grammar. */
function checkedAccept(accept: Accept): Accept {
  const copied = acceptSnapshot(accept);
  if (copied === undefined) {
    throw new TypeError('accept must be an Accept value');
  }
  return copied;
}

/** A copy of `range`, read once, where it is a media range of its shape and grammar. */
function checkedRange(range: MediaRange): MediaRange {
  const copied = mediaRangeSnapshot(range);
  if (copied === undefined) {
    throw new TypeError('range must be a media range');
  }
  return copied;
}
