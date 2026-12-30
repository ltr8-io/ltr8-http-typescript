import { codePointLength, quote } from '@ltr8/unicode-units';
import { asciiLowerCase, PLUS } from './chars.js';
import {
  MediaTypeConstraintError,
  MediaTypeSyntaxError,
  type MediaTypeLengthConstraint,
  type MediaTypeValueConstraint,
} from './errors.js';
import {
  boundOf,
  brokenCount,
  brokenLength,
  isLength,
  lengthOption,
  MOST_LENGTH,
  USUAL_LENGTH,
} from './length.js';
import {
  arrayLength,
  mediaTypeSnapshot,
  isMediaTypeName,
  isRefusal,
  mediaTypeAt,
  mediaTypeText,
  mediaTypeTextLength,
  scanMediaType,
  slashOf,
  subtypeEnd,
  type Components,
  type MediaType,
  type MediaTypeParameter,
  type MediaTypeSyntaxReason,
} from './mediaType.js';
import { checkRange, sliced, stringOf } from './range.js';
import { refusalOption } from './refusal.js';

/**
 * Makes the value of a media type a read admits, from the text and where its components stand: the
 * type is `[from, slash)`, the subtype `[slash + 1, subtypeEnd)`, and the parameters, where it has
 * any, `[subtypeEnd, to)`. Every index is into `text`, the text the read was given, counted from
 * its start. Given at the read, it is called once, after the text and the options are judged, and
 * never for a text refused. What it answers is the read's, and it must not answer `null` or
 * `undefined`. It is handed what {@link MediaTypeFormat.writeParts} writes.
 */
export type MediaTypeValue<T> = (
  text: string,
  from: number,
  to: number,
  slash: number,
  subtypeEnd: number,
) => T;

/**
 * What a read of a {@link MediaTypeFormat} throws in place of a media type it refuses. Each method
 * is handed what was read, the very text the read was given and the range, then the format that
 * refused, and then why, and answers the error to throw. It is called only where a read refuses,
 * and never by a quiet read or a check. No method has a default: a caller that answers some kinds
 * as the library does spreads {@link MEDIA_TYPE_READ_REFUSAL}.
 */
export interface MediaTypeReadRefusal {
  /**
   * The error for `[from, to)` of `text`, which is not a media type, for `reason` at `index`, an
   * index into `text` counted from its start, or `undefined` where the reason, `NO_SLASH`, names
   * none.
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: MediaTypeFormat,
    reason: MediaTypeSyntaxReason,
    index: number | undefined,
  ): Error;
  /**
   * The error for `[from, to)` of `text`, whose length of `count` code points breaks `constraint`,
   * the format's `minLength` or `maxLength`, which is `bound`. It is judged before anything else of
   * the text, which may be no media type.
   */
  length(
    text: string,
    from: number,
    to: number,
    format: MediaTypeFormat,
    constraint: MediaTypeLengthConstraint,
    count: number,
    bound: number,
  ): Error;
  /**
   * The error for `[from, to)` of `text`, a media type whose type ends at the `/` at `slash` and
   * whose subtype ends at `subtypeEnd`, each an index into `text`, which breaks `constraint`, the
   * first option in judging order it breaks.
   */
  constraint(
    text: string,
    from: number,
    to: number,
    format: MediaTypeFormat,
    constraint: MediaTypeValueConstraint,
    slash: number,
    subtypeEnd: number,
  ): Error;
}

/**
 * What a write of a {@link MediaTypeFormat} throws in place of what it refuses. A write refuses
 * where the format's read would refuse the text it would write. Each method is handed text, never
 * the value, whole, every index counted from its start: the caller's own text of a `writeString`,
 * the range of a `writeParts`, the caller's own text where the range is all of it, and of a
 * `write` of a media type its canonical text, spelt only for the refusal. A refusal of the length
 * is handed no text. No method has a default.
 */
