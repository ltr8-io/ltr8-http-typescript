import {
  BACKSLASH,
  COMMA,
  DQUOTE,
  isOws,
  isQdtext,
  isQuotedPairChar,
  isTchar as isTcharUnit,
  scanOws,
  scanOwsBack,
  scanToken,
  scanTokenBack,
} from './chars.js';
import { checkRange, sliced, stringOf } from './range.js';

/**
 * What was wrong with a text refused by the field grammar, with the index each names. The first
 * five are a quoted string's, judged from the left, and the rest a field value's, judged from the
 * left too:
 *
 * - `NO_OPENING_QUOTE`: the text does not begin with `"`. The index is where it begins, its end
 *   where it is empty.
 * - `UNCLOSED_QUOTE`: the quoted string has no closing `"`. The index is the opening `"`.
 * - `QUOTED_PAIR`: a `\` is not followed by a tab, a space or a visible ASCII character, all that
 *   RFC 9110 §5.6.4's `quoted-pair` escapes. The index is the `\`.
 * - `QUOTED_CHARACTER`: a character `qdtext` does not admit, without `obs-text`: a control other
 *   than a tab, DEL, or a character beyond US-ASCII. The index is that character. Of a value given
 *   to {@link tokenOrQuotedString}, a character no quoted string can hold, quoted or escaped.
 * - `AFTER_CLOSING_QUOTE`: the text goes on after the closing `"`. The index is the character
 *   after it.
 * - `LEADING_WHITESPACE`: the field value begins with a space or a tab. The index is where it
 *   begins.
 * - `TRAILING_WHITESPACE`: the field value ends in spaces or tabs. The index is the first of them.
 * - `CR_LF_OR_NUL`: the field value holds a CR, an LF or a NUL, which RFC 9110 §5.5 calls invalid
 *   and dangerous. The index is that character.
 * - `CONTROL`: the field value holds another control, or DEL. The index is that character.
 * - `BEYOND_ASCII`: the field value holds a character beyond US-ASCII. The index is that
 *   character, the first unit of a surrogate pair.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type FieldSyntaxReason =
  | 'NO_OPENING_QUOTE'
  | 'UNCLOSED_QUOTE'
  | 'QUOTED_PAIR'
  | 'QUOTED_CHARACTER'
  | 'AFTER_CLOSING_QUOTE'
  | 'LEADING_WHITESPACE'
  | 'TRAILING_WHITESPACE'
  | 'CR_LF_OR_NUL'
  | 'CONTROL'
  | 'BEYOND_ASCII';

/**
 * Thrown where a text is not of RFC 9110 section 5's field grammar where a question of it reads
 * one: not a quoted string, not a field value, or a value no quoted string can write.
 * {@link reason} and {@link index} say what was wrong and where, and are the same in every port of
 * this library; {@link detail} and the message are for reading and may change. It holds nothing of
 * the text, in its message, its fields or a cause, and is safe to log.
 *
 * It is the field grammar's one kind of refusal, a `SyntaxError`, and is no
 * `MediaTypeParserError`, whose kinds are a media type's.
 */
export class FieldSyntaxError extends SyntaxError {
  override readonly name = 'FieldSyntaxError';

  /** Why the text was refused. */
  readonly reason: FieldSyntaxReason;

  /**
   * The index, from 0, that the {@link reason} names, in UTF-16 units of the text given, counted
   * from its start and not from a range's. Every reason names one.
   */
  readonly index: number;

  /**
   * What is wrong, as words that follow the text or a name for it, with the index: `has a quoted
   * string with no closing '"', opened at index 0`. It holds no character of the text.
   */
  readonly detail: string;

  /** Of the reason and the index refused. */
  constructor(reason: FieldSyntaxReason, index: number) {
    const detail = detailOf(reason, index);
    super(`not of the field grammar: the text ${detail}`);
    this.reason = reason;
    this.index = index;
    this.detail = detail;
  }
}

