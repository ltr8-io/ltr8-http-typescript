import { asciiLowerCase } from './chars.js';
import type { AcceptSyntaxReason } from './acceptErrors.js';
import { elementEnd, elementStart, isRefused, type Refused } from './fieldGrammar.js';
import {
  arrayLength,
  isLowerName,
  parametersSnapshot,
  isStar,
  parametersLength,
  parametersText,
  scanParameters,
  scanSubtype,
  scanType,
  slashOf,
  sortedParameters,
  subtypeEnd,
  type MediaType,
  type MediaTypeParameter,
  type Weight,
} from './mediaType.js';

declare const rangeBrand: unique symbol;
declare const acceptBrand: unique symbol;

/**
 * A media range of an `Accept` field (RFC 9110 §12.5.1), with the weight that follows it:
 * `*` `/` `*`, every media type; `type/*`, every subtype of one type; or `type/subtype`, one media
 * type; each with parameters. It is a pattern over media types and not one, so a media type's read
 * refuses it.
 *
 * It is frozen plain data, its parameters included, and only a read makes one. Its parameters are
 * read and compared as a media type's are. A parameter named `q`, in any case and wherever it
 * stands, is the weight and no parameter of the range.
 */
export interface MediaRange {
  /** The top-level type, in lower case, or `*` where the range is `*` `/` `*`. */
  readonly type: string;
  /** The subtype, in lower case, or `*` where the range is `type/*` or `*` `/` `*`. */
  readonly subtype: string;
  /** The parameters but the weight, as a media type holds them: in the order of their names. */
  readonly parameters: readonly MediaTypeParameter[];
  /**
   * The weight, RFC 9110 §12.4.2's `qvalue` in thousandths: an integer from 0 to 1,000, 0 not
   * acceptable, 1,000 where the range has no `q`. Three decimal places are all a weight has, so
   * the integer holds each exactly, as no binary fraction holds 0.001.
   */
  readonly weight: number;
  readonly [rangeBrand]: true;
}

/**
 * The value of an `Accept` field (RFC 9110 §12.5.1): the media ranges a request prefers, each with
 * its weight, in the order the field gives them. It is frozen plain data, and only a read makes
 * one. A text of no range, the empty text or `,`, is an `Accept` of no range, which gives every
 * media type the weight 0 (§12.4.3); a request with no `Accept` field has no preference, and is no
 * value of this type.
 */
export interface Accept {
  /** The ranges, in the field's order; empty elements are none of them. */
  readonly ranges: readonly MediaRange[];
  readonly [acceptBrand]: true;
}

/** The weight of a range with no `q`, and the greatest: 1. */
const ONE = 1000;

const NO_RANGES: readonly MediaRange[] = Object.freeze([]);

/**
 * The weight over `[from, to)`, in thousandths, or the complement of the index of the first
 * character `( "0" [ "." 0*3DIGIT ] ) / ( "1" [ "." 0*3("0") ] )` does not admit where it stands.
 */
function qvalue(text: string, from: number, to: number): number {
  if (from === to) {
    return ~from;
  }
  const units = text.charCodeAt(from);
  if (units !== 0x30 && units !== 0x31) {
    return ~from;
  }
  let i = from + 1;
  if (i === to) {
    return units === 0x31 ? ONE : 0;
  }
  if (text.charCodeAt(i) !== 0x2e) {
    return ~i;
  }
  i++;
  let weight = units === 0x31 ? ONE : 0;
  const greatest = units === 0x31 ? 0x30 : 0x39;
  for (let place = 100; place >= 1 && i < to; place /= 10, i++) {
    const digit = text.charCodeAt(i);
    if (digit < 0x30 || digit > greatest) {
      return ~i;
    }
    weight += (digit - 0x30) * place;
  }
  return i === to ? weight : ~i;
}

/** `weight`, in thousandths, as the shortest `qvalue` that reads as it: `0.5`, not `0.500`. */
function qvalueText(weight: number): string {
  if (weight === ONE || weight === 0) {
    return weight === ONE ? '1' : '0';
  }
  return `0.${String(weight).padStart(3, '0').replace(/0+$/, '')}`;
}

/**
 * Reads the media range and weight over `[from, to)`, an element of an `Accept` list, pushing it
 * onto `into` where that is given and building nothing where it is not, and answers `undefined` or
 * the refusal. The range is judged as a media type is, in the same order and by the same code, with
 * `*` admitted where the range's grammar admits it, and its weight last.
 */
