import { readFileSync } from 'node:fs';
import { codePointLength } from '@ltr8/unicode-units';
import { describe, expect, it } from 'vitest';
import {
  isMediaTypeName,
  MEDIA_TYPE_READ_REFUSAL,
  MediaTypeConstraintError,
  mediaTypeFormat,
  type MediaTypeFormat,
  mediaTypeOptionViolations,
  MediaTypeSyntaxError,
  mediaTypeText,
  STANDARD_MEDIA_TYPE_FORMAT,
} from '../src/index.js';
import { refusalOf, violationOf } from './support.js';

/**
 * A text's length is judged before the text is, in code points, by the plain reads at the default
 * and by a parser at the lengths it was made with.
 */

type Reads = MediaTypeFormat;

const PLAIN: Reads = STANDARD_MEDIA_TYPE_FORMAT;

/** A media type whose text is of `length` characters, 6 at the least. */
function ofLength(length: number): string {
  return `a/b;c=${'d'.repeat(length - 6)}`;
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

/**
 * Holds each read to refusing `text` for `constraint`, with the `bound` it was held to, and no
 * media type and no index.
 */
function expectRefused(reads: Reads, text: string, constraint: string, bound: number): void {
  const answered = refusalOf(reads, text);
  expect(answered).toStrictEqual({ constraint, bound });
  expect(reads.tryRead(text)).toBeUndefined();
  expect(reads.isValid(text)).toBe(false);
  const error = thrownBy(() => reads.read(text));
  expect(error).toBeInstanceOf(MediaTypeConstraintError);
  expect(error).toBeInstanceOf(RangeError);
  expect(error).toMatchObject({
    name: 'MediaTypeConstraintError',
    constraint,
    bound,
    count: codePointLength(text),
  });
  // The text's length in code points is handed to a caller's refusal, after the constraint.
  let handed: unknown;
  thrownBy(() =>
    mediaTypeFormat({
      ...reads.options,
      readRefusal: {
        ...MEDIA_TYPE_READ_REFUSAL,
        length: (_t, _f, _e, _format, _c, count) => ((handed = count), new Error('length')),
      },
    }).read(text),
  );
  expect(handed).toBe(codePointLength(text));
  expect(error).not.toHaveProperty('index');
  expect(error).not.toHaveProperty('mediaType');
}

describe('the length of a text', () => {
  it('is at most 1,024 where no other is given', () => {
    for (const reads of [PLAIN, mediaTypeFormat(), mediaTypeFormat({})]) {
      expect(mediaTypeText(reads.read(ofLength(1024)))).toBe(ofLength(1024));
      for (const text of [ofLength(1025), 'x'.repeat(1025), ofLength(1 << 20)]) {
        expectRefused(reads, text, 'MAX_LENGTH', 1024);
      }
      expect(thrownBy(() => reads.read('x'.repeat(1024)))).toBeInstanceOf(MediaTypeSyntaxError);
    }
  });

  it('is raised to 8,192, and no further', () => {
    const parser = mediaTypeFormat({ maxLength: 8192 });
    expect(parser.isValid(ofLength(8192))).toBe(true);
    expectRefused(parser, ofLength(8193), 'MAX_LENGTH', 8192);
  });

  it('is at least the least given, judged first', () => {
    const parser = mediaTypeFormat({ minLength: 4, maxLength: 5 });
    expect(parser.options).toStrictEqual({ minLength: 4, maxLength: 5, refuseParameters: false });
    for (const text of ['', 'a/b', 'x', '*/*']) {
      expectRefused(parser, text, 'MIN_LENGTH', 4);
    }
    expect(parser.isValid('a/bc')).toBe(true);
    expect(parser.isValid('a/bcd')).toBe(true);
    expectRefused(parser, 'a/bcde', 'MAX_LENGTH', 5);
    expect(refusalOf(parser, 'aaaa')).toMatchObject({ reason: 'NO_SLASH' });
  });

  it('is that of the text as it is written, and not of the media type', () => {
    const parser = mediaTypeFormat({ maxLength: 7 });
    expectRefused(parser, 'a/b ;c=d', 'MAX_LENGTH', 7);
    expect(parser.isValid('a/b;c=d')).toBe(true);
  });

  it('is judged before every other option, which a media type alone is judged by', () => {
    const parser = mediaTypeFormat({ maxLength: 8, refuseParameters: true, types: ['text'] });
    expectRefused(parser, 'a/b;c=ddd', 'MAX_LENGTH', 8);
    expect(refusalOf(parser, 'a/b;c=dd')).toMatchObject({ reason: 'PARAMETER', index: 4 });
    expect(refusalOf(parser, 'a/b;')).toMatchObject({ constraint: 'TYPES' });
    expect(violationOf(parser, STANDARD_MEDIA_TYPE_FORMAT.read('text/javascript'))).toBeUndefined();
  });

  it('is stated by the message, with the bound and the count, and nothing of the text', () => {
    expect(thrownBy(() => STANDARD_MEDIA_TYPE_FORMAT.read(ofLength(1025)))).toMatchObject({
      message:
        'media type refused: the text is longer than maxLength, 1024 code points: it is 1025',
      count: 1025,
    });
    expect(thrownBy(() => mediaTypeFormat({ minLength: 5 }).read('a/b'))).toMatchObject({
      message: 'media type refused: the text is shorter than minLength, 5 code points: it is 3',
      count: 3,
    });
    const bare = new MediaTypeConstraintError('MAX_LENGTH');
    expect(bare.message).toBe('media type refused: the text is longer than maxLength');
    expect('bound' in bare).toBe(false);
    expect('count' in bare).toBe(false);
    const bound = new MediaTypeConstraintError('MIN_LENGTH', 4);
    expect(bound.message).toBe(
      'media type refused: the text is shorter than minLength, 4 code points',
    );
    expect('count' in bound).toBe(false);
  });

  it('is of code points, a surrogate pair counting one and a lone surrogate one', () => {
    for (const [text, codePoints] of [
      ['\u007f', 1],
      ['\u0080', 1],
      ['\u07ff', 1],
      ['\u0800', 1],
      ['\uffff', 1],
      ['\u{10000}', 1],
      ['\u{10ffff}', 1],
      ['\ud800', 1],
      ['\udfff', 1],
      ['\udc00\ud800', 2],
      ['\ud800\udc00', 1],
      ['\u{1f600}\u{1f600}', 2],
      // Of the bound itself, below, before its last character.
      ['\u0080a', 2],
      ['a/b', 3],
    ] as const) {
      const said = JSON.stringify(text);
      const at = refusalOf(mediaTypeFormat({ minLength: codePoints, maxLength: codePoints }), text);
      expect(at ?? { reason: 'none' }, said).toHaveProperty('reason');
      if (codePoints > 1) {
        expectRefused(
          mediaTypeFormat({ maxLength: codePoints - 1 }),
          text,
          'MAX_LENGTH',
          codePoints - 1,
        );
      }
      expectRefused(
        mediaTypeFormat({ minLength: codePoints + 1 }),
        text,
        'MIN_LENGTH',
        codePoints + 1,
      );
    }
  });

  it('is not of UTF-8 bytes, nor of UTF-16 units', () => {
    // 1,024 code points, 2,056 UTF-8 bytes and 1,031 UTF-16 units: read, and refused for what it
    // spells rather than for its length.
    const wide = `a/b;c=${'\u{1f600}'.repeat(7)}${'\u00e9'.repeat(1011)}`;
    expect(refusalOf(PLAIN, wide)).toMatchObject({ reason: 'NO_VALUE', index: 6 });
    expectRefused(PLAIN, `${wide}x`, 'MAX_LENGTH', 1024);
    const parser = mediaTypeFormat({ minLength: 5, maxLength: 5 });
    for (const text of ['a/\u{1f600}\u{1f600}\u{1f600}', 'a/\ud800\udc00\udbff\udfff\ud800']) {
      expect(refusalOf(parser, text), JSON.stringify(text)).toMatchObject({
        reason: 'SUBTYPE_CHARACTER',
        index: 2,
      });
    }
    expectRefused(parser, 'a/\u{1f600}\u{1f600}', 'MIN_LENGTH', 5);
    expectRefused(parser, 'a/\u{1f600}\u{1f600}\u{1f600}\u{1f600}', 'MAX_LENGTH', 5);
    expectRefused(parser, 'a/\ud800\ud800', 'MIN_LENGTH', 5);
    expectRefused(parser, 'a/\udc00\ud800\udc00\ud800\udc00\ud800', 'MAX_LENGTH', 5);
  });

  it('is no matter to a name judged alone, or to a name of the options', () => {
    const name = 'x'.repeat(127);
    expect(isMediaTypeName(name)).toBe(true);
    expect(mediaTypeFormat({ maxLength: 3, types: [name] }).options.types).toEqual([name]);
  });
});

describe('a length no parser is made with', () => {
  it('is no integer of its range', () => {
    for (const [option, least] of [
      ['minLength', 0],
      ['maxLength', 1],
    ] as const) {
      const message = `${option} must be an integer of ${String(least)} to 8192`;
      for (const value of [least - 1, 8193, 0.5, NaN, Infinity, -Infinity]) {
        const violations = mediaTypeOptionViolations({ [option]: value });
        expect(violations, String(value)).toEqual([{ rule: 'OUT_OF_RANGE', option, message }]);
        expect(Object.isFrozen(violations[0])).toBe(true);
        const error = thrownBy(() => mediaTypeFormat({ [option]: value }));
        expect(error, String(value)).toEqual(new RangeError(message));
        expect(error, String(value)).not.toBeInstanceOf(MediaTypeConstraintError);
      }
      for (const value of ['5', 5n, null, true, {}]) {
        const wrong = new TypeError(`${option} must be a number`);
        expect(thrownBy(() => mediaTypeFormat({ [option]: value }))).toEqual(wrong);
        expect(thrownBy(() => mediaTypeOptionViolations({ [option]: value }))).toEqual(wrong);
      }
    }
    expect(mediaTypeFormat({ minLength: -0 }).options.minLength).toBe(0);
    expect(mediaTypeFormat({ maxLength: 1 }).options.maxLength).toBe(1);
  });

  it('is a least above the greatest, given or by default', () => {
    for (const [options, greatest] of [
      [{ minLength: 1025 }, 1024],
      [{ minLength: 1025, maxLength: 7 }, 7],
    ] as const) {
      const message = `minLength, 1025, is above maxLength, ${String(greatest)}, and no text is of both`;
      expect(mediaTypeOptionViolations(options)).toEqual([
        { rule: 'CONFLICT', option: 'minLength', other: 'maxLength', message },
      ]);
      expect(thrownBy(() => mediaTypeFormat(options))).toEqual(new RangeError(message));
    }
    expect(mediaTypeFormat({ minLength: 1024 }).isValid(ofLength(1024))).toBe(true);
  });

  it('is told of before a list, and in no conflict where it is out of its range', () => {
    expect(
      mediaTypeOptionViolations({ minLength: 9000, maxLength: 0, types: [] }).map(
        ({ rule, option }) => `${option} ${rule}`,
      ),
    ).toEqual(['minLength OUT_OF_RANGE', 'maxLength OUT_OF_RANGE', 'types EMPTY']);
    expect(
      mediaTypeOptionViolations({ minLength: 9, maxLength: 8, types: [] }).map(({ rule }) => rule),
    ).toEqual(['CONFLICT', 'EMPTY']);
    for (const options of [{ minLength: 8193 }, { minLength: 2, maxLength: 0 }]) {
      expect(mediaTypeOptionViolations(options)).toHaveLength(1);
    }
  });
});

describe('README.md', () => {
  it('states the bounds the library holds', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const row = /^\| A media type +\| ([\d,]+) +\| ([\d,]+) +\| code points/mu.exec(readme);
    expect(row?.slice(1)).toEqual(['1,024', '8,192']);
    expect(mediaTypeFormat().options.maxLength).toBe(1024);
    expect(readme).toContain('is longer than maxLength, 1024 code points');
  });
});