export interface MediaTypeWriteRefusal {
  /**
   * The error for `text`, written as given, which the format's read refuses for `reason` at
   * `index`, an index into `text`, or `undefined` for `NO_SLASH`, which names none. A write of a
   * media type reaches it only for `PARAMETER`, under `refuseParameters`, handed the canonical text
   * and the index of its first parameter, as a read of that text refuses it.
   */
  syntax(
    text: string,
    format: MediaTypeFormat,
    reason: MediaTypeSyntaxReason,
    index: number | undefined,
  ): Error;
  /**
   * The error for a text, as given or the canonical text of a media type, of `count` code points,
   * which breaks `constraint`, the format's `minLength` or `maxLength`, which is `bound`.
   */
  length(
    format: MediaTypeFormat,
    constraint: MediaTypeLengthConstraint,
    count: number,
    bound: number,
  ): Error;
  /**
   * The error for `text`, a media type whose `/` is at `slash` and whose subtype ends at
   * `subtypeEnd`, counted from its start, which breaks `constraint`.
   */
  constraint(
    text: string,
    format: MediaTypeFormat,
    constraint: MediaTypeValueConstraint,
    slash: number,
    subtypeEnd: number,
  ): Error;
}

/**
 * The refusal a format reads with where it is given none: a {@link MediaTypeSyntaxError} or a
 * {@link MediaTypeConstraintError}, holding nothing of the text. A caller's own refusal spreads it
 * to answer some kinds as the library does.
 */
export const MEDIA_TYPE_READ_REFUSAL: MediaTypeReadRefusal = Object.freeze({
  syntax: (
    text: string,
    from: number,
    to: number,
    _format: MediaTypeFormat,
    reason: MediaTypeSyntaxReason,
    index: number | undefined,
  ) => new MediaTypeSyntaxError(reason, index, text, from, to),
  length: (
    _text: string,
    _from: number,
    _to: number,
    _format: MediaTypeFormat,
    constraint: MediaTypeLengthConstraint,
    count: number,
    bound: number,
  ) => new MediaTypeConstraintError(constraint, bound, count),
  constraint: (
    _text: string,
    _from: number,
    _to: number,
    _format: MediaTypeFormat,
    constraint: MediaTypeValueConstraint,
  ) => new MediaTypeConstraintError(constraint),
});

/**
 * The refusal a format writes with where it is given none: a {@link MediaTypeSyntaxError} or a
 * {@link MediaTypeConstraintError}, holding nothing of the text or the value. A format given none,
 * or given this one by name, which is the same format, throws, of a `writeParts` of a range, a
 * {@link MediaTypeSyntaxError} whose index counts from the start of the text given, as a read of
 * the range does. A copy of this one, as by a spread, is a caller's refusal: it is handed the
 * range's text, and its `syntax` makes an error whose index counts from the range's start.
 */
export const MEDIA_TYPE_WRITE_REFUSAL: MediaTypeWriteRefusal = Object.freeze({
  syntax: (
    text: string,
    _format: MediaTypeFormat,
    reason: MediaTypeSyntaxReason,
    index: number | undefined,
  ) => new MediaTypeSyntaxError(reason, index, text),
  length: (
    _format: MediaTypeFormat,
    constraint: MediaTypeLengthConstraint,
    count: number,
    bound: number,
  ) => new MediaTypeConstraintError(constraint, bound, count),
  constraint: (_text: string, _format: MediaTypeFormat, constraint: MediaTypeValueConstraint) =>
    new MediaTypeConstraintError(constraint),
});

const READ_METHODS = ['syntax', 'length', 'constraint'] as const;

/**
 * What a format of media types admits beyond the grammar, and how it refuses. Every option is
 * optional, and one left out, or given as `undefined`, is at its default. A list is the set of
 * names it holds: its order and a name given twice change nothing, and an empty one admits no
 * media type, so no format is made with it.
 */
export interface MediaTypeFormatOptions {
  /**
   * The least length of a text admitted, in code points of the text as it is written: an integer of
   * 0 or more and no more than {@link maxLength}. Default 0, any.
   */
  readonly minLength?: number;
  /**
   * The greatest length of a text admitted, in code points of the text as it is written, its
   * whitespace and its quotes with it: an integer of 1 to 8,192. Default 1,024. Both figures are the
   * library's own and no standard's. A surrogate pair counts one, and so does a lone surrogate.
   */
  readonly maxLength?: number;
  /**
   * Whether a media type with a parameter is refused, as the text's syntax: for `PARAMETER`, at the
   * parameter's first character, after its `;` and the spaces and tabs that follow it. An empty
   * parameter is none, so `text/html;` is read. Default `false`, the standard's reading.
   */
  readonly refuseParameters?: boolean;
  /**
   * The top-level types admitted, compared without ASCII case: `['text', 'image']` admits
   * `Text/html` and refuses `application/json`. Each is a name as `isMediaTypeName` judges it, and
   * the list holds at least one. Unset, every type.
   */
  readonly types?: readonly string[];
  /**
   * The structured syntax suffixes of RFC 6839 admitted, compared without ASCII case. A suffix
   * admits a subtype that ends with `+` and it, and the subtype that is the suffix itself:
   * `['json']` admits `application/ld+json` and `application/json`, and refuses
   * `application/json+xml` and `application/geojson`. Each is a name as `isMediaTypeName` judges
   * it that holds no `+`, and the list holds at least one. Unset, every subtype.
   */
  readonly suffixes?: readonly string[];
  /** What a read throws in place of a media type it refuses. Default {@link MEDIA_TYPE_READ_REFUSAL}. */
  readonly readRefusal?: MediaTypeReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link MEDIA_TYPE_WRITE_REFUSAL}. */
  readonly writeRefusal?: MediaTypeWriteRefusal;
}