export function scanMediaRange(
  text: string,
  from: number,
  to: number,
  into: MediaRange[] | undefined,
): Refused<AcceptSyntaxReason> | undefined {
  const slash = slashOf(text, from, to);
  if (slash === to) {
    return { reason: 'NO_SLASH', index: from };
  }
  const end = subtypeEnd(text, slash + 1, to);
  const anySubtype = isStar(text, slash + 1, end);
  // A star type stands only before a star subtype: `*/html` is no range, and its `*` is no type's
  // character.
  const anyType = anySubtype && isStar(text, from, slash);
  if (!anyType) {
    const type = scanType(text, from, slash);
    if (type !== undefined) return type;
  }
  if (!anySubtype) {
    const subtype = scanSubtype(text, slash + 1, end);
    if (subtype !== undefined) return subtype;
  }
  const weightAt: Weight = { start: -1, end: -1 };
  const found: MediaTypeParameter[] | undefined = into === undefined ? undefined : [];
  const read = scanParameters(text, end, to, found, weightAt);
  if (isRefused(read)) {
    return read;
  }
  let weight = ONE;
  if (weightAt.start >= 0) {
    weight = qvalue(text, weightAt.start, weightAt.end);
    if (weight < 0) {
      return { reason: 'WEIGHT', index: ~weight };
    }
  }
  if (into !== undefined) {
    const range = {
      type: anyType ? '*' : asciiLowerCase(text.slice(from, slash)),
      subtype: anySubtype ? '*' : asciiLowerCase(text.slice(slash + 1, end)),
      parameters: sortedParameters(found ?? []),
      weight,
    };
    into.push(Object.freeze(range) as MediaRange);
  }
  return undefined;
}

/**
 * Reads the `Accept` value over `[from, to)` by RFC 9110 §5.6.1's list rule, each element as a
 * media range, pushing each onto `into` where that is given, and answers `undefined` or the first
 * refusal from the left.
 */
export function scanAccept(
  text: string,
  from: number,
  to: number,
  into: MediaRange[] | undefined,
): Refused<AcceptSyntaxReason> | undefined {
  for (let start = elementStart(text, from, to); start < to;) {
    const end = elementEnd(text, start, to);
    const refused = scanMediaRange(text, start, end, into);
    if (refused !== undefined) {
      return refused;
    }
    start = elementStart(text, end, to);
  }
  return undefined;
}

/** The `Accept` of these ranges, frozen: the one place an object becomes an `Accept`. */
export function acceptOf(ranges: MediaRange[]): Accept {
  const accept = { ranges: ranges.length === 0 ? NO_RANGES : Object.freeze(ranges) };
  return Object.freeze(accept) as Accept;
}

/**
 * The caller's value as a media range of the shape and grammar a read makes, copied, or
 * `undefined`: `*` and `*`, a name and `*`, or two names, each name an RFC 6838 name in lower case;
 * parameters as a media type's, none named `q`; and a weight, an integer of thousandths from 0 to
 * 1,000. Each field is read once and the copy alone is judged and spelt, as of a media type.
 */
export function mediaRangeSnapshot(value: unknown): MediaRange | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Readonly<Record<string, unknown>>;
  const type = record.type;
  const subtype = record.subtype;
  const parameters = record.parameters;
  const weight = record.weight;
  if (
    !(type === '*'
      ? subtype === '*'
      : isLowerName(type) && (subtype === '*' || isLowerName(subtype))) ||
    typeof weight !== 'number' ||
    !Number.isInteger(weight) ||
    weight < 0 ||
    weight > ONE
  ) {
    return undefined;
  }
  const copied = parametersSnapshot(parameters, true);
  return copied === undefined
    ? undefined
    : (Object.freeze({ type, subtype, parameters: copied, weight }) as MediaRange);
}

/**
 * The caller's value as an `Accept`, copied, or `undefined`: an object whose `ranges` is an array
 * of media ranges, read by index over one read of its `length`, a hole being no range.
 */
export function acceptSnapshot(value: unknown): Accept | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const ranges = (value as Readonly<Record<string, unknown>>).ranges;
  const length = arrayLength(ranges);
  if (length === undefined) {
    return undefined;
  }
  const list = ranges as readonly unknown[];
  const copied: MediaRange[] = [];
  for (let i = 0; i < length; i++) {
    const range = mediaRangeSnapshot(list[i]);
    if (range === undefined) {
      return undefined;
    }
    copied.push(range);
  }
  return acceptOf(copied);
}