function detailOf(reason: FieldSyntaxReason, index: number): string {
  const where = `index ${String(index)}`;
  switch (reason) {
    case 'NO_OPENING_QUOTE':
      return `does not begin with '"' at ${where}, and a quoted string does`;
    case 'UNCLOSED_QUOTE':
      return `has a quoted string with no closing '"', opened at ${where}`;
    case 'QUOTED_PAIR':
      return `has a backslash at ${where} escaping nothing it may escape`;
    case 'QUOTED_CHARACTER':
      return `has a character at ${where} that a quoted string may not hold`;
    case 'AFTER_CLOSING_QUOTE':
      return `goes on at ${where}, after the quoted string's closing '"'`;
    case 'LEADING_WHITESPACE':
      return `begins with whitespace at ${where}, and a field value does not`;
    case 'TRAILING_WHITESPACE':
      return `ends in whitespace from ${where}, and a field value does not`;
    case 'CR_LF_OR_NUL':
      return `has a CR, an LF or a NUL at ${where}, which no field value may hold`;
    case 'CONTROL':
      return `has a control character at ${where}, which no field value may hold`;
    case 'BEYOND_ASCII':
      return `has a character beyond US-ASCII at ${where}, which this library admits in no field value`;
  }
}

/** Why and where a scan stopped, before an error is built of it. */
export interface Refused<R extends string> {
  readonly reason: R;
  readonly index: number;
}

/** Whether a scan's answer is a refusal and not a figure. */
export function isRefused<R extends string>(answer: number | Refused<R>): answer is Refused<R> {
  return typeof answer !== 'number';
}

/** Added to what {@link quotedEnd} answers where the quoted string holds a `quoted-pair`. */
export const ESCAPED = 2 ** 32;

/**
 * Reads the quoted string whose opening `"` is at `open`, no further than `to`, and answers where
 * it ends, after its closing `"`, with {@link ESCAPED} added where it holds a `quoted-pair`; or
 * the first refusal. A media type's parameter value is read by it.
 */
export function quotedEnd(
  text: string,
  open: number,
  to: number,
): number | Refused<'UNCLOSED_QUOTE' | 'QUOTED_PAIR' | 'QUOTED_CHARACTER'> {
  let escaped = false;
  let i = open + 1;
  for (;;) {
    if (i >= to) {
      return { reason: 'UNCLOSED_QUOTE', index: open };
    }
    const unit = text.charCodeAt(i);
    if (unit === DQUOTE) {
      return escaped ? i + 1 + ESCAPED : i + 1;
    }
    if (unit === BACKSLASH) {
      if (i + 1 >= to || !isQuotedPairChar(text.charCodeAt(i + 1))) {
        return { reason: 'QUOTED_PAIR', index: i };
      }
      escaped = true;
      i += 2;
    } else if (isQdtext(unit)) {
      i++;
    } else {
      return { reason: 'QUOTED_CHARACTER', index: i };
    }
  }
}

/** The quoted string's content over `[from, to)`, which holds a `quoted-pair`, each read. */
export function unquoted(text: string, from: number, to: number): string {
  let value = '';
  let copied = from;
  for (let i = from; i < to; i++) {
    if (text.charCodeAt(i) === BACKSLASH) {
      value += text.slice(copied, i);
      i++;
      copied = i;
    }
  }
  return value + text.slice(copied, to);
}

/** The value a quoted string over `[open, end)` holds, `end` as {@link quotedEnd} answered it. */
function quotedValue(text: string, open: number, read: number): string {
  return read >= ESCAPED
    ? unquoted(text, open + 1, read - ESCAPED - 1)
    : text.slice(open + 1, read - 1);
}

/** Whether `value`, all of it, is a `token`. */
export function isWholeToken(value: string): boolean {
  return value.length > 0 && scanToken(value, 0, value.length) === value.length;
}

/**
 * `value` as a token where it is one, and otherwise quoted, with a `\` before each `"` and `\`.
 * The value is one a quoted string can hold, as every value a read admits is.
 */
export function tokenOrQuoted(value: string): string {
  if (isWholeToken(value)) {
    return value;
  }
  let out = '"';
  let copied = 0;
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit === DQUOTE || unit === BACKSLASH) {
      out += `${value.slice(copied, i)}\\`;
      copied = i;
    }
  }
  return `${out}${value.slice(copied)}"`;
}

/** The length of {@link tokenOrQuoted}'s text of `value`, counted and not made. */
export function tokenOrQuotedLength(value: string): number {
  if (isWholeToken(value)) {
    return value.length;
  }
  let length = value.length + 2;
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit === DQUOTE || unit === BACKSLASH) {
      length++;
    }
  }
  return length;
}