/**
 * The options a format holds, frozen: `minLength`, `maxLength` and `refuseParameters` in force, the
 * defaults included, and each list as it was given, absent where it was unset. It holds no
 * refusal, so `mediaTypeFormat({ ...format.options, readRefusal })` reads as `format` does.
 */
export interface ResolvedMediaTypeFormatOptions {
  readonly minLength: number;
  readonly maxLength: number;
  readonly refuseParameters: boolean;
  readonly types?: readonly string[];
  readonly suffixes?: readonly string[];
}

/**
 * Reads a media type and writes it, under one set of options: made by {@link mediaTypeFormat}. It is
 * frozen, holds no state of a read, and its functions need no `this`, so each may be passed on by
 * itself: `const read = format.read` is the read bound.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units: `from` is 0 and `to`
 * the text's length where unset. Every index it hands or throws is into the text given, counted
 * from its start. The length is judged first, in code points, then the grammar, `refuseParameters`
 * with it, then the options on the value: `types`, `suffixes`.
 *
 * A write answers the text the same format's read gives back as the same value, and refuses where
 * that read would refuse it, for the same reason. A value it reads is a value it writes, for every
 * option but the bound on the length: the canonical text may be shorter than `minLength` though
 * the text read was not. `readString` and `writeString` go both ways under every option.
 */
export interface MediaTypeFormat {
  /** The options the format holds. */
  readonly options: ResolvedMediaTypeFormatOptions;

  /**
   * The media type the text over `[from, to)` spells, if the options admit it.
   *
   * @throws what the format's read refusal answers, by default a `MediaTypeSyntaxError` or a
   *   `MediaTypeConstraintError`, where the text is refused
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => MediaType;
  /**
   * What {@link read} answers, or `undefined` where it would refuse the text; it calls no refusal
   * and makes no error. A `text` that is not a string is `undefined`.
   *
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly tryRead: (text: string, from?: number, to?: number) => MediaType | undefined;
  /**
   * What `value` makes of the media type over `[from, to)`, given where its components stand.
   *
   * @throws what the format's read refusal answers, where the text is refused
   * @throws TypeError if `text` is not a string or `value` is not a function, or if `value`
   *   answers `null` or `undefined`
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly readValue: <T>(text: string, value: MediaTypeValue<T>, from?: number, to?: number) => T;
  /**
   * What {@link readValue} answers, or `undefined` where it would refuse the text.
   *
   * @throws TypeError if `value` is not a function, or answers `null` or `undefined`
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly tryReadValue: <T>(
    text: string,
    value: MediaTypeValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /**
   * The text over `[from, to)` as given, if {@link read} would read it: judged by every option,
   * and refused as that read refuses it. It is not the canonical text.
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
   * Whether {@link read} would answer a media type: no refusal is called and no error made. What
   * is not a string is not one.
   *
   * @throws RangeError if `[from, to)` is not a range of the text
   */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;

