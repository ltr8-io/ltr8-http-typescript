import { isLongerThanCodePoints } from '@ltr8/unicode-units';
import {
  asciiLowerCase,
  DQUOTE,
  EQUALS,
  isOws,
  isQuotedPairChar,
  isRestrictedNameChar,
  isRestrictedNameFirst,
  PLUS,
  scanOws,
  scanToken,
  SEMICOLON,
} from './chars.js';
import {
  ESCAPED,
  isRefused,
  quotedEnd,
  tokenOrQuoted,
  tokenOrQuotedLength,
  unquoted,
  type Refused,
} from './fieldGrammar.js';

declare const brand: unique symbol;

/** One parameter of a media type: `charset` and `utf-8` in `text/html;charset=utf-8`. */
export interface MediaTypeParameter {
  /** The name, in lower case: a token of RFC 9110. */
  readonly name: string;
  /**
   * The value, as it is whether it was written as a token or in quotes: the quotes are not part
   * of it and each `\` escape is the character escaped. It is tabs, spaces and visible ASCII
   * characters, and may be empty. It keeps its case, but `charset`'s, which is in lower case.
   */
  readonly value: string;
}

/**
 * A media type with its parameters, as in `text/html;charset=utf-8`: the type, the subtype and
 * the parameters, and nothing of how the text spelled them. Every spelling of one media type
 * reads to equal values ({@link mediaTypesEqual}), with one text ({@link mediaTypeText}).
 *
 * It is frozen plain data, its parameters included. Only a read makes one, and the type says
 * so: an object that came from none is not assignable to it. So whatever holds a `MediaType`
 * holds names and values of the grammar, and its text can be written into a header as it is.
 */
export interface MediaType {
  /** The top-level type, in lower case: `text` in `text/html`. */
  readonly type: string;
  /** The subtype, in lower case: `ld+json` in `application/ld+json`. */
  readonly subtype: string;
  /**
   * The parameters, in the order of their names as strings, no name twice; empty where the media
   * type has none. An array of pairs and not an object keyed by name, since a name is the
   * text's own and may be `constructor` or `__proto__`; {@link mediaTypeParameter} finds one.
   */
  readonly parameters: readonly MediaTypeParameter[];
  readonly [brand]: true;
}

