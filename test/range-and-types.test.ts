import { describe, expect, it } from 'vitest';
import {
  acceptFormat,
  isFieldName,
  isFieldValue,
  isQuotedString,
  isToken,
  listElementEnd,
  listElementStart,
  MEDIA_TYPE_READ_REFUSAL,
  MEDIA_TYPE_WRITE_REFUSAL,
  mediaTypeFormat,
  owsEnd,
  owsStart,
  parseFieldValue,
  parseQuotedString,
  STANDARD_ACCEPT_FORMAT,
  STANDARD_MEDIA_TYPE_FORMAT,
  tokenEnd,
  tokenStart,
  tryParseFieldValue,
  tryParseQuotedString,
  type AcceptReadRefusal,
  type MediaTypeLengthConstraint,
  type MediaTypeReadRefusal,
  type MediaTypeWriteRefusal,
} from '../src/index.js';

/**
 * A range bound that is absent is `undefined` alone: `null` is no integer, and is a `RangeError` as
 * any range that is none is, of every read and every check that takes a range. And a refusal is a
 * set of methods, so that a caller's own may take a narrower parameter than the interface names.
 */

type Ranged = (text: string, from?: number, to?: number) => unknown;

const M = STANDARD_MEDIA_TYPE_FORMAT;
const A = STANDARD_ACCEPT_FORMAT;

const RANGED: readonly (readonly [string, Ranged])[] = [
  ['media type read', M.read],
  ['media type tryRead', M.tryRead],
  ['media type readString', M.readString],
  ['media type tryReadString', M.tryReadString],
  ['media type isValid', M.isValid],
  ['media type readValue', (text, from, to) => M.readValue(text, () => 1, from, to)],
  ['media type tryReadValue', (text, from, to) => M.tryReadValue(text, () => 1, from, to)],
  ['Accept read', A.read],
  ['Accept tryRead', A.tryRead],
  ['Accept readMediaRange', A.readMediaRange],
  ['Accept tryReadMediaRange', A.tryReadMediaRange],
  ['Accept readString', A.readString],
  ['Accept tryReadString', A.tryReadString],
  ['Accept isValid', A.isValid],
  ['Accept isValidMediaRange', A.isValidMediaRange],
  ['isToken', isToken],
  ['isFieldName', isFieldName],
  ['tokenEnd', tokenEnd],
  ['tokenStart', tokenStart],
  ['owsEnd', owsEnd],
  ['owsStart', owsStart],
  ['listElementStart', listElementStart],
  ['listElementEnd', listElementEnd],
  ['parseQuotedString', parseQuotedString],
  ['tryParseQuotedString', tryParseQuotedString],
  ['isQuotedString', isQuotedString],
  ['parseFieldValue', parseFieldValue],
  ['tryParseFieldValue', tryParseFieldValue],
  ['isFieldValue', isFieldValue],
];

describe('a range bound of null', () => {
  it.each(RANGED)('is a RangeError of %s, from or to', (_, question) => {
    const none = null as unknown as number;
    expect(() => question('a/b', none)).toThrow(RangeError);
    expect(() => question('a/b', 0, none)).toThrow(RangeError);
    expect(() => question('a/b', none, 3)).toThrow(RangeError);
    // `undefined` is the bound absent: the whole text.
    expect(() => question('a/b', undefined, undefined)).not.toThrow(RangeError);
  });

  it('is a RangeError of a write by parts and its check', () => {
    const none = null as unknown as number;
    expect(() => M.writeParts('a/b', 0, none, 1, 3)).toThrow(RangeError);
    expect(() => M.isWritableParts('a/b', none, 3, 1, 3)).toThrow(RangeError);
  });
});

describe('a refusal of the caller’s own', () => {
  it('may take a narrower parameter than the interface names, being of methods', () => {
    // These compile because the refusals are method signatures, whose parameters are bivariant: a
    // caller who answers one constraint alone may name it.
    const read: MediaTypeReadRefusal = {
      ...MEDIA_TYPE_READ_REFUSAL,
      length(text: string, from: number, to: number, _format, constraint: 'MAX_LENGTH', count) {
        return new RangeError(`${constraint} ${String(count)} of ${String(to - from)} units`);
      },
    };
    const write: MediaTypeWriteRefusal = {
      ...MEDIA_TYPE_WRITE_REFUSAL,
      length(_format, constraint: Extract<MediaTypeLengthConstraint, 'MIN_LENGTH'>, count) {
        return new RangeError(`${constraint} ${String(count)}`);
      },
    };
    const accept: AcceptReadRefusal = {
      syntax: (_t, _f, _e, _format, reason) => new SyntaxError(reason),
      length(_t: string, _f: number, _e: number, _format, constraint: 'MAX_LENGTH', count) {
        return new RangeError(`${constraint} ${String(count)}`);
      },
    };
    expect(() => mediaTypeFormat({ maxLength: 2, readRefusal: read }).read('a/b')).toThrow(
      'MAX_LENGTH 3 of 3 units',
    );
    expect(() => mediaTypeFormat({ minLength: 9, writeRefusal: write }).writeString('a/b')).toThrow(
      'MIN_LENGTH 3',
    );
    expect(() => acceptFormat({ maxLength: 2, readRefusal: accept }).read('a/b')).toThrow(
      'MAX_LENGTH 3',
    );
  });
});