/**
 * Where the quoted string whose opening `"` is at `open` ends, after its closing `"`, found and not
 * judged: a `\` takes the unit after it, and any other but `"` stands for itself. -1 where it is
 * not closed before `to`, a `\` that is the last unit included. The list rule steps over a quoted
 * string by it, so that a list's elements are found also where one of them is refused.
 */
function quotedStringEnd(text: string, open: number, to: number): number {
  let i = open + 1;
  while (i < to) {
    const unit = text.charCodeAt(i);
    if (unit === DQUOTE) {
      return i + 1;
    }
    i += unit === BACKSLASH && i + 1 < to ? 2 : 1;
  }
  return -1;
}

type QuotedStringReason =
  | 'NO_OPENING_QUOTE'
  | 'UNCLOSED_QUOTE'
  | 'QUOTED_PAIR'
  | 'QUOTED_CHARACTER'
  | 'AFTER_CLOSING_QUOTE';

/** The quoted string that is the whole of `[from, to)`: what {@link quotedEnd} answers, or a refusal. */
function quotedString(
  text: string,
  from: number,
  to: number,
): number | Refused<QuotedStringReason> {
  if (from === to || text.charCodeAt(from) !== DQUOTE) {
    return { reason: 'NO_OPENING_QUOTE', index: from };
  }
  const read = quotedEnd(text, from, to);
  if (!isRefused(read) && read % ESCAPED !== to) {
    return { reason: 'AFTER_CLOSING_QUOTE', index: read % ESCAPED };
  }
  return read;
}

type FieldValueReason =
  'LEADING_WHITESPACE' | 'TRAILING_WHITESPACE' | 'CR_LF_OR_NUL' | 'CONTROL' | 'BEYOND_ASCII';

/**
 * Judges the field value over `[from, to)` from the left: whitespace that begins it, then each
 * unit, then whitespace that ends it. `undefined` where it is one.
 */
function fieldValue(text: string, from: number, to: number): Refused<FieldValueReason> | undefined {
  if (from < to && isOws(text.charCodeAt(from))) {
    return { reason: 'LEADING_WHITESPACE', index: from };
  }
  let end = from;
  for (let i = from; i < to; i++) {
    const unit = text.charCodeAt(i);
    if (isOws(unit)) {
      continue;
    }
    if (unit < 0x21 || unit > 0x7e) {
      return {
        reason:
          unit === 0x0d || unit === 0x0a || unit === 0
            ? 'CR_LF_OR_NUL'
            : unit < 0x20 || unit === 0x7f
              ? 'CONTROL'
              : 'BEYOND_ASCII',
        index: i,
      };
    }
    end = i + 1;
  }
  return end < to ? { reason: 'TRAILING_WHITESPACE', index: end } : undefined;
}

/** The checked range of a question, `to` the text's end where it is not given. */
function ranged(text: unknown, from: number, to: number | undefined): readonly [string, number] {
  const string = stringOf(text);
  // `null` is no bound, and is refused as a range that is none, so only `undefined` is absent.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const end = to === undefined ? string.length : to;
  checkRange(string, from, end);
  return [string, end];
}

/**
 * Whether `c`, a code point, is RFC 9110 §5.6.2's `tchar`: an ASCII letter or digit, or one of
 * ``! # $ % & ' * + - . ^ _ ` | ~``. It throws nothing: what is not an integer is not one.
 */
export function isTchar(c: number): boolean {
  return Number.isInteger(c) && isTcharUnit(c);
}

/**
 * Whether `c`, a code point, is the whitespace of a field: a space or a tab and nothing else, the
 * characters of RFC 9110 §5.6.3's `OWS`, `RWS` and `BWS`. It throws nothing.
 */
export function isOwsChar(c: number): boolean {
  return c === 0x20 || c === 0x09;
}

/**
 * Whether the text over `[from, to)` is RFC 9110 §5.6.2's `token`: one or more `tchar`. It is not
 * RFC 9651's Token, which must begin with a letter or `*` and may hold `:` and `/`. What is not a
 * string is not one.
 *
 * @throws RangeError if `[from, to)` is not a range of the text
 */
export function isToken(text: string, from = 0, to?: number): boolean {
  if (typeof text !== 'string') {
    return false;
  }
  const [string, end] = ranged(text, from, to);
  return from < end && scanToken(string, from, end) === end;
}