/**
 * What was wrong with a text refused as a media type. A text that breaks two rules is refused
 * for the first in this order: the `/`; then `MEDIA_RANGE`; then the type, then the subtype,
 * each by its length before its characters; then the parameters from the left, each wholly
 * before the next.
 *
 * - `NO_SLASH`: the text holds no `/`, and a media type is a type and a subtype. No index.
 * - `MEDIA_RANGE`: the type or the subtype is `*`, which is the pattern over media types that
 *   an `Accept` field holds, and not a media type. The index is the first `*`.
 * - `TYPE_LENGTH`: the type, the text before the first `/`, is empty or longer than 127
 *   characters, counted in code points. The index is 0.
 * - `TYPE_CHARACTER`: the type holds a character a name may not hold where it stands: a first
 *   that is not an ASCII letter or digit, or a later one that is neither of those nor one of
 *   `! # $ & - ^ _ . +`. The index is that character.
 * - `SUBTYPE_LENGTH`: the subtype, from the `/` to the first `;`, space or tab or to the end, is
 *   empty or longer than 127 characters, counted in code points. The index is where the subtype
 *   begins.
 * - `SUBTYPE_CHARACTER`: the subtype holds a character a name may not hold where it stands. The
 *   index is that character.
 * - `TRAILING_WHITESPACE`: the text ends in a space or tab after no `;`, `text/html; ` being read.
 *   The index is the first of the whitespace that ends it.
 * - `SEPARATOR`: a character other than `;` stands after the subtype or after a parameter,
 *   where a `;` or the end belongs. The index is that character.
 * - `PARAMETER`: under the format's `refuseParameters`, the media type has a parameter: after a
 *   `;` and the spaces and tabs that follow it, a character other than `;`, judged before any
 *   fault of the parameter's own. An empty parameter is none, so `text/html;` and
 *   `text/html; ;` are read. The index is that character, the parameter's first; of a write of a
 *   media type, the first parameter's in the canonical text the write would have written.
 * - `PARAMETER_NAME`: a parameter is not a token name followed at once by `=`. The index is the
 *   first character after the name's token characters, the text's length where it ends there.
 * - `UNCLOSED_QUOTE`: a quoted parameter value has no closing `"`. The index is the opening `"`.
 * - `QUOTED_PAIR`: a `\` in a quoted parameter value is followed by nothing it may escape,
 *   which is a tab, a space or a visible ASCII character. The index is the `\`.
 * - `QUOTED_CHARACTER`: a quoted parameter value holds, unescaped, a character other than a
 *   tab, a space and the visible ASCII characters. The index is that character.
 * - `NO_VALUE`: a parameter's `=` is followed by neither a `"` nor a token character. The index
 *   is the character after the `=`, the text's length where it ends there.
 * - `DUPLICATE_PARAMETER`: a parameter's name, compared without case, is an earlier
 *   parameter's. The index is the first character of the later name.
 *
 * A length counts code points, a character of two UTF-16 units being one: a name of 126 letters
 * and such a character is 127 long, and is refused for the character. Only a name holding a
 * character beyond ASCII, which is refused either way, has another length in another unit, so
 * the unit decides which of the length and the character is the reason, and never whether the
 * text is refused.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type MediaTypeSyntaxReason =
  | 'NO_SLASH'
  | 'MEDIA_RANGE'
  | 'TYPE_LENGTH'
  | 'TYPE_CHARACTER'
  | 'SUBTYPE_LENGTH'
  | 'SUBTYPE_CHARACTER'
  | 'TRAILING_WHITESPACE'
  | 'SEPARATOR'
  | 'PARAMETER'
  | 'PARAMETER_NAME'
  | 'UNCLOSED_QUOTE'
  | 'QUOTED_PAIR'
  | 'QUOTED_CHARACTER'
  | 'NO_VALUE'
  | 'DUPLICATE_PARAMETER';

/** Why and where a scan stopped: what a `MediaTypeSyntaxError` carries, before one is built. */
export interface SyntaxRefusal {
  readonly reason: MediaTypeSyntaxReason;
  /** The index the reason names, in UTF-16 units; absent for `NO_SLASH`, which names none. */
  readonly index?: number;
}

/** The reasons a media type's parameters are refused for, which a media range shares. */
export type ParameterReason =
  | 'TRAILING_WHITESPACE'
  | 'SEPARATOR'
  | 'PARAMETER_NAME'
  | 'UNCLOSED_QUOTE'
  | 'QUOTED_PAIR'
  | 'QUOTED_CHARACTER'
  | 'NO_VALUE'
  | 'DUPLICATE_PARAMETER';

/** RFC 6838's longest name. */
const MAX_NAME = 127;

const NO_PARAMETERS: readonly MediaTypeParameter[] = Object.freeze([]);

const NO_SLASH: SyntaxRefusal = Object.freeze({ reason: 'NO_SLASH' });

/** Where a media type's components stand in its text, as a read finds them. */
export interface Components {
  /** The index of the `/`, which ends the type. */
  readonly slash: number;
  /** Where the subtype ends, and the parameters begin. */
  readonly subtypeEnd: number;
}

export function isRefusal(scanned: object): scanned is SyntaxRefusal {
  return 'reason' in scanned;
}

/** The first `/` of `[from, to)`, or `to`. */
export function slashOf(text: string, from: number, to: number): number {
  const at = text.indexOf('/', from);
  return at < 0 || at >= to ? to : at;
}

/**
 * The one scanner behind every read and every write of a text: where the components of the media
 * type over `[from, to)` stand, or the first rule it breaks, in the order
 * {@link MediaTypeSyntaxReason} states, a parameter among them where `refuseParameters` is true.
 * It builds nothing of the value, and throws nothing.
 */
