import { describe, expect, it } from 'vitest';
import {
  isMediaTypeParserError,
  isValidMediaType,
  MediaTypeConstraintError,
  mediaTypeParser,
  type MediaTypeParserError,
  type MediaTypeParserOptions,
  mediaTypeRefusal,
  MediaTypeSyntaxError,
  parseMediaType,
  tryParseMediaType,
} from '../src/index.js';

/**
 * Every refusal of a read is one of the kinds of `MediaTypeParserError`, each keeping its host
 * superclass, and `isMediaTypeParserError` tells them from every other value. A constraint carries
 * its `bound` where it holds a length, and has none otherwise.
 */

function thrown(read: () => unknown): unknown {
  try {
    read();
  } catch (e) {
    return e;
  }
  throw new Error('nothing was thrown');
}

/** What a caller writes over the union: `instanceof` narrows it to each kind. */
function said(error: MediaTypeParserError): string {
  if (error instanceof MediaTypeSyntaxError) return error.reason;
  return error.bound === undefined
    ? error.constraint
    : `${error.constraint} ${String(error.bound)}`;
}

describe('a syntax refusal', () => {
  it('is a MediaTypeSyntaxError, a SyntaxError, through every entry point', () => {
    const text = 'text/*';
    const error = thrown(() => parseMediaType(text));
    expect(error).toBeInstanceOf(MediaTypeSyntaxError);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(isMediaTypeParserError(error)).toBe(true);
    expect(said(error as MediaTypeParserError)).toBe('MEDIA_RANGE');
    const parser = mediaTypeParser({ maxLength: 16 });
    expect(thrown(() => parser.parse(text))).toBeInstanceOf(MediaTypeSyntaxError);
    expect(tryParseMediaType(text)).toBeUndefined();
    expect(isValidMediaType(text)).toBe(false);
    expect(parser.tryParse(text)).toBeUndefined();
    expect(parser.isValid(text)).toBe(false);
    expect(mediaTypeRefusal(text)).toMatchObject({ reason: 'MEDIA_RANGE', index: 5 });
    expect(parser.refusal(text)).toMatchObject({ reason: 'MEDIA_RANGE', index: 5 });
  });
});

describe('a constraint refusal', () => {
  const CASES: readonly (readonly [MediaTypeParserOptions, string, string, number | undefined])[] =
    [
      [{ minLength: 20 }, 'text/html', 'MIN_LENGTH', 20],
      [{ maxLength: 5 }, 'text/html', 'MAX_LENGTH', 5],
      [{}, `text/html;a=${'b'.repeat(1013)}`, 'MAX_LENGTH', 1024],
      [{ allowParameters: false }, 'text/html;a=b', 'ALLOW_PARAMETERS', undefined],
      [{ types: ['image'] }, 'text/html', 'TYPES', undefined],
      [{ suffixes: ['json'] }, 'text/html', 'SUFFIXES', undefined],
    ];

  it.each(CASES)(
    'by %j is a MediaTypeConstraintError, a RangeError, through every entry point',
    (options, text, constraint, bound) => {
      const expected = bound === undefined ? { constraint } : { constraint, bound };
      const parser = mediaTypeParser(options);
      const error = thrown(() => parser.parse(text));
      expect(error).toBeInstanceOf(MediaTypeConstraintError);
      expect(error).toBeInstanceOf(RangeError);
      expect(isMediaTypeParserError(error)).toBe(true);
      expect(error).toMatchObject(expected);
      expect('bound' in (error as object)).toBe(bound !== undefined);
      expect(parser.refusal(text)).toStrictEqual(expected);
      expect(parser.tryParse(text)).toBeUndefined();
      expect(parser.isValid(text)).toBe(false);
      expect(said(error as MediaTypeParserError)).toBe(
        bound === undefined ? constraint : `${constraint} ${String(bound)}`,
      );
      if (Object.keys(options).length === 0) {
        expect(mediaTypeRefusal(text)).toStrictEqual(expected);
        expect(thrown(() => parseMediaType(text))).toMatchObject(expected);
        expect(tryParseMediaType(text)).toBeUndefined();
        expect(isValidMediaType(text)).toBe(false);
      } else if (bound === undefined) {
        expect(parser.violation(parseMediaType(text))).toBe(constraint);
      }
    },
  );

  it('has no bound where it is made of an option that holds no length', () => {
    expect('bound' in new MediaTypeConstraintError('TYPES')).toBe(false);
    expect(new MediaTypeConstraintError('MAX_LENGTH', 9).bound).toBe(9);
  });
});

describe('isMediaTypeParserError', () => {
  it('is false for every other value, and never throws', () => {
    const others: unknown[] = [
      new Error('x'),
      new RangeError('x'),
      new SyntaxError('x'),
      thrown(() => parseMediaType(42 as unknown as string)),
      thrown(() => mediaTypeParser({ maxLength: 0 })),
      mediaTypeRefusal('text'),
      'MediaTypeSyntaxError',
      0,
      null,
      undefined,
    ];
    for (const other of others) expect(isMediaTypeParserError(other)).toBe(false);
  });
});
