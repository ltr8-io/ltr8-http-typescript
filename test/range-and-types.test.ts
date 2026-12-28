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

/**
 * Values that are no string, given where a text is: octets in every shape a caller may hold them,
 * arrays, a `String` object and proxies. No read takes octets, so each is no text, and none of it is
 * read: `typeof` alone judges it, which runs no accessor, iterator or trap of the caller's.
 */
function noStrings(): readonly (readonly [string, unknown])[] {
  const offset = new Uint8Array(new ArrayBuffer(8), 2, 3);
  offset.set([0x61, 0x2f, 0x62]);
  // `transfer` and a resizable buffer are ES2024's, past the library's `lib`.
  const detached = new Uint8Array(new ArrayBuffer(3));
  (detached.buffer as unknown as { transfer(): ArrayBuffer }).transfer();
  const Resizable = ArrayBuffer as unknown as new (
    length: number,
    options: { readonly maxByteLength: number },
  ) => ArrayBuffer & { resize(length: number): void };
  const resizable = new Resizable(8, { maxByteLength: 8 });
  const outOfBounds = new Uint8Array(resizable, 4, 4);
  resizable.resize(2);
  class Lying extends Uint8Array {
    static get [Symbol.species](): never {
      throw new Error('the caller’s species was read');
    }
    override subarray(): never {
      throw new Error('the caller’s subarray was called');
    }
    override [Symbol.iterator](): never {
      throw new Error('the caller’s iterator was called');
    }
  }
  class Listed extends Array<number> {}
  const listed = new Listed();
  listed.push(0x61, 0x2f, 0x62);
  const iterated = [0x61, 0x2f, 0x62];
  Object.defineProperty(iterated, Symbol.iterator, {
    value: () => {
      throw new Error('the caller’s iterator was called');
    },
  });
  const { proxy: revoked, revoke } = Proxy.revocable(new Uint8Array([0x61, 0x2f, 0x62]), {});
  revoke();
  const untouchable = new Proxy(new Uint8Array([0x61, 0x2f, 0x62]), {
    get: () => {
      throw new Error('the caller’s proxy was read');
    },
    has: () => {
      throw new Error('the caller’s proxy was asked');
    },
    getPrototypeOf: () => {
      throw new Error('the caller’s prototype was read');
    },
  });
  return [
    ['a Uint8Array', new Uint8Array([0x61, 0x2f, 0x62])],
    ['a view at an offset', offset],
    ['a view of length 0', new Uint8Array(0)],
    ['a view over a detached buffer', detached],
    ['a view out of its buffer’s bounds', outOfBounds],
    ['a subclass whose species, subarray and iterator throw', Lying.from([0x61, 0x2f, 0x62])],
    // eslint-disable-next-line no-sparse-arrays
    ['a sparse Array', [0x61, , 0x62]],
    ['an Array subclass', listed],
    ['an Array with an iterator of its own', iterated],
    ['a String object', new String('a/b')],
    ['a revoked proxy', revoked],
    ['a proxy whose every trap throws', untouchable],
  ];
}

/** The questions that throw for a text that is no string, and those that answer it. */
const THROWING = new Set([
  'media type read',
  'media type readString',
  'media type readValue',
  'Accept read',
  'Accept readMediaRange',
  'Accept readString',
  'tokenEnd',
  'tokenStart',
  'owsEnd',
  'owsStart',
  'listElementStart',
  'listElementEnd',
  'parseQuotedString',
  'parseFieldValue',
  'media type writeString',
  'Accept writeString',
]);

const TEXT_QUESTIONS: readonly (readonly [string, Ranged])[] = [
  ...RANGED,
  ['media type writeString', M.writeString],
  ['media type isWritableString', M.isWritableString],
  ['Accept writeString', A.writeString],
  ['Accept isWritableString', A.isWritableString],
];

describe('a text that is no string, octets among them', () => {
  it.each(TEXT_QUESTIONS)(
    'is a TypeError of %s, or no text, and is never read',
    (name, question) => {
      for (const [what, value] of noStrings()) {
        const text = value as string;
        if (THROWING.has(name)) {
          // The library's own message, and not the host's of a revoked proxy or a trap.
          expect(() => question(text), what).toThrow(TypeError);
          expect(() => question(text), what).toThrow(/must be a string$/);
        } else {
          expect([undefined, false], what).toContain(question(text));
        }
      }
    },
  );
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