export function scanMediaType(
  text: string,
  from: number,
  to: number,
  into?: MediaTypeParameter[],
  refuseParameters = false,
): Components | SyntaxRefusal {
  const slash = slashOf(text, from, to);
  if (slash === to) {
    return NO_SLASH;
  }
  const end = subtypeEnd(text, slash + 1, to);
  if (isStar(text, from, slash)) {
    return { reason: 'MEDIA_RANGE', index: from };
  }
  if (isStar(text, slash + 1, end)) {
    return { reason: 'MEDIA_RANGE', index: slash + 1 };
  }
  const names = scanNames(text, from, slash, end);
  if (names !== undefined) {
    return names;
  }
  const parameters = scanParameters(text, end, to, into, undefined, refuseParameters);
  if (typeof parameters !== 'number') {
    return parameters;
  }
  return { slash, subtypeEnd: end };
}

/**
 * The type over `[from, slash)` and the subtype over `[slash + 1, end)`, each judged by its length
 * and then its characters, or `undefined` where both are names.
 */
export function scanNames(
  text: string,
  from: number,
  slash: number,
  end: number,
): Refused<'TYPE_LENGTH' | 'TYPE_CHARACTER' | 'SUBTYPE_LENGTH' | 'SUBTYPE_CHARACTER'> | undefined {
  return scanType(text, from, slash) ?? scanSubtype(text, slash + 1, end);
}

/** The type over `[from, to)` judged as a name: by its length, then by its characters. */
export function scanType(
  text: string,
  from: number,
  to: number,
): Refused<'TYPE_LENGTH' | 'TYPE_CHARACTER'> | undefined {
  if (!isNameLength(text, from, to)) {
    return { reason: 'TYPE_LENGTH', index: from };
  }
  const character = nameCharacterRefused(text, from, to);
  return character < 0 ? undefined : { reason: 'TYPE_CHARACTER', index: character };
}

/** The subtype over `[from, to)` judged as a name: by its length, then by its characters. */
export function scanSubtype(
  text: string,
  from: number,
  to: number,
): Refused<'SUBTYPE_LENGTH' | 'SUBTYPE_CHARACTER'> | undefined {
  if (!isNameLength(text, from, to)) {
    return { reason: 'SUBTYPE_LENGTH', index: from };
  }
  const character = nameCharacterRefused(text, from, to);
  return character < 0 ? undefined : { reason: 'SUBTYPE_CHARACTER', index: character };
}

/**
 * The media type over `[from, to)`, whose components a scan found where `components` says, with
 * the parameters it found: the one place an object becomes a `MediaType`, its parts judged before
 * it is called.
 */
export function mediaTypeAt(
  text: string,
  from: number,
  components: Components,
  found: MediaTypeParameter[],
): MediaType {
  const { slash, subtypeEnd: end } = components;
  const mediaType = {
    type: asciiLowerCase(text.slice(from, slash)),
    subtype: asciiLowerCase(text.slice(slash + 1, end)),
    parameters: sortedParameters(found),
  };
  return Object.freeze(mediaType) as MediaType;
}

/**
 * The caller's value as a media type of the shape and grammar a read makes, copied, or `undefined`
 * where it is none: an object whose `type` and `subtype` are RFC 6838 names in lower case, and whose
 * `parameters` are as {@link parametersSnapshot} says.
 *
 * Each field is read once, and the copy alone is judged, counted and spelt, so that a getter that
 * answers twice otherwise, a proxy, or an array with an iterator of its own cannot make a write
 * judge one value and spell another. Every value it admits writes a text that reads back to an
 * equal value. It catches nothing: what the caller's own getter or proxy throws passes through.
 */
export function mediaTypeSnapshot(value: unknown): MediaType | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Readonly<Record<string, unknown>>;
  const type = record.type;
  const subtype = record.subtype;
  const parameters = record.parameters;
  if (!isLowerName(type) || !isLowerName(subtype)) {
    return undefined;
  }
  const copied = parametersSnapshot(parameters, false);
  return copied === undefined
    ? undefined
    : (Object.freeze({ type, subtype, parameters: copied }) as MediaType);
}

/** Whether the value is an RFC 6838 name in lower case, as a read makes a type or a subtype. */
export function isLowerName(value: unknown): value is string {
  return typeof value === 'string' && isMediaTypeName(value) && asciiLowerCase(value) === value;
}

/** The greatest `length` an array has; a proxy that answers more is no array of parameters. */
const MOST_ARRAY_LENGTH = 2 ** 32 - 1;