/**
 * Whether the text over `[from, to)` is a field name, RFC 9110 §5.1's `token`. Field names
 * compare without ASCII case, which this does not judge. What is not a string is not one.
 *
 * @throws RangeError if `[from, to)` is not a range of the text
 */
export function isFieldName(text: string, from = 0, to?: number): boolean {
  return isToken(text, from, to);
}

/**
 * Where the run of `tchar` that begins at `from` ends, no later than `to`: `from` where the
 * character there is none, `to` where every one is. An index into the text given, in UTF-16 units.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, to)` is not a range of it
 */
export function tokenEnd(text: string, from = 0, to?: number): number {
  const [string, end] = ranged(text, from, to);
  return scanToken(string, from, end);
}

/**
 * Where the run of `tchar` that ends at `end` begins, no earlier than `from`: `end` where the
 * character before it is none. It reads from `end` to the left.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, end)` is not a range of it
 */
export function tokenStart(text: string, from = 0, end?: number): number {
  const [string, to] = ranged(text, from, end);
  return scanTokenBack(string, from, to);
}

/**
 * Where the run of spaces and tabs that begins at `from` ends, no later than `to`: the step past
 * `OWS`.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, to)` is not a range of it
 */
export function owsEnd(text: string, from = 0, to?: number): number {
  const [string, end] = ranged(text, from, to);
  return scanOws(string, from, end);
}

/**
 * Where the run of spaces and tabs that ends at `end` begins, no earlier than `from`. It reads
 * from `end` to the left.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, end)` is not a range of it
 */
export function owsStart(text: string, from = 0, end?: number): number {
  const [string, to] = ranged(text, from, end);
  return scanOwsBack(string, from, to);
}

/**
 * Where the next element of a list begins, at or after `from`, no later than `to`: RFC 9110
 * §5.6.1's list, read as §5.6.1.2 has a recipient read it,
 * `[ element ] *( OWS "," OWS [ element ] )`. Commas, the whitespace beside them and the empty
 * elements between them are stepped over; `to` where no element is left. `from` is the list's
 * start, or where {@link listElementEnd} said an element ends. Whitespace that begins the list and
 * is followed by no comma is the first element's, for its reader to refuse.
 *
 * It is RFC 9110's list and not RFC 9651's List, for a field whose elements are tokens, parameters
 * and quoted strings, as `Accept`'s are. It splits and does not judge.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, to)` is not a range of it
 */
export function listElementStart(text: string, from = 0, to?: number): number {
  const [string, end] = ranged(text, from, to);
  return elementStart(string, from, end);
}

/**
 * Where the element of a list that begins at `from` ends, no later than `to`: before the
 * whitespace before the first comma outside a quoted string, or `to` where no comma follows. A `"`
 * opens a quoted string wherever it stands outside one, and a comma within it separates nothing; a
 * quoted string is stepped over and not judged, and one never closed runs to `to`.
 *
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, to)` is not a range of it
 */
export function listElementEnd(text: string, from = 0, to?: number): number {
  const [string, end] = ranged(text, from, to);
  return elementEnd(string, from, end);
}

/** {@link listElementStart}, of a range the caller has judged. */
export function elementStart(text: string, from: number, to: number): number {
  let i = from;
  let afterComma = false;
  for (;;) {
    const next = scanOws(text, i, to);
    if (next < to && text.charCodeAt(next) === COMMA) {
      i = next + 1;
      afterComma = true;
    } else {
      // After a comma the whitespace is the rule's; at the list's start it is the element's.
      return afterComma || next === i ? next : i;
    }
  }
}

/** {@link listElementEnd}, of a range the caller has judged. */
export function elementEnd(text: string, from: number, to: number): number {
  let i = from;
  while (i < to) {
    const unit = text.charCodeAt(i);
    if (unit === COMMA) {
      return scanOwsBack(text, from, i);
    }
    if (unit === DQUOTE) {
      const end = quotedStringEnd(text, i, to);
      if (end < 0) {
        return to;
      }
      i = end;
    } else {
      i++;
    }
  }
  return to;
}