  /**
   * The canonical text of `mediaType`, `mediaTypeText`'s, which {@link read} reads back to an
   * equal media type, where this format writes it: its length first, then `refuseParameters`, then
   * the options on the value.
   *
   * @throws what the format's write refusal answers: its `length`, handed no text, or its `syntax`
   *   for `PARAMETER`, at the index of the first parameter, or its `constraint`, each handed the
   *   canonical text, as a read of that text would refuse it
   * @throws TypeError if `mediaType` is no media type
   */
  readonly write: (mediaType: MediaType) => string;
  /**
   * The media type over `[from, to)` of `text`, as given, where its `/` is at `slash` and its
   * subtype ends at `subtypeEnd`: the parts a {@link MediaTypeValue} is handed, which
   * {@link readValue} reads back to the same text. The range's length is judged first; then the
   * parts, which must be where a read finds them; then the rest, as a read of the range judges it.
   * Where the range has no `/`, `slash` and `subtypeEnd` are each `to`, and the write is refused
   * for `NO_SLASH`.
   *
   * @throws what the format's write refusal answers, handed the range's text with each index
   *   counted from the range's start; the library's own, a {@link MediaTypeSyntaxError} whose
   *   index counts from the start of `text`, as a read of the range does, and not from `from`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it, or the range's length is within the
   *   bounds and `slash` or `subtypeEnd` is not where a read finds it
   */
  readonly writeParts: (
    text: string,
    from: number,
    to: number,
    slash: number,
    subtypeEnd: number,
  ) => string;
  /**
   * `text` as given, where {@link readString} reads it.
   *
   * @throws what the format's write refusal answers, handed `text` itself
   * @throws TypeError if `text` is not a string
   */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write `mediaType`: the length of its canonical text, counted and
   * not made, then `refuseParameters`, then the options on the value. No refusal is called and no
   * error made, and what is no media type of a media type's shape and grammar answers `false`.
   */
  readonly isWritable: (mediaType: MediaType) => boolean;
  /**
   * Whether {@link writeParts} would write the parts. No refusal is called and no error made: what
   * is no string, and parts a read would not find, answer `false`.
   *
   * @throws RangeError if `[from, to)` is not a range of the string given
   */
  readonly isWritableParts: (
    text: string,
    from: number,
    to: number,
    slash: number,
    subtypeEnd: number,
  ) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

/** What a judgement answers where a quiet read or a check is refused. */
const REFUSED = Symbol('refused');

/** What a write of a media type with a parameter breaks under `refuseParameters`. */
const PARAMETER = Object.freeze({ reason: 'PARAMETER' } as const);

type Mode = 'read' | 'quiet' | 'write';

/** What a format holds, beside what its options state. */
interface Held {
  readonly options: ResolvedMediaTypeFormatOptions;
  readonly types: readonly string[] | undefined;
  readonly suffixes: readonly string[] | undefined;
  readonly readRefusal: MediaTypeReadRefusal;
  readonly writeRefusal: MediaTypeWriteRefusal;
}

/**
 * A format of the media types the options admit. With no option it reads as
 * {@link STANDARD_MEDIA_TYPE_FORMAT} does.
 *
 * @throws RangeError if a length is out of its range, `minLength` is above `maxLength`, or `types`
 *   or `suffixes` is empty or holds an entry no format can be made with, with the message of the
 *   first that {@link mediaTypeOptionViolations} lists
 * @throws TypeError if `options` is not an object, it holds 1.0's `allowParameters` as anything but
 *   `undefined`, a length is not a number, `refuseParameters` is not a boolean, `types` or
 *   `suffixes` is not an array of strings, or a refusal is not an object whose every method is a
 *   function
 */
export function mediaTypeFormat(options: MediaTypeFormatOptions = {}): MediaTypeFormat {
  const settled = resolved(options);
  const first = violationsOf(settled)[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const held: Held = {
    options: settled,
    types: settled.types?.map(asciiLowerCase),
    suffixes: settled.suffixes?.map(asciiLowerCase),
    readRefusal: refusalOption(
      'readRefusal',
      options.readRefusal,
      READ_METHODS,
      MEDIA_TYPE_READ_REFUSAL,
    ),
    writeRefusal: refusalOption(
      'writeRefusal',
      options.writeRefusal,
      READ_METHODS,
      MEDIA_TYPE_WRITE_REFUSAL,
    ),
  };

  /**
   * The one judgement behind every read and the writes of a text: the components where the text is
   * admitted; else the refusal thrown, of a read or of a write, or {@link REFUSED} where `mode` is
   * quiet, so that no error is made.
   */
  function judged(
    text: string,
    from: number,
    to: number,
    mode: Mode,
    into?: MediaTypeParameter[],
  ): Components | typeof REFUSED {
    const length = brokenLength(text, from, to, settled);
    if (length !== undefined) {
      if (mode === 'quiet') return REFUSED;
      const count = codePointLength(text, from, to);
      const bound = boundOf(length, settled);
      throw mode === 'read'
        ? held.readRefusal.length(text, from, to, format, length, count, bound)
        : held.writeRefusal.length(format, length, count, bound);
    }
    return grammar(text, from, to, mode, into);
  }

  /** {@link judged} of a range whose length is within the bounds: its grammar, then the options. */
  function grammar(
    text: string,
    from: number,
    to: number,
    mode: Mode,
    into?: MediaTypeParameter[],
  ): Components | typeof REFUSED {
    const scanned = scanMediaType(text, from, to, into, settled.refuseParameters);
    if (isRefusal(scanned)) {
      if (mode === 'quiet') return REFUSED;
      if (mode === 'read') {
        throw held.readRefusal.syntax(text, from, to, format, scanned.reason, scanned.index);
      }
      // The library's own error counts its index from the start of the text given, as a read of
      // the range does; a caller's refusal is handed the range's text, with its index into it.
      throw held.writeRefusal === MEDIA_TYPE_WRITE_REFUSAL
        ? new MediaTypeSyntaxError(scanned.reason, scanned.index, text, from, to)
        : held.writeRefusal.syntax(
            sliced(text, from, to),
            format,
            scanned.reason,
            scanned.index === undefined ? undefined : scanned.index - from,
          );
    }
    const { slash, subtypeEnd: end } = scanned;
    // The names are cut from the text only where an option asks them.
    const named = held.types !== undefined || held.suffixes !== undefined;
    const broken = brokenOption(
      held,
      named ? text.slice(from, slash) : '',
      named ? text.slice(slash + 1, end) : '',
    );
    if (broken === undefined) return scanned;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? held.readRefusal.constraint(text, from, to, format, broken, slash, end)
      : held.writeRefusal.constraint(
          sliced(text, from, to),
          format,
          broken,
          slash - from,
          end - from,
        );
  }

  function read(text: string, from = 0, to?: number): MediaType {
    const string = stringOf(text);
    const end = ranged(string, from, to);
    const found: MediaTypeParameter[] = [];
    return mediaTypeAt(string, from, judged(string, from, end, 'read', found) as Components, found);
  }

  function tryRead(text: string, from = 0, to?: number): MediaType | undefined {
    if (typeof text !== 'string') return undefined;
    const end = ranged(text, from, to);
    const found: MediaTypeParameter[] = [];
    const scanned = judged(text, from, end, 'quiet', found);
    return scanned === REFUSED ? undefined : mediaTypeAt(text, from, scanned, found);
  }

  function readValue<T>(text: string, value: MediaTypeValue<T>, from = 0, to?: number): T {
    const string = stringOf(text);
    const make = valueFunction(value);
    const end = ranged(string, from, to);
    const { slash, subtypeEnd: at } = judged(string, from, end, 'read') as Components;
    return made(make(string, from, end, slash, at));
  }

  function tryReadValue<T>(
    text: string,
    value: MediaTypeValue<T>,
    from = 0,
    to?: number,
  ): T | undefined {
    const make = valueFunction(value);
    if (typeof text !== 'string') return undefined;
    const end = ranged(text, from, to);
    const scanned = judged(text, from, end, 'quiet');
    return scanned === REFUSED
      ? undefined
      : made(make(text, from, end, scanned.slash, scanned.subtypeEnd));
  }

  function readString(text: string, from = 0, to?: number): string {
    const string = stringOf(text);
    const end = ranged(string, from, to);
    judged(string, from, end, 'read');
    return sliced(string, from, end);
  }

  function tryReadString(text: string, from = 0, to?: number): string | undefined {
    if (typeof text !== 'string') return undefined;
    const end = ranged(text, from, to);
    return judged(text, from, end, 'quiet') === REFUSED ? undefined : sliced(text, from, end);
  }

  function isValid(text: string, from = 0, to?: number): boolean {
    if (typeof text !== 'string') return false;
    const end = ranged(text, from, to);
    return judged(text, from, end, 'quiet') !== REFUSED;
  }

  /** What a write of `mediaType` breaks, with the length of its canonical text, or `undefined`. */
  function writeBreaks(
    mediaType: MediaType,
  ):
    | { readonly length: MediaTypeLengthConstraint; readonly count: number }
    | { readonly reason: 'PARAMETER' }
    | { readonly option: MediaTypeValueConstraint }
    | undefined {
    const count = mediaTypeTextLength(mediaType);
    const length = brokenCount(count, settled);
    if (length !== undefined) return { length, count };
    if (settled.refuseParameters && mediaType.parameters.length > 0) return PARAMETER;
    const option = brokenOption(held, mediaType.type, mediaType.subtype);
    return option === undefined ? undefined : { option };
  }

  function write(given: MediaType): string {
    // The copy alone is judged and spelt: the caller's object is read once.
    const mediaType = checkedMediaType(given);
    const broken = writeBreaks(mediaType);
    if (broken === undefined) return mediaTypeText(mediaType);
    if ('length' in broken) {
      throw held.writeRefusal.length(
        format,
        broken.length,
        broken.count,
        boundOf(broken.length, settled),
      );
    }
    const text = mediaTypeText(mediaType);
    const slash = mediaType.type.length;
    const end = slash + 1 + mediaType.subtype.length;
    if ('reason' in broken) {
      // The canonical text holds no whitespace, so its first parameter begins after the `;` that
      // ends the subtype, where a read of that text refuses it.
      throw held.writeRefusal.syntax(text, format, broken.reason, end + 1);
    }
    throw held.writeRefusal.constraint(text, format, broken.option, slash, end);
  }

  function isWritable(given: MediaType): boolean {
    const mediaType = mediaTypeSnapshot(given);
    return mediaType !== undefined && writeBreaks(mediaType) === undefined;
  }

  function writeParts(
    text: string,
    from: number,
    to: number,
    slash: number,
    subtypeEnd: number,
  ): string {
    const string = stringOf(text);
    checkRange(string, from, to);
    const length = brokenLength(string, from, to, settled);
    if (length !== undefined) {
      throw held.writeRefusal.length(
        format,
        length,
        codePointLength(string, from, to),
        boundOf(length, settled),
      );
    }
    if (!isRead(string, from, to, slash, subtypeEnd)) {
      throw new RangeError(
        `the text over [${String(from)}, ${String(to)}) has no '/' at ${String(slash)} and no subtype ending at ${String(subtypeEnd)}`,
      );
    }
    grammar(string, from, to, 'write');
    return sliced(string, from, to);
  }

  function isWritableParts(
    text: string,
    from: number,
    to: number,
    slash: number,
    subtypeEnd: number,
  ): boolean {
    if (typeof text !== 'string') {
      return false;
    }
    checkRange(text, from, to);
    const string = text;
    return (
      brokenLength(string, from, to, settled) === undefined &&
      isRead(string, from, to, slash, subtypeEnd) &&
      grammar(string, from, to, 'quiet') !== REFUSED
    );
  }

  function writeString(text: string): string {
    const string = stringOf(text);
    judged(string, 0, string.length, 'write');
    return string;
  }

  function isWritableString(text: string): boolean {
    return isValid(text);
  }

  const format: MediaTypeFormat = Object.freeze({
    options: settled,
    read,
    tryRead,
    readValue,
    tryReadValue,
    readString,
    tryReadString,
    isValid,
    write,
    writeParts,
    writeString,
    isWritable,
    isWritableParts,
    isWritableString,
  });
  return format;
}

/** The format of the standard's reading: no option set, and the library's refusals. */
export const STANDARD_MEDIA_TYPE_FORMAT: MediaTypeFormat = mediaTypeFormat();

/** The end of the range, the text's end where none is given, once the range is checked. */
function ranged(text: string, from: number, to: number | undefined): number {
  // `null` is no bound, and is refused as a range that is none, so only `undefined` is absent.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const end = to === undefined ? text.length : to;
  checkRange(text, from, end);
  return end;
}

function valueFunction<T>(value: MediaTypeValue<T>): MediaTypeValue<T> {
  if (typeof value !== 'function') {
    throw new TypeError('value must be a function');
  }
  return value;
}

/** What a value function made, which is not `null` or `undefined`. */
function made<T>(answer: T): T {
  if (answer === null || answer === undefined) {
    throw new TypeError('value, the value function, answered no value');
  }
  return answer;
}

/** Whether a read of `[from, to)` would hand a value function these parts, its text aside. */
function isRead(text: string, from: number, to: number, slash: number, end: number): boolean {
  return (
    slash === slashOf(text, from, to) &&
    end === (slash === to ? to : subtypeEnd(text, slash + 1, to))
  );
}

/** A copy of `mediaType`, read once, where it is a media type of its shape and grammar. */
function checkedMediaType(mediaType: MediaType): MediaType {
  const copied = mediaTypeSnapshot(mediaType);
  if (copied === undefined) {
    throw new TypeError('mediaType must be a media type');
  }
  return copied;
}

/**
 * The first option of `held`, in judging order, that a media type of this type and subtype breaks,
 * or `undefined`. The names are compared without ASCII case.
 */
function brokenOption(
  held: Held,
  type: string,
  subtype: string,
): MediaTypeValueConstraint | undefined {
  if (held.types !== undefined && !held.types.includes(asciiLowerCase(type))) {
    return 'TYPES';
  }
  if (held.suffixes !== undefined) {
    const folded = asciiLowerCase(subtype);
    if (!held.suffixes.some((suffix) => isOrEndsWith(folded, suffix))) {
      return 'SUFFIXES';
    }
  }
  return undefined;
}

/** Whether the subtype is the suffix, or ends with `+` and the suffix; both are in lower case. */
function isOrEndsWith(subtype: string, suffix: string): boolean {
  if (subtype === suffix) {
    return true;
  }
  const plus = subtype.length - suffix.length - 1;
  return plus >= 0 && subtype.charCodeAt(plus) === PLUS && subtype.endsWith(suffix);
}

/**
 * What is wrong with options no format can be made with, as {@link mediaTypeOptionViolations}
 * reports it:
 *
 * - `EMPTY`: `types` or `suffixes` is an empty list, which admits no media type.
 * - `OUT_OF_RANGE`: a length is no integer the option can hold, or the entry of the list at
 *   {@link MediaTypeOptionViolation.index} is not one it can: a name `isMediaTypeName` refuses, or
 *   a suffix holding `+`, a suffix being the text after a subtype's last `+`. A suffix that is
 *   both is told of the `+`.
 * - `CONFLICT`: `minLength` is above `maxLength`, given or by default, so that no text is of both.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type MediaTypeOptionRule = 'EMPTY' | 'OUT_OF_RANGE' | 'CONFLICT';

/** An option of a format that a violation names, as the options object spells it. */
export type MediaTypeOption = 'minLength' | 'maxLength' | 'types' | 'suffixes';

/** One reason options make no format, as frozen plain data. */
export interface MediaTypeOptionViolation {
  /** What is wrong. */
  readonly rule: MediaTypeOptionRule;
  /** The option at fault. */
  readonly option: MediaTypeOption;
  /** For `CONFLICT`: the option it admits no text with. Absent otherwise. */
  readonly other?: MediaTypeOption;
  /** For `OUT_OF_RANGE` of a list: the index in it of the entry at fault. Absent otherwise. */
  readonly index?: number;
  /**
   * The violation in words, for reading: it may change. An entry, the caller's own argument, is
   * quoted by ltr8-unicode-units' quotation, so that no entry breaks or forges a line of a log.
   */
  readonly message: string;
}

/**
 * Everything in the options that no format can be made with, that of the lengths first, then that
 * of `types` and that of `suffixes`: a list that is empty, or each entry of it that is refused, in
 * its order. Empty where {@link mediaTypeFormat} takes the options. The refusals are judged only
 * for their type.
 *
 * @throws TypeError if `options` is not an object, it holds 1.0's `allowParameters` as anything but
 *   `undefined`, a length is not a number, `refuseParameters` is not a boolean, `types` or
 *   `suffixes` is not an array of strings, or a refusal is not an object whose every method is a
 *   function
 */
export function mediaTypeOptionViolations(
  options: MediaTypeFormatOptions = {},
): readonly MediaTypeOptionViolation[] {
  const settled = resolved(options);
  refusalOption('readRefusal', options.readRefusal, READ_METHODS, MEDIA_TYPE_READ_REFUSAL);
  refusalOption('writeRefusal', options.writeRefusal, READ_METHODS, MEDIA_TYPE_WRITE_REFUSAL);
  return violationsOf(settled);
}

/** The refusal of 1.0's `allowParameters`, which names the key in its place and no value. */
const REMOVED_KEY = 'allowParameters is removed: refuseParameters takes its place';

/**
 * The options with `minLength`, `maxLength` and `refuseParameters` stated and each list given
 * copied, so that a later change to the caller's array changes no format.
 */
function resolved(options: MediaTypeFormatOptions): ResolvedMediaTypeFormatOptions {
  // `Object` answers its argument only where that is an object, so this refuses `null` too.
  if (Object(options) !== options) {
    throw new TypeError('options must be an object');
  }
  // A caller of 1.0 that still sets the key its read ignored would have parameters admitted where
  // it refused them, and JavaScript says nothing of an unknown key; the key is never honoured.
  if ((options as Readonly<Record<string, unknown>>).allowParameters !== undefined) {
    throw new TypeError(REMOVED_KEY);
  }
  // Only `undefined` is an option left out: `null` is a value of the wrong type.
  const refuseParameters: unknown = options.refuseParameters;
  if (refuseParameters !== undefined && typeof refuseParameters !== 'boolean') {
    throw new TypeError('refuseParameters must be a boolean');
  }
  const minLength = lengthOption('minLength', options.minLength) ?? 0;
  const maxLength = lengthOption('maxLength', options.maxLength) ?? USUAL_LENGTH;
  const types = names('types', options.types);
  const suffixes = names('suffixes', options.suffixes);
  return Object.freeze({
    minLength,
    maxLength,
    refuseParameters: refuseParameters === true,
    ...(types === undefined ? {} : { types }),
    ...(suffixes === undefined ? {} : { suffixes }),
  });
}

function names(
  option: string,
  given: readonly string[] | undefined,
): readonly string[] | undefined {
  if (given === undefined) {
    return undefined;
  }
  // The list is read once: its `length` once and each entry once by index, so that no iterator,
  // getter or proxy of the caller's makes the format judge one list and hold another. A hole is
  // `undefined`, and so no string.
  const length = arrayLength(given);
  if (length === undefined) {
    throw new TypeError(`${option} must be an array of strings`);
  }
  const copied: string[] = [];
  for (let i = 0; i < length; i++) {
    const name: unknown = (given as readonly unknown[])[i];
    if (typeof name !== 'string') {
      throw new TypeError(`${option} must be an array of strings`);
    }
    copied.push(name);
  }
  return Object.freeze(copied);
}

function violationsOf(
  options: ResolvedMediaTypeFormatOptions,
): readonly MediaTypeOptionViolation[] {
  const found: MediaTypeOptionViolation[] = [];
  const { minLength, maxLength, types, suffixes } = options;
  const least = isLength(minLength, 0);
  const most = isLength(maxLength, 1);
  if (!least) {
    found.push(notALength('minLength', 0));
  }
  if (!most) {
    found.push(notALength('maxLength', 1));
  }
  if (least && most && minLength > maxLength) {
    found.push(
      Object.freeze({
        rule: 'CONFLICT',
        option: 'minLength',
        other: 'maxLength',
        message: `minLength, ${String(minLength)}, is above maxLength, ${String(maxLength)}, and no text is of both`,
      }),
    );
  }
  if (types?.length === 0) {
    found.push(empty('types'));
  }
  types?.forEach((name, index) => {
    if (!isMediaTypeName(name)) {
      found.push(notAName('types', index, name));
    }
  });
  if (suffixes?.length === 0) {
    found.push(empty('suffixes'));
  }
  suffixes?.forEach((name, index) => {
    // The `+` is judged first, so that an entry that also breaks the name's grammar is told of
    // the `+`, which is what a caller that listed a whole subtype needs to hear.
    if (name.includes('+')) {
      found.push(
        Object.freeze({
          rule: 'OUT_OF_RANGE',
          option: 'suffixes',
          index,
          message: `suffixes holds ${quote(name)}, and a suffix is the text after a subtype's last '+'`,
        }),
      );
    } else if (!isMediaTypeName(name)) {
      found.push(notAName('suffixes', index, name));
    }
  });
  return Object.freeze(found);
}

function notALength(option: MediaTypeOption, least: number): MediaTypeOptionViolation {
  return Object.freeze({
    rule: 'OUT_OF_RANGE',
    option,
    message: `${option} must be an integer of ${String(least)} to ${String(MOST_LENGTH)}`,
  });
}

function empty(option: MediaTypeOption): MediaTypeOptionViolation {
  return Object.freeze({
    rule: 'EMPTY',
    option,
    message: `${option} is empty, and admits no media type`,
  });
}

function notAName(option: MediaTypeOption, index: number, name: string): MediaTypeOptionViolation {
  return Object.freeze({
    rule: 'OUT_OF_RANGE',
    option,
    index,
    message: `${option} holds ${quote(name)}, which is not an RFC 6838 name`,
  });
}