/**
 * The length of the caller's array, read once, or `undefined` where the value is no array or its
 * `length` is no array's. The elements are then read by index below it, once each, so that a hole
 * is `undefined` and no iterator of the caller's is called.
 */
export function arrayLength(value: unknown): number | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const length: unknown = (value as { readonly length: unknown }).length;
  return typeof length === 'number' &&
    Number.isInteger(length) &&
    length >= 0 &&
    length <= MOST_ARRAY_LENGTH
    ? length
    : undefined;
}

/**
 * The caller's parameters as a read makes them, copied into frozen records, or `undefined`: an
 * array whose every element is an object of a `name`, a token in lower case, and a `value`, a
 * string of no character a quoted string cannot hold, `charset`'s in lower case; each name after
 * the one before it, so that none is twice; and, of a media range, `q` none of them, since a read
 * takes it for the weight.
 */
export function parametersSnapshot(
  value: unknown,
  range: boolean,
): readonly MediaTypeParameter[] | undefined {
  const length = arrayLength(value);
  if (length === undefined) {
    return undefined;
  }
  const list = value as readonly unknown[];
  const copied: MediaTypeParameter[] = [];
  let before: string | undefined;
  for (let i = 0; i < length; i++) {
    const parameter = list[i];
    if (typeof parameter !== 'object' || parameter === null) {
      return undefined;
    }
    const record = parameter as Readonly<Record<string, unknown>>;
    const name = record.name;
    const held = record.value;
    if (
      typeof name !== 'string' ||
      name.length === 0 ||
      scanToken(name, 0, name.length) !== name.length ||
      asciiLowerCase(name) !== name ||
      (before !== undefined && !(before < name)) ||
      (range && name === 'q') ||
      typeof held !== 'string' ||
      !isQuotedValue(held) ||
      (name === 'charset' && asciiLowerCase(held) !== held)
    ) {
      return undefined;
    }
    before = name;
    copied.push(Object.freeze({ name, value: held }));
  }
  return copied.length === 0 ? NO_PARAMETERS : Object.freeze(copied);
}

/** Whether every unit of the text is one a quoted string holds, quoted or as itself. */
function isQuotedValue(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (!isQuotedPairChar(text.charCodeAt(i))) {
      return false;
    }
  }
  return true;
}

/** The parameters found, frozen, in the order of their names. */
export function sortedParameters(found: MediaTypeParameter[]): readonly MediaTypeParameter[] {
  return found.length === 0
    ? NO_PARAMETERS
    : Object.freeze(found.sort((a, b) => (a.name < b.name ? -1 : 1)));
}

/** Where the subtype beginning at `from` ends: the first `;`, space or tab, or `to`. */
export function subtypeEnd(text: string, from: number, to: number = text.length): number {
  let i = from;
  while (i < to && !isSeparatorOrWhitespace(text.charCodeAt(i))) {
    i++;
  }
  return i;
}

function isSeparatorOrWhitespace(unit: number): boolean {
  return unit === SEMICOLON || isOws(unit);
}

/** Whether the name over `[from, to)` is `*`, a media range's wildcard. */
export function isStar(text: string, from: number, to: number): boolean {
  return to - from === 1 && text.charCodeAt(from) === 0x2a;
}

/**
 * Whether the name over `[from, to)` is 1 to 127 code points long. A name far from the bound is
 * settled by its UTF-16 units alone, so a long text costs no count of its code points.
 */
function isNameLength(text: string, from: number, to: number): boolean {
  return to > from && (to - from <= MAX_NAME || !isLongerThanCodePoints(text, from, to, MAX_NAME));
}

/** The first character of the name over `[from, to)`, not empty, that may not stand where it does, or -1. */
function nameCharacterRefused(text: string, from: number, to: number): number {
  if (!isRestrictedNameFirst(text.charCodeAt(from))) {
    return from;
  }
  for (let i = from + 1; i < to; i++) {
    if (!isRestrictedNameChar(text.charCodeAt(i))) {
      return i;
    }
  }
  return -1;
}

/**
 * Where a media range's `q` stands, which a read of its parameters fills in: the start and the
 * end of its value as written, quotes and all, the start -1 until one is read.
 */