/**
 * The canonical text of a media range: as a media type's canonical text is written, `*` as the type
 * or the subtype where it is one, then, where its weight is not 1,000, `;q=` and the weight in the
 * fewest digits that spell it (`0`, `0.5`, `0.05`, `0.001`). It reads back to an equal range.
 */
export function mediaRangeText(range: MediaRange): string {
  const text = `${range.type}/${range.subtype}${parametersText(range.parameters)}`;
  return range.weight === ONE ? text : `${text};q=${qvalueText(range.weight)}`;
}

/** The length of {@link mediaRangeText}'s text, in code points, which are its UTF-16 units. */
export function mediaRangeTextLength(range: MediaRange): number {
  const length = range.type.length + 1 + range.subtype.length + parametersLength(range.parameters);
  return range.weight === ONE ? length : length + 3 + qvalueText(range.weight).length;
}

/**
 * The canonical text of an `Accept` value: each range's, in order, joined by `, `, as RFC 9110
 * §5.3 advises; empty for an `Accept` of no range. It reads back to the same ranges, and may be
 * longer than the field it was read from.
 */
export function acceptText(accept: Accept): string {
  return accept.ranges.map(mediaRangeText).join(', ');
}

/** The length of {@link acceptText}'s text, in code points, counted and not made. */
export function acceptTextLength(accept: Accept): number {
  let length = accept.ranges.length === 0 ? 0 : 2 * (accept.ranges.length - 1);
  for (const range of accept.ranges) {
    length += mediaRangeTextLength(range);
  }
  return length;
}

/**
 * Whether `mediaType` is one the range covers: its type is the range's or the range's is `*`, its
 * subtype is the range's or the range's is `*`, and it has each of the range's parameters with an
 * equal value, as `mediaTypesEqual` compares one. It may have others. The weight plays no part.
 */
export function mediaRangeMatches(range: MediaRange, mediaType: MediaType): boolean {
  if (
    (range.type !== '*' && range.type !== mediaType.type) ||
    (range.subtype !== '*' && range.subtype !== mediaType.subtype)
  ) {
    return false;
  }
  return range.parameters.every(({ name, value }) =>
    mediaType.parameters.some((held) => held.name === name && held.value === value),
  );
}

/**
 * Whether two media ranges are the same: the type, the subtype, the parameters and the weight,
 * however each was spelled.
 */
export function mediaRangesEqual(a: MediaRange, b: MediaRange): boolean {
  return (
    a.type === b.type &&
    a.subtype === b.subtype &&
    a.weight === b.weight &&
    a.parameters.length === b.parameters.length &&
    // Both are in the order of their names, so equal ranges hold equal pairs at each index.
    a.parameters.every((parameter, i) => {
      const other = b.parameters[i];
      return parameter.name === other?.name && parameter.value === other.value;
    })
  );
}

/** Whether two `Accept` values are the same: equal ranges in the same order. */
export function acceptsEqual(a: Accept, b: Accept): boolean {
  return (
    a.ranges.length === b.ranges.length &&
    a.ranges.every((range, i) => {
      const other = b.ranges[i];
      return other !== undefined && mediaRangesEqual(range, other);
    })
  );
}

/** How specific a range is: `type/subtype` over `type/*` over `*` `/` `*`. */
function kind(range: MediaRange): number {
  return range.type === '*' ? 0 : range.subtype === '*' ? 1 : 2;
}

/** Whether `range` is more specific than `other`: by its kind, then by its count of parameters. */
function precedes(range: MediaRange, other: MediaRange): boolean {
  const a = kind(range);
  const b = kind(other);
  return a !== b ? a > b : range.parameters.length > other.parameters.length;
}

/**
 * The weight the field gives `mediaType`, in thousandths from 0 to 1,000, by RFC 9110 §12.5.1: the
 * weight of the most specific range that matches it. `type/subtype` is more specific than
 * `type/*`, which is more specific than `*` `/` `*`; of two of one kind, the one with more
 * parameters; of two as specific, the first in the field. Where no range matches, the weight is 0,
 * not acceptable (§12.4.3), and so it is for every media type of an `Accept` of no range.
 */
export function acceptWeight(accept: Accept, mediaType: MediaType): number {
  let decides: MediaRange | undefined;
  for (const range of accept.ranges) {
    if (
      (decides === undefined || precedes(range, decides)) &&
      mediaRangeMatches(range, mediaType)
    ) {
      decides = range;
    }
  }
  return decides === undefined ? 0 : decides.weight;
}
