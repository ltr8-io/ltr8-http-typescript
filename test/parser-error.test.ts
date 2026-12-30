import { describe, expect, it } from 'vitest';
import {
  isMediaTypeParserError,
  MediaTypeConstraintError,
  mediaTypeFormat,
  type MediaTypeFormatOptions,
  type MediaTypeParserError,
  MediaTypeSyntaxError,
  STANDARD_MEDIA_TYPE_FORMAT,
} from '../src/index.js';
import { mediaTypeRefusal, refusalOf, violationOf } from './support.js';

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
    const error = thrown(() => STANDARD_MEDIA_TYPE_FORMAT.read(text));
    expect(error).toBeInstanceOf(MediaTypeSyntaxError);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(isMediaTypeParserError(error)).toBe(true);
    expect(said(error as MediaTypeParserError)).toBe('MEDIA_RANGE');
    const parser = mediaTypeFormat({ maxLength: 16 });
    expect(thrown(() => parser.read(text))).toBeInstanceOf(MediaTypeSyntaxError);
    expect(STANDARD_MEDIA_TYPE_FORMAT.tryRead(text)).toBeUndefined();
    expect(STANDARD_MEDIA_TYPE_FORMAT.isValid(text)).toBe(false);
    expect(parser.tryRead(text)).toBeUndefined();
    expect(parser.isValid(text)).toBe(false);
    // A parameter refused by the format's option is a syntax refusal too, and no constraint.
    const parameter = thrown(() => mediaTypeFormat({ refuseParameters: true }).read('a/b;c=d'));
    expect(parameter).toBeInstanceOf(MediaTypeSyntaxError);
    expect(parameter).toBeInstanceOf(SyntaxError);
    expect(isMediaTypeParserError(parameter)).toBe(true);
    expect(said(parameter as MediaTypeParserError)).toBe('PARAMETER');
    expect(parameter).toMatchObject({ index: 4 });
    expect('constraint' in (parameter as object)).toBe(false);
    expect(mediaTypeRefusal(text)).toMatchObject({ reason: 'MEDIA_RANGE', index: 5 });
    expect(refusalOf(parser, text)).toMatchObject({ reason: 'MEDIA_RANGE', index: 5 });
  });
});

describe('a constraint refusal', () => {
  const CASES: readonly (readonly [MediaTypeFormatOptions, string, string, number | undefined])[] =
    [
      [{ minLength: 20 }, 'text/html', 'MIN_LENGTH', 20],
      [{ maxLength: 5 }, 'text/html', 'MAX_LENGTH', 5],
      [{}, `text/html;a=${'b'.repeat(1013)}`, 'MAX_LENGTH', 1024],
      [{ types: ['image'] }, 'text/html', 'TYPES', undefined],
      [{ suffixes: ['json'] }, 'text/html', 'SUFFIXES', undefined],
    ];

  it.each(CASES)(
    'by %j is a MediaTypeConstraintError, a RangeError, through every entry point',
    (options, text, constraint, bound) => {
      const expected = bound === undefined ? { constraint } : { constraint, bound };
      const parser = mediaTypeFormat(options);
      const error = thrown(() => parser.read(text));
      expect(error).toBeInstanceOf(MediaTypeConstraintError);
      expect(error).toBeInstanceOf(RangeError);
      expect(isMediaTypeParserError(error)).toBe(true);
      expect(error).toMatchObject(expected);
      expect('bound' in (error as object)).toBe(bound !== undefined);
      expect(refusalOf(parser, text)).toStrictEqual(expected);
      expect(parser.tryRead(text)).toBeUndefined();
      expect(parser.isValid(text)).toBe(false);
      expect(said(error as MediaTypeParserError)).toBe(
        bound === undefined ? constraint : `${constraint} ${String(bound)}`,
      );
      if (Object.keys(options).length === 0) {
        expect(mediaTypeRefusal(text)).toStrictEqual(expected);
        expect(thrown(() => STANDARD_MEDIA_TYPE_FORMAT.read(text))).toMatchObject(expected);
        expect(STANDARD_MEDIA_TYPE_FORMAT.tryRead(text)).toBeUndefined();
        expect(STANDARD_MEDIA_TYPE_FORMAT.isValid(text)).toBe(false);
      } else if (bound === undefined) {
        expect(violationOf(parser, STANDARD_MEDIA_TYPE_FORMAT.read(text))).toBe(constraint);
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
      thrown(() => STANDARD_MEDIA_TYPE_FORMAT.read(42 as unknown as string)),
      thrown(() => mediaTypeFormat({ maxLength: 0 })),
      mediaTypeRefusal('text'),
      'MediaTypeSyntaxError',
      0,
      null,
      undefined,
    ];
    for (const other of others) expect(isMediaTypeParserError(other)).toBe(false);
  });
});