export interface Weight {
  start: number;
  end: number;
}

/**
 * RFC 9110's `parameters = *( OWS ";" OWS [ parameter ] )` over `[from, to)`, from where the
 * subtype ends: how many parameters it holds, each pushed onto `into` where that is given, or the
 * first refusal. Where `weight` is given, a parameter named `q` in any case is a media range's
 * weight (RFC 9110 §12.5.1): it is put not into `into` but into `weight`, and a second one is a
 * `DUPLICATE_PARAMETER`. Where `refuse` is true the grammar is `*( OWS ";" OWS )`, and a
 * parameter is refused for `PARAMETER` at its first character.
 */
export function scanParameters(
  text: string,
  from: number,
  to: number,
  into: MediaTypeParameter[] | undefined,
  weight: Weight | undefined,
): number | Refused<ParameterReason>;
export function scanParameters(
  text: string,
  from: number,
  to: number,
  into: MediaTypeParameter[] | undefined,
  weight: Weight | undefined,
  refuse: boolean,
): number | Refused<ParameterReason | 'PARAMETER'>;
export function scanParameters(
  text: string,
  from: number,
  to: number,
  into: MediaTypeParameter[] | undefined,
  weight: Weight | undefined,
  refuse = false,
): number | Refused<ParameterReason | 'PARAMETER'> {
  // A set and never an object keyed by name: the names are the text's own.
  let names: Set<string> | undefined;
  let count = 0;
  let i = from;
  while (i < to) {
    const whitespace = i;
    i = scanOws(text, i, to);
    if (i === to) {
      return { reason: 'TRAILING_WHITESPACE', index: whitespace };
    }
    if (text.charCodeAt(i) !== SEMICOLON) {
      return { reason: 'SEPARATOR', index: i };
    }
    i = scanOws(text, i + 1, to);
    if (i === to || text.charCodeAt(i) === SEMICOLON) {
      continue;
    }
    if (refuse) {
      return { reason: 'PARAMETER', index: i };
    }
    const nameStart = i;
    const nameEnd = scanToken(text, nameStart, to);
    if (nameEnd === nameStart || nameEnd === to || text.charCodeAt(nameEnd) !== EQUALS) {
      return { reason: 'PARAMETER_NAME', index: nameEnd };
    }
    const valueStart = nameEnd + 1;
    let valueEnd: number;
    let escaped = false;
    const quoted = valueStart < to && text.charCodeAt(valueStart) === DQUOTE;
    if (quoted) {
      const read = quotedEnd(text, valueStart, to);
      if (isRefused(read)) {
        return read;
      }
      escaped = read >= ESCAPED;
      valueEnd = escaped ? read - ESCAPED : read;
    } else {
      valueEnd = scanToken(text, valueStart, to);
      if (valueEnd === valueStart) {
        return { reason: 'NO_VALUE', index: valueStart };
      }
    }
    i = valueEnd;
    if (
      weight !== undefined &&
      nameEnd - nameStart === 1 &&
      (text.charCodeAt(nameStart) | 0x20) === 0x71
    ) {
      if (weight.start >= 0) {
        return { reason: 'DUPLICATE_PARAMETER', index: nameStart };
      }
      weight.start = valueStart;
      weight.end = valueEnd;
      continue;
    }
    const name = asciiLowerCase(text.slice(nameStart, nameEnd));
    names ??= new Set<string>();
    if (names.has(name)) {
      return { reason: 'DUPLICATE_PARAMETER', index: nameStart };
    }
    names.add(name);
    count++;
    if (into !== undefined) {
      const value = !quoted
        ? text.slice(valueStart, valueEnd)
        : escaped
          ? unquoted(text, valueStart + 1, valueEnd - 1)
          : text.slice(valueStart + 1, valueEnd - 1);
      // RFC 9110 matches a charset's name without case; of no other parameter can that be said
      // without its registration.
      into.push(Object.freeze({ name, value: name === 'charset' ? asciiLowerCase(value) : value }));
    }
  }
  return count;
}