/**
 * The value the RFC 9110 §5.6.4 `quoted-string` over `[from, to)` quotes: the characters between
 * its quotes, each `quoted-pair` read as the character after its `\`. `"a\"b"` quotes `a"b`. It is
 * not RFC 9651's String, which admits no tab and escapes only `"` and `\`.
 *
 * @throws FieldSyntaxError if the range is not a quoted string, with the first fault from the left
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, to)` is not a range of it
 */
export function parseQuotedString(text: string, from = 0, to?: number): string {
  const [string, end] = ranged(text, from, to);
  const read = quotedString(string, from, end);
  if (isRefused(read)) {
    throw new FieldSyntaxError(read.reason, read.index);
  }
  return quotedValue(string, from, read);
}

/**
 * What {@link parseQuotedString} answers, or `undefined` where it would refuse the text. It makes
 * no error: a `text` that is not a string is `undefined`.
 *
 * @throws RangeError if `[from, to)` is not a range of the text
 */
export function tryParseQuotedString(text: string, from = 0, to?: number): string | undefined {
  if (typeof text !== 'string') {
    return undefined;
  }
  const [string, end] = ranged(text, from, to);
  const read = quotedString(string, from, end);
  return isRefused(read) ? undefined : quotedValue(string, from, read);
}

/**
 * Whether the text over `[from, to)` is a quoted string, as {@link parseQuotedString} reads one.
 * What is not a string is not one.
 *
 * @throws RangeError if `[from, to)` is not a range of the text
 */
export function isQuotedString(text: string, from = 0, to?: number): boolean {
  if (typeof text !== 'string') {
    return false;
  }
  const [string, end] = ranged(text, from, to);
  return !isRefused(quotedString(string, from, end));
}

/**
 * `value` written as RFC 9110 §5.6.6 writes a parameter's value: as itself where it is a `token`,
 * and otherwise as a quoted string, with a `\` before each `"` and `\` and before nothing else. The
 * empty value is `""`. {@link parseQuotedString} reads a quoted one back to `value`.
 *
 * @throws FieldSyntaxError with `QUOTED_CHARACTER` and its index in `value`, if `value` holds a
 *   character no quoted string can hold, quoted or escaped: a control other than a tab, DEL, or a
 *   character beyond US-ASCII
 * @throws TypeError if `value` is not a string
 */
export function tokenOrQuotedString(value: string): string {
  const string = stringOf(value, 'value');
  for (let i = 0; i < string.length; i++) {
    if (!isQuotedPairChar(string.charCodeAt(i))) {
      throw new FieldSyntaxError('QUOTED_CHARACTER', i);
    }
  }
  return tokenOrQuoted(string);
}

/**
 * The field value over `[from, to)`, as given: RFC 9110 §5.5's `field-value`, visible ASCII
 * characters with spaces and tabs between them and none at either end. It may be empty.
 *
 * @throws FieldSyntaxError if the range is not a field value, with the first fault from the left:
 *   whitespace that begins it, then each character in turn, then whitespace that ends it
 * @throws TypeError if `text` is not a string
 * @throws RangeError if `[from, to)` is not a range of it
 */
export function parseFieldValue(text: string, from = 0, to?: number): string {
  const [string, end] = ranged(text, from, to);
  const refused = fieldValue(string, from, end);
  if (refused !== undefined) {
    throw new FieldSyntaxError(refused.reason, refused.index);
  }
  return sliced(string, from, end);
}

/**
 * What {@link parseFieldValue} answers, or `undefined` where it would refuse the text. It makes
 * no error: a `text` that is not a string is `undefined`.
 *
 * @throws RangeError if `[from, to)` is not a range of the text
 */
export function tryParseFieldValue(text: string, from = 0, to?: number): string | undefined {
  if (typeof text !== 'string') {
    return undefined;
  }
  const [string, end] = ranged(text, from, to);
  return fieldValue(string, from, end) === undefined ? sliced(string, from, end) : undefined;
}

/**
 * Whether the text over `[from, to)` is a field value, as {@link parseFieldValue} reads one. What
 * is not a string is not one.
 *
 * @throws RangeError if `[from, to)` is not a range of the text
 */
export function isFieldValue(text: string, from = 0, to?: number): boolean {
  if (typeof text !== 'string') {
    return false;
  }
  const [string, end] = ranged(text, from, to);
  return fieldValue(string, from, end) === undefined;
}