/** The length of a media type's canonical text, in code points, which are its UTF-16 units. */
export function mediaTypeTextLength(mediaType: MediaType): number {
  return (
    mediaType.type.length + 1 + mediaType.subtype.length + parametersLength(mediaType.parameters)
  );
}

/** The length of the parameters as the canonical text writes them, counted and not made. */
export function parametersLength(parameters: readonly MediaTypeParameter[]): number {
  let length = 0;
  for (const { name, value } of parameters) {
    length += 2 + name.length + tokenOrQuotedLength(value);
  }
  return length;
}

/** The parameters as the canonical text writes them, each `;name=value`. */
export function parametersText(parameters: readonly MediaTypeParameter[]): string {
  let text = '';
  for (const parameter of parameters) {
    text += `;${parameter.name}=${tokenOrQuoted(parameter.value)}`;
  }
  return text;
}

/**
 * The canonical text of a media type, the one every spelling of it is written as: the type, `/`
 * and the subtype in lower case, then each parameter in the order of the names as `;`, the name
 * in lower case, `=` and the value, with no whitespace. A value that is a token is written as
 * it is; any other, the empty value included, is written in quotes with a `\` before each `"`
 * and `\` it holds and before nothing else.
 *
 * The text reads back to an equal media type, and two media types have the same text exactly
 * when they are equal, so the text is a key of a `Map` and a member of a `Set` where the value,
 * an object, is not.
 */
export function mediaTypeText(mediaType: MediaType): string {
  return `${mediaType.type}/${mediaType.subtype}${parametersText(mediaType.parameters)}`;
}

/**
 * The structured syntax suffix of RFC 6839, which says what syntax the content is written in:
 * the subtype's text after its last `+`, in lower case, as `json` in `application/ld+json`.
 *
 * @returns the suffix, which is empty where the subtype ends in `+`, or `undefined` where the
 *   subtype holds no `+`
 */
export function mediaTypeSuffix(mediaType: MediaType): string | undefined {
  const subtype = mediaType.subtype;
  for (let i = subtype.length - 1; i >= 0; i--) {
    if (subtype.charCodeAt(i) === PLUS) {
      return subtype.slice(i + 1);
    }
  }
  return undefined;
}

/**
 * The value of the parameter of this name, compared without ASCII case, so that `Charset`
 * finds `charset`.
 *
 * @returns the value, which may be empty, or `undefined` where the media type has no parameter
 *   of the name
 * @throws TypeError if `name` is not a string
 */
export function mediaTypeParameter(mediaType: MediaType, name: string): string | undefined {
  if (typeof name !== 'string') {
    throw new TypeError('name must be a string');
  }
  const folded = asciiLowerCase(name);
  for (const parameter of mediaType.parameters) {
    if (parameter.name === folded) {
      return parameter.value;
    }
  }
  return undefined;
}

/**
 * Whether two media types are the same: the same type, the same subtype, and the same
 * parameters with the same values. However each was spelled does not enter into it: the case of
 * the type, the subtype, the parameter names and a `charset` value, the order of the
 * parameters, the whitespace, and whether a value was a token or in quotes. The case of any
 * other parameter's value does: `boundary=AbC` and `boundary=abc` are two media types.
 */
export function mediaTypesEqual(a: MediaType, b: MediaType): boolean {
  if (a.type !== b.type || a.subtype !== b.subtype || a.parameters.length !== b.parameters.length) {
    return false;
  }
  // Both are in the order of their names, so equal media types hold equal pairs at each index.
  return a.parameters.every((parameter, i) => {
    const other = b.parameters[i];
    return parameter.name === other?.name && parameter.value === other.value;
  });
}

/**
 * Whether `name` may be a type, a subtype or a structured syntax suffix: RFC 6838's
 * `restricted-name`, which is 1 to 127 characters, the first an ASCII letter or digit and each
 * other a letter, a digit or one of `! # $ & - ^ _ . +`. Its case does not enter into it. A
 * name is judged as the type of a media type is: by its length, then by its characters. It
 * throws nothing: what is not a string is not a name.
 */
export function isMediaTypeName(name: string): boolean {
  return (
    typeof name === 'string' &&
    isNameLength(name, 0, name.length) &&
    nameCharacterRefused(name, 0, name.length) < 0
  );
}
