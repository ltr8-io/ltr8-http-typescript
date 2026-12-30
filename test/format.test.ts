import { codePointLength } from '@ltr8/unicode-units';
import { describe, expect, it } from 'vitest';
import {
  MEDIA_TYPE_READ_REFUSAL,
  MEDIA_TYPE_WRITE_REFUSAL,
  MediaTypeConstraintError,
  mediaTypeFormat,
  mediaTypesEqual,
  MediaTypeSyntaxError,
  mediaTypeText,
  STANDARD_MEDIA_TYPE_FORMAT,
  type MediaType,
  type MediaTypeFormat,
  type MediaTypeReadRefusal,
  type MediaTypeValue,
  type MediaTypeWriteRefusal,
} from '../src/index.js';
import { ADMITTED, MEDIA_TYPES, REFUSED, texts } from './corpus.js';
import { refusalOf } from './support.js';

/**
 * A format: its reads of a whole text and of a range, its value function, its writes of a media
 * type, of parts and of a text, the write rule that ties a write to the read, and what a caller's
 * refusal is handed.
 */

const STANDARD = STANDARD_MEDIA_TYPE_FORMAT;

/** What a caller's refusal answers: an error that holds every argument the method was handed. */
class Handed extends Error {
  constructor(readonly args: readonly unknown[]) {
    super('refused');
  }
}

const HANDING_READ: MediaTypeReadRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
  constraint: (...args) => new Handed(['constraint', ...args]),
};

const HANDING_WRITE: MediaTypeWriteRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
  constraint: (...args) => new Handed(['constraint', ...args]),
};

/** A refusal that fails the test where it is called at all. */
const NEVER_READ: MediaTypeReadRefusal = {
  syntax: () => {
    throw new Error('syntax called');
  },
  length: () => {
    throw new Error('length called');
  },
  constraint: () => {
    throw new Error('constraint called');
  },
};

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** A value function that answers what it is handed. */
const PARTS: MediaTypeValue<readonly unknown[]> = (...handed) => handed;

/** Where a read finds the parts of `text`, which is a media type. */
function partsOf(text: string): [number, number] {
  const handed = STANDARD.readValue(text, PARTS);
  return [handed[3] as number, handed[4] as number];
}

describe('the format of no option', () => {
  it('holds the options in force, and is a format made again from them', () => {
    expect(STANDARD.options).toStrictEqual({
      minLength: 0,
      maxLength: 1024,
      refuseParameters: false,
    });
    const again = mediaTypeFormat({ ...STANDARD.options });
    for (const text of texts()) {
      expect(refusalOf(again, text), text).toStrictEqual(refusalOf(STANDARD, text));
    }
  });

  it('is frozen, as its options, its refusals and the values it reads are', () => {
    for (const each of [
      STANDARD,
      STANDARD.options,
      MEDIA_TYPE_READ_REFUSAL,
      MEDIA_TYPE_WRITE_REFUSAL,
      mediaTypeFormat({ types: ['text'] }),
      mediaTypeFormat({ types: ['text'] }).options,
      mediaTypeFormat({ types: ['text'] }).options.types,
    ]) {
      expect(Object.isFrozen(each)).toBe(true);
    }
    const read = STANDARD.read('text/html;b=1;a=2');
    expect(Object.isFrozen(read)).toBe(true);
    expect(Object.isFrozen(read.parameters)).toBe(true);
    expect(read.parameters.every((parameter) => Object.isFrozen(parameter))).toBe(true);
    expect(() => {
      (STANDARD as { read: unknown }).read = undefined;
    }).toThrow(TypeError);
  });

  it('holds no refusal in its options, given or not', () => {
    const format = mediaTypeFormat({ readRefusal: HANDING_READ, writeRefusal: HANDING_WRITE });
    expect(format.options).toStrictEqual(STANDARD.options);
  });

  it('has its functions taken from it and called apart', () => {
    const { read, readString, readValue, isValid, write, writeParts, writeString } = STANDARD;
    expect(mediaTypeText(read('Text/HTML'))).toBe('text/html');
    expect(readString('Text/HTML')).toBe('Text/HTML');
    expect(readValue('Text/HTML', PARTS)).toStrictEqual(['Text/HTML', 0, 9, 4, 9]);
    expect(isValid('texthtml')).toBe(false);
    expect(write(read('Text/HTML'))).toBe('text/html');
    expect(writeParts('Text/HTML', 0, 9, 4, 9)).toBe('Text/HTML');
    expect(writeString('Text/HTML')).toBe('Text/HTML');
  });
});

describe('the reads', () => {
  it('answer the media type, the text as given and the value made, for each text', () => {
    for (const text of texts()) {
      const read = STANDARD.tryRead(text);
      expect(STANDARD.isValid(text), text).toBe(read !== undefined);
      expect(STANDARD.tryReadString(text), text).toBe(read === undefined ? undefined : text);
      const made = STANDARD.tryReadValue(text, PARTS);
      expect(made === undefined, text).toBe(read === undefined);
      if (read === undefined) {
        expect(() => STANDARD.read(text), text).toThrow(Error);
        expect(() => STANDARD.readString(text), text).toThrow(Error);
        expect(() => STANDARD.readValue(text, PARTS), text).toThrow(Error);
        continue;
      }
      expect(STANDARD.readString(text), text).toBe(text);
      // The parts handed read back as the same media type, and are where the grammar finds them.
      const [, from, to, slash, end] = made as [string, number, number, number, number];
      expect([from, to], text).toEqual([0, text.length]);
      expect(slash, text).toBe(text.indexOf('/'));
      expect(mediaTypesEqual(STANDARD.read(text.slice(0, end)), read) || end < to, text).toBe(true);
    }
  });

  it('read a range, each index into the whole text', () => {
    for (const text of texts()) {
      const larger = `\u{1f600}(${text});`;
      const from = 3;
      const to = from + text.length;
      const whole = refusalOf(STANDARD, text);
      const ranged = refusalOf(STANDARD, larger, from, to);
      if (whole === undefined) {
        expect(ranged, text).toBeUndefined();
        expect(mediaTypeText(STANDARD.read(larger, from, to)), text).toBe(
          mediaTypeText(STANDARD.read(text)),
        );
        expect(STANDARD.readString(larger, from, to), text).toBe(text);
        const handed = STANDARD.readValue(larger, PARTS, from, to);
        const own = STANDARD.readValue(text, PARTS);
        expect(handed[0], text).toBe(larger);
        expect(handed.slice(1), text).toEqual(
          own.slice(1).map((index) => (index as number) + from),
        );
      } else if ('reason' in whole && whole.index !== undefined) {
        expect(ranged, text).toMatchObject({ reason: whole.reason, index: whole.index + from });
      } else {
        expect(ranged, text).toMatchObject(
          'reason' in whole ? { reason: whole.reason } : { constraint: whole.constraint },
        );
      }
    }
  });

  it('hold a range to its own length', () => {
    const format = mediaTypeFormat({ minLength: 4, maxLength: 6 });
    const text = `${'x'.repeat(100)}a/bc${'y'.repeat(2000)}`;
    expect(format.isValid(text, 100, 104)).toBe(true);
    expect(format.isValid(text, 100, 103)).toBe(false);
    expect(refusalOf(format, text, 100, 103)).toStrictEqual({ constraint: 'MIN_LENGTH', bound: 4 });
    expect(refusalOf(format, text)).toStrictEqual({ constraint: 'MAX_LENGTH', bound: 6 });
  });

  it('throw RangeError for a range that is not one of the text, quiet or not', () => {
    const bad: readonly (readonly [number, number | undefined])[] = [
      [-1, 3],
      [2, 1],
      [0, 10],
      [10, undefined],
      [0.5, 3],
      [0, Number.NaN],
      [0, Infinity],
    ];
    for (const [from, to] of bad) {
      const reads: readonly (() => unknown)[] = [
        () => STANDARD.read('a/b', from, to),
        () => STANDARD.tryRead('a/b', from, to),
        () => STANDARD.readString('a/b', from, to),
        () => STANDARD.tryReadString('a/b', from, to),
        () => STANDARD.readValue('a/b', PARTS, from, to),
        () => STANDARD.tryReadValue('a/b', PARTS, from, to),
        () => STANDARD.isValid('a/b', from, to),
      ];
      for (const read of reads) {
        expect(read, `${String(from)} ${String(to)}`).toThrow(RangeError);
      }
    }
  });

  it('answer what a quiet read of a value that is no text answers: nothing', () => {
    for (const value of [undefined, null, 42, {}, ['a/b'], new String('a/b')]) {
      const text = value as string;
      expect(STANDARD.tryRead(text)).toBeUndefined();
      expect(STANDARD.tryReadString(text)).toBeUndefined();
      expect(STANDARD.tryReadValue(text, PARTS)).toBeUndefined();
      expect(STANDARD.isValid(text)).toBe(false);
      expect(STANDARD.isWritableString(text)).toBe(false);
      for (const read of [STANDARD.read, STANDARD.readString, STANDARD.writeString]) {
        expect(() => read(text)).toThrow(new TypeError('text must be a string'));
      }
      expect(() => STANDARD.readValue(text, PARTS)).toThrow(TypeError);
      expect(() => STANDARD.writeParts(text, 0, 3, 1, 3)).toThrow(TypeError);
    }
  });
});

describe('the value function', () => {
  it('is called once, after the text and the options are judged, and never of a refusal', () => {
    const calls: unknown[][] = [];
    const value: MediaTypeValue<string> = (...handed) => {
      calls.push(handed);
      return 'made';
    };
    const format = mediaTypeFormat({ types: ['text'] });
    expect(format.readValue('text/html;a=b', value)).toBe('made');
    expect(calls).toStrictEqual([['text/html;a=b', 0, 13, 4, 9]]);
    expect(format.tryReadValue('image/png', value)).toBeUndefined();
    expect(format.tryReadValue('texthtml', value)).toBeUndefined();
    expect(() => format.readValue('image/png', value)).toThrow(MediaTypeConstraintError);
    expect(calls).toHaveLength(1);
  });

  it('answering no value is the caller fault, raised as TypeError, and never a refusal', () => {
    for (const none of [null, undefined]) {
      const value = (() => none) as unknown as MediaTypeValue<string>;
      expect(() => STANDARD.readValue('a/b', value)).toThrow(TypeError);
      expect(() => STANDARD.tryReadValue('a/b', value)).toThrow(TypeError);
    }
    expect(() => STANDARD.readValue('a/b', 'no' as never)).toThrow(
      new TypeError('value must be a function'),
    );
    expect(() => STANDARD.tryReadValue('texthtml', 1 as never)).toThrow(TypeError);
    // What the function throws is thrown as it is.
    const own = new Error('own');
    expect(() =>
      STANDARD.readValue('a/b', () => {
        throw own;
      }),
    ).toThrow(own);
  });
});

describe('the writes', () => {
  it('write a media type as its canonical text', () => {
    for (const text of MEDIA_TYPES) {
      const read = STANDARD.read(text);
      expect(STANDARD.write(read), text).toBe(mediaTypeText(read));
      expect(STANDARD.isWritable(read), text).toBe(true);
    }
  });

  it('write a text as given, where it is read, and by its parts', () => {
    for (const text of [...MEDIA_TYPES, ...ADMITTED]) {
      expect(STANDARD.writeString(text), text).toBe(text);
      expect(STANDARD.isWritableString(text), text).toBe(true);
      const [slash, end] = partsOf(text);
      expect(STANDARD.writeParts(text, 0, text.length, slash, end), text).toBe(text);
      expect(STANDARD.isWritableParts(text, 0, text.length, slash, end), text).toBe(true);
      const larger = `[${text}]`;
      expect(STANDARD.writeParts(larger, 1, text.length + 1, slash + 1, end + 1), text).toBe(text);
    }
  });

  it('refuse parts that are not where a read finds them with RangeError', () => {
    const text = 'text/html;a=b';
    for (const [slash, end] of [
      [3, 9],
      [4, 8],
      [4, 13],
      [13, 13],
    ] as const) {
      expect(() => STANDARD.writeParts(text, 0, text.length, slash, end)).toThrow(RangeError);
      expect(STANDARD.isWritableParts(text, 0, text.length, slash, end)).toBe(false);
    }
    expect(() => STANDARD.writeParts(text, 0, 99, 4, 9)).toThrow(RangeError);
    expect(() => STANDARD.isWritableParts(text, 2, 1, 4, 9)).toThrow(RangeError);
    // A range with no slash has its parts at its end, and is refused as a read refuses it.
    expect(() => STANDARD.writeParts('texthtml', 0, 8, 8, 8)).toThrow(MediaTypeSyntaxError);
  });

  it('are held to the bounds, judged before anything else', () => {
    const format = mediaTypeFormat({ minLength: 10, maxLength: 12 });
    expect(thrown(() => format.writeString('a/b'))).toStrictEqual(
      new MediaTypeConstraintError('MIN_LENGTH', 10, 3),
    );
    expect(thrown(() => format.writeString('ab'))).toMatchObject({ constraint: 'MIN_LENGTH' });
    expect(thrown(() => format.write(STANDARD.read('a/b;c=d')))).toMatchObject({
      constraint: 'MIN_LENGTH',
    });
    expect(thrown(() => format.write(STANDARD.read('text/html;a=bc')))).toMatchObject({
      constraint: 'MAX_LENGTH',
      bound: 12,
    });
    // Of a write, the count is of the canonical text it would have written, in code points.
    expect(thrown(() => format.write(STANDARD.read('A/B ; c=d')))).toMatchObject({ count: 7 });
    // Of a text, in code points: ten characters beyond the BMP are 16 code points, 26 UTF-16 units,
    // of a read, a ranged read and a write of the text.
    const astral = `a/b;x=${'\u{1f600}'.repeat(10)}`;
    const shorter = mediaTypeFormat({ maxLength: 12 });
    for (const run of [
      () => shorter.read(astral),
      () => shorter.read(`\u{1f600}(${astral})`, 3, 3 + astral.length),
      () => shorter.writeString(astral),
      () => shorter.writeParts(`\u{1f600}(${astral})`, 3, 3 + astral.length, 4, 6),
    ]) {
      expect(thrown(run)).toStrictEqual(new MediaTypeConstraintError('MAX_LENGTH', 12, 16));
    }
    // The count, of the canonical text, is the caller's refusal's: (format, constraint, count, bound).
    const handing = mediaTypeFormat({ minLength: 10, maxLength: 12, writeRefusal: HANDING_WRITE });
    expect((thrown(() => handing.write(STANDARD.read('A/B ; c=d'))) as Handed).args).toStrictEqual([
      'length',
      handing,
      'MIN_LENGTH',
      7,
      10,
    ]);
    expect((thrown(() => handing.writeString('text/html;a=bc')) as Handed).args).toStrictEqual([
      'length',
      handing,
      'MAX_LENGTH',
      14,
      12,
    ]);
    // The length of a write by parts is the range's, judged before the parts.
    expect(thrown(() => format.writeParts('a/b', 0, 3, 0, 0))).toMatchObject({
      constraint: 'MIN_LENGTH',
    });
    expect(format.isWritable(STANDARD.read('text/plain'))).toBe(true);
    expect(format.isWritable(STANDARD.read('a/b'))).toBe(false);
  });

  it('refuse by the options what the read refuses', () => {
    const format = mediaTypeFormat({ refuseParameters: true, types: ['text'], suffixes: ['xml'] });
    for (const [text, constraint] of [
      ['image/png', 'TYPES'],
      ['text/html', 'SUFFIXES'],
    ] as const) {
      expect(
        thrown(() => format.write(STANDARD.read(text))),
        text,
      ).toMatchObject({ constraint });
      expect(
        thrown(() => format.writeString(text)),
        text,
      ).toMatchObject({ constraint });
      expect(
        thrown(() => format.writeParts(text, 0, text.length, ...partsOf(text))),
        text,
      ).toMatchObject({
        constraint,
      });
      expect(format.isWritable(STANDARD.read(text)), text).toBe(false);
    }
    expect(format.write(STANDARD.read('Text/XML;'))).toBe('text/xml');
  });

  it('refuse a parameter under refuseParameters as its syntax, a write of a value as its text', () => {
    const format = mediaTypeFormat({ refuseParameters: true, types: ['text'], suffixes: ['xml'] });
    const text = 'image/png ; a=b';
    const value = thrown(() => format.write(STANDARD.read(text)));
    expect(value).toBeInstanceOf(MediaTypeSyntaxError);
    // The canonical text is `image/png;a=b`, whose parameter begins at 10.
    expect({ ...(value as object) }).toStrictEqual({
      name: 'MediaTypeSyntaxError',
      reason: 'PARAMETER',
      index: 10,
      detail: 'has a parameter at index 10, and the format refuses parameters',
    });
    expect((value as Error).message).toBe(
      'media type refused: the media type has a parameter at index 10, and the format refuses parameters',
    );
    const read = thrown(() => format.read('image/png;a=b'));
    expect({ ...(value as object) }).toStrictEqual({ ...(read as object) });
    expect((value as Error).message).toBe((read as Error).message);
    for (const written of [
      thrown(() => format.writeString(text)),
      thrown(() => format.writeParts(text, 0, text.length, ...partsOf(text))),
    ]) {
      expect(written).toBeInstanceOf(MediaTypeSyntaxError);
      expect(written).toMatchObject({ reason: 'PARAMETER', index: 12 });
    }
    expect(format.isWritable(STANDARD.read(text))).toBe(false);
    expect(format.isWritableString(text)).toBe(false);
    expect(format.isWritableParts(text, 0, text.length, ...partsOf(text))).toBe(false);
    expect(format.write(STANDARD.read('text/xml ; ;'))).toBe('text/xml');
  });

  it('judge a write by its length, then a parameter, then the type, then the suffix', () => {
    const value = STANDARD.read('image/png;a=b');
    const judged = (options: Parameters<typeof mediaTypeFormat>[0]) => {
      const error = thrown(() => mediaTypeFormat(options).write(value));
      return error instanceof MediaTypeSyntaxError
        ? error.reason
        : error instanceof MediaTypeConstraintError
          ? error.constraint
          : error;
    };
    const every = { refuseParameters: true, types: ['text'], suffixes: ['xml'] };
    expect(judged({ ...every, maxLength: 12 })).toBe('MAX_LENGTH');
    expect(judged({ ...every, minLength: 14 })).toBe('MIN_LENGTH');
    expect(judged(every)).toBe('PARAMETER');
    expect(judged({ ...every, refuseParameters: false })).toBe('TYPES');
    expect(judged({ ...every, refuseParameters: false, types: ['image'] })).toBe('SUFFIXES');
    expect(judged({ refuseParameters: false })).toBeUndefined();
    expect(judged({})).toBeUndefined();
    // A media type with no parameter is not refused for one.
    const bare = STANDARD.read('image/png');
    expect(mediaTypeFormat({ ...every, types: ['image'] }).isWritable(bare)).toBe(false);
    expect(mediaTypeFormat({ refuseParameters: true }).write(bare)).toBe('image/png');
  });

  it('refuse what is no value of their type with TypeError, which each check answers false', () => {
    for (const value of [
      undefined,
      null,
      'text/html',
      42,
      {},
      [],
      ['text', 'html', []],
      { type: 'text', subtype: 'html' },
      { type: 'text', subtype: 1, parameters: [] },
      // Of a media type's shape, but of no media type's grammar (value-check.test.ts has more).
      Object.freeze({ type: 'Text html', subtype: 'x', parameters: Object.freeze([]) }),
      { type: 'text', subtype: 'html', parameters: [{ name: 'a', value: '\u00e9' }] },
    ]) {
      expect(() => STANDARD.write(value as unknown as MediaType)).toThrow(TypeError);
      expect(STANDARD.isWritable(value as unknown as MediaType)).toBe(false);
    }
    // No text, and parts no read finds, are a TypeError of a write and false of its check; a range
    // that is none is a RangeError of both.
    for (const value of [undefined, null, 42, {}, [], new String('a/b')]) {
      const text = value as string;
      expect(() => STANDARD.writeString(text)).toThrow(TypeError);
      expect(STANDARD.isWritableString(text)).toBe(false);
      expect(() => STANDARD.writeParts(text, 0, 3, 1, 3)).toThrow(TypeError);
      expect(STANDARD.isWritableParts(text, 0, 3, 1, 3)).toBe(false);
    }
    for (const [slash, end] of [
      [undefined, 3],
      [1, null],
      ['1', 3],
      [1.5, 3],
      [{}, []],
    ]) {
      const parts = [slash, end] as unknown as [number, number];
      expect(STANDARD.isWritableParts('a/b', 0, 3, ...parts)).toBe(false);
      expect(() => STANDARD.writeParts('a/b', 0, 3, ...parts)).toThrow(RangeError);
    }
    expect(() => STANDARD.isWritableParts('a/b', 0, 4, 1, 3)).toThrow(RangeError);
    // Every read makes one a write takes, and so is a copy of one, as another build or realm makes.
    for (const made of [
      STANDARD.read('a/b'),
      { ...STANDARD.read('a/b') },
      JSON.parse(JSON.stringify(STANDARD.read('a/b'))) as MediaType,
      structuredClone(STANDARD.read('a/b')),
      STANDARD.tryRead('(a/b)', 1, 4),
      STANDARD.readValue('a/b', (text, from, to) => STANDARD.read(text, from, to)),
    ]) {
      expect(STANDARD.write(made ?? STANDARD.read(''))).toBe('a/b');
    }
  });
});

describe('the write rule', () => {
  const FORMATS: readonly MediaTypeFormat[] = [
    STANDARD,
    mediaTypeFormat({ refuseParameters: true }),
    mediaTypeFormat({ types: ['text', 'image'] }),
    mediaTypeFormat({ suffixes: ['json', 'xml'] }),
    mediaTypeFormat({ minLength: 8, maxLength: 16 }),
  ];

  it('reads back what a format writes, as the same media type', () => {
    for (const format of FORMATS) {
      for (const text of texts()) {
        const read = format.tryRead(text);
        if (read === undefined) continue;
        if (!format.isWritable(read)) continue;
        const written = format.write(read);
        expect(mediaTypesEqual(format.read(written), read), text).toBe(true);
        expect(format.write(format.read(written)), text).toBe(written);
      }
    }
  });

  it('writes, of a media type read, all but where a bound on the length judged another spelling', () => {
    for (const format of FORMATS) {
      for (const text of texts()) {
        const read = format.tryRead(text);
        if (read === undefined) continue;
        if (format.isWritable(read)) continue;
        const count = codePointLength(mediaTypeText(read));
        const { minLength, maxLength } = format.options;
        expect(count < minLength || count > maxLength, text).toBe(true);
        expect(
          thrown(() => format.write(read)),
          text,
        ).toBeInstanceOf(MediaTypeConstraintError);
      }
    }
  });

  it('refuses a value as the read of its canonical text, with the same reason and index', () => {
    let parameters = 0;
    for (const options of [
      { refuseParameters: true },
      { refuseParameters: true, types: ['text', 'image'], suffixes: ['xml'] },
      { types: ['application'] },
      { suffixes: ['json'] },
    ]) {
      const format = mediaTypeFormat(options);
      const writing = mediaTypeFormat({ ...options, writeRefusal: HANDING_WRITE });
      const reading = mediaTypeFormat({ ...options, readRefusal: HANDING_READ });
      for (const given of texts()) {
        const value = STANDARD.tryRead(given);
        if (value === undefined) continue;
        const text = mediaTypeText(value);
        const read = thrown(() => format.read(text));
        const wrote = thrown(() => format.write(value));
        const named = `${JSON.stringify(options)} ${given}`;
        if (read === undefined) {
          expect(wrote, named).toBeUndefined();
          continue;
        }
        if ((read as MediaTypeSyntaxError).reason === 'PARAMETER') parameters++;
        expect(wrote, named).toBeInstanceOf((read as Error).constructor);
        expect({ ...(wrote as object) }, named).toStrictEqual({ ...(read as object) });
        expect((wrote as Error).message, named).toBe((read as Error).message);
        // A caller's refusal is handed that text and what a read's is handed of it, no range.
        const handed = (thrown(() => writing.write(value)) as Handed).args;
        const [method, readText, from, to, by, ...why] = (
          thrown(() => reading.read(text)) as Handed
        ).args;
        expect([readText, from, to, by], named).toStrictEqual([text, 0, text.length, reading]);
        expect(handed, named).toStrictEqual([method, text, writing, ...why]);
      }
    }
    expect(parameters).toBeGreaterThan(20);
  });

  it('refuses a text as the read refuses it, with the same reason, index and figures', () => {
    for (const format of FORMATS) {
      for (const text of texts()) {
        const read = thrown(() => format.read(text));
        const written = thrown(() => format.writeString(text));
        expect(format.isWritableString(text), text).toBe(read === undefined);
        if (read === undefined) {
          expect(written, text).toBeUndefined();
          continue;
        }
        expect(written, text).toBeInstanceOf((read as Error).constructor);
        expect({ ...(written as object) }, text).toStrictEqual({ ...(read as object) });
        expect((written as Error).message, text).toBe((read as Error).message);
      }
    }
  });
});

describe('a refusal of the caller', () => {
  it('of a read is handed the very text, its range, the format and why', () => {
    const format = mediaTypeFormat({ maxLength: 12, types: ['text'], readRefusal: HANDING_READ });
    const text = '\u{1f600}(texthtml)';
    const syntax = thrown(() => format.read(text, 3, 11)) as Handed;
    expect(syntax.args).toStrictEqual(['syntax', text, 3, 11, format, 'NO_SLASH', undefined]);
    expect(syntax.args[1]).toBe(text);
    const star = thrown(() => format.readString('[text/*]', 1, 7)) as Handed;
    expect(star.args).toStrictEqual(['syntax', '[text/*]', 1, 7, format, 'MEDIA_RANGE', 6]);
    const long = `[${'a/'.padEnd(13, 'b')}]`;
    expect((thrown(() => format.readValue(long, PARTS, 1, 14)) as Handed).args).toStrictEqual([
      'length',
      long,
      1,
      14,
      format,
      'MAX_LENGTH',
      13,
      12,
    ]);
    const wide = `a/${'\u{1f600}'.repeat(11)}`;
    expect((thrown(() => format.read(wide)) as Handed).args).toStrictEqual([
      'length',
      wide,
      0,
      24,
      format,
      'MAX_LENGTH',
      13,
      12,
    ]);
    const typed = '(image/pn;a=b)';
    expect((thrown(() => format.read(typed, 1, 13)) as Handed).args).toStrictEqual([
      'constraint',
      typed,
      1,
      13,
      format,
      'TYPES',
      6,
      9,
    ]);
    const least = mediaTypeFormat({ minLength: 4, readRefusal: HANDING_READ });
    expect((thrown(() => least.read('a/b')) as Handed).args).toStrictEqual([
      'length',
      'a/b',
      0,
      3,
      least,
      'MIN_LENGTH',
      3,
      4,
    ]);
  });

  it('of a read is never called by a quiet read or a check', () => {
    const format = mediaTypeFormat({ maxLength: 8, types: ['text'], readRefusal: NEVER_READ });
    for (const text of ['texthtml', 'image/png', 'text/html;a=b', 'text/*']) {
      expect(format.tryRead(text)).toBeUndefined();
      expect(format.tryReadString(text)).toBeUndefined();
      expect(format.tryReadValue(text, PARTS)).toBeUndefined();
      expect(format.isValid(text)).toBe(false);
      expect(format.isWritableString(text)).toBe(false);
    }
  });

  it('of a write is handed the caller text, or no text of a length, or the canonical text', () => {
    const format = mediaTypeFormat({ maxLength: 12, types: ['text'], writeRefusal: HANDING_WRITE });
    const text = 'Text/HTML;a=';
    const syntax = thrown(() => format.writeString(text)) as Handed;
    expect(syntax.args).toStrictEqual(['syntax', text, format, 'NO_VALUE', 12]);
    expect(syntax.args[1]).toBe(text);
    // Of a range, the range's text, each index from its start.
    const larger = `((${text}))`;
    expect((thrown(() => format.writeParts(larger, 2, 14, 6, 11)) as Handed).args).toStrictEqual([
      'syntax',
      text,
      format,
      'NO_VALUE',
      12,
    ]);
    // Of a media type, its canonical text, at the index a read of that text gives.
    const refusing = mediaTypeFormat({ refuseParameters: true, writeRefusal: HANDING_WRITE });
    expect(
      (thrown(() => refusing.write(STANDARD.read('Text/HTML ; B=c'))) as Handed).args,
    ).toStrictEqual(['syntax', 'text/html;b=c', refusing, 'PARAMETER', 10]);
    const typed = 'Image/PNG;a=b';
    expect((thrown(() => format.writeString(typed)) as Handed).args).toStrictEqual([
      'length',
      format,
      'MAX_LENGTH',
      13,
      12,
    ]);
    const image = 'Image/PNG';
    const whole = thrown(() => format.writeParts(image, 0, 9, 5, 9)) as Handed;
    expect(whole.args).toStrictEqual(['constraint', image, format, 'TYPES', 5, 9]);
    expect(whole.args[1]).toBe(image);
    expect(
      (thrown(() => format.writeParts(`*${image}*`, 1, 10, 6, 10)) as Handed).args,
    ).toStrictEqual(['constraint', image, format, 'TYPES', 5, 9]);
    // A write of a media type is handed its canonical text, spelt only for the refusal.
    expect(
      (thrown(() => format.write(STANDARD.read('Image/PN; A=b'))) as Handed).args,
    ).toStrictEqual(['constraint', 'image/pn;a=b', format, 'TYPES', 5, 8]);
    expect(
      (thrown(() => format.write(STANDARD.read(`text/${'x'.repeat(20)}`))) as Handed).args,
    ).toStrictEqual(['length', format, 'MAX_LENGTH', 25, 12]);
  });

  it('of a write by parts of a range is handed a text and an index into it that are a pair', () => {
    // The range's text, and the index from its start: the character there is the one refused, or
    // the text's end where the reason names the place after it, as a write of that text alone
    // would be handed.
    const plain = mediaTypeFormat({ writeRefusal: HANDING_WRITE });
    const refusing = mediaTypeFormat({ refuseParameters: true, writeRefusal: HANDING_WRITE });
    for (const [format, text, refused] of [
      [plain, 'Text/HTML;a=', ''],
      [plain, 'text/html ;a=b ', ' '],
      [plain, 'text/h(ml', '('],
      [plain, '*/html', '*'],
      [refusing, 'a/b ; c=d', 'c'],
      [refusing, 'Text/HTML;a=', 'a'],
    ] as const) {
      const larger = `\u{1f600}(${text})`;
      const from = 3;
      const to = from + text.length;
      const slash = from + text.indexOf('/');
      const end = from + text.search(/[ \t;]|$/u);
      const args = (thrown(() => format.writeParts(larger, from, to, slash, end)) as Handed).args;
      const [, handed, , , index] = args as [string, string, unknown, unknown, number];
      expect(handed, text).toBe(text);
      expect(handed.charAt(index), text).toBe(refused);
      expect(args, text).toStrictEqual((thrown(() => format.writeString(text)) as Handed).args);
    }
  });

  it('of a write by parts of a range is, of the library, the error of a read of the range', () => {
    // A character beyond U+FFFF and a bracket before the range, so that an index from the range's
    // start, or counted in code points, differs from the larger text's UTF-16 units.
    for (const [text, reason, index] of [
      ['Text/HTML;a=', 'NO_VALUE', 12],
      ['text/html ;a=b ', 'TRAILING_WHITESPACE', 14],
      ['text/h(ml', 'SUBTYPE_CHARACTER', 6],
      ['*/html', 'MEDIA_RANGE', 0],
      // The error's words count the range's type, and name its first character as the first.
      [`${'a'.repeat(128)}/html`, 'TYPE_LENGTH', 0],
      ['(ext/html', 'TYPE_CHARACTER', 0],
      ['texthtml', 'NO_SLASH', undefined],
    ] as const) {
      const larger = `\u{1f600}(${text})`;
      const from = 3;
      const to = from + text.length;
      const slash = text.includes('/') ? from + text.indexOf('/') : to;
      const end = text.includes('/') ? from + text.search(/[ \t;]|$/u) : to;
      const read = thrown(() => STANDARD.read(larger, from, to)) as MediaTypeSyntaxError;
      const wrote = thrown(() => STANDARD.writeParts(larger, from, to, slash, end));
      expect(wrote, text).toBeInstanceOf(MediaTypeSyntaxError);
      const library = wrote as MediaTypeSyntaxError;
      expect([library.reason, library.index], text).toStrictEqual([
        reason,
        index === undefined ? undefined : from + index,
      ]);
      expect((wrote as MediaTypeSyntaxError).message, text).toBe(read.message);
      expect((wrote as MediaTypeSyntaxError).detail, text).toBe(read.detail);
      // A caller's refusal that spreads the library's is handed the range's text, and its error
      // counts from the range's start.
      const spread = mediaTypeFormat({ writeRefusal: { ...MEDIA_TYPE_WRITE_REFUSAL } });
      const spreadError = thrown(() =>
        spread.writeParts(larger, from, to, slash, end),
      ) as MediaTypeSyntaxError;
      expect([spreadError.reason, spreadError.index], text).toStrictEqual([reason, index]);
      // Of the whole text, both count from its start.
      const whole = thrown(() =>
        STANDARD.writeParts(text, 0, text.length, slash - from, end - from),
      ) as MediaTypeSyntaxError;
      expect([whole.reason, whole.index], text).toStrictEqual([reason, index]);
    }
  });

  it('given the library’s own refusals by name, is the format given none', () => {
    const named = [
      mediaTypeFormat({ writeRefusal: MEDIA_TYPE_WRITE_REFUSAL }),
      mediaTypeFormat({ readRefusal: MEDIA_TYPE_READ_REFUSAL }),
      mediaTypeFormat({
        readRefusal: MEDIA_TYPE_READ_REFUSAL,
        writeRefusal: MEDIA_TYPE_WRITE_REFUSAL,
      }),
    ];
    for (const [text, , index] of [
      ['text/h(ml', 'SUBTYPE_CHARACTER', 6],
      ['Text/HTML;a=', 'NO_VALUE', 12],
      ['texthtml', 'NO_SLASH', undefined],
    ] as const) {
      const larger = `\u{1f600}(${text})`;
      const from = 3;
      const to = from + text.length;
      const slash = text.includes('/') ? from + text.indexOf('/') : to;
      const end = text.includes('/') ? from + text.search(/[ \t;]|$/u) : to;
      const standard = thrown(() => STANDARD.writeParts(larger, from, to, slash, end));
      const read = thrown(() => STANDARD.read(larger, from, to));
      expect((standard as MediaTypeSyntaxError).index, text).toBe(
        index === undefined ? undefined : from + index,
      );
      for (const format of named) {
        expect(
          thrown(() => format.writeParts(larger, from, to, slash, end)),
          text,
        ).toStrictEqual(standard);
        expect(
          thrown(() => format.read(larger, from, to)),
          text,
        ).toStrictEqual(read);
      }
    }
  });

  it('given a read refusal of the caller and no write refusal, refuses a write by parts as the library', () => {
    const called: string[] = [];
    const mine: MediaTypeReadRefusal = {
      syntax: (...args) => {
        called.push('syntax');
        return MEDIA_TYPE_READ_REFUSAL.syntax(...args);
      },
      length: (...args) => {
        called.push('length');
        return MEDIA_TYPE_READ_REFUSAL.length(...args);
      },
      constraint: (...args) => {
        called.push('constraint');
        return MEDIA_TYPE_READ_REFUSAL.constraint(...args);
      },
    };
    const format = mediaTypeFormat({ readRefusal: mine });
    const larger = '\u{1f600}(text/h(ml)';
    const wrote = thrown(() => format.writeParts(larger, 3, 12, 7, 12));
    expect(wrote).toBeInstanceOf(MediaTypeSyntaxError);
    expect(wrote).toStrictEqual(thrown(() => STANDARD.writeParts(larger, 3, 12, 7, 12)));
    expect(called).toStrictEqual([]);
    // The read, and the read alone, is refused through it.
    thrown(() => format.read(larger, 3, 12));
    expect(called).toStrictEqual(['syntax']);
  });

  it('answers the error thrown, which the format throws as it is', () => {
    const own = new TypeError('own');
    const format = mediaTypeFormat({
      readRefusal: { ...MEDIA_TYPE_READ_REFUSAL, syntax: () => own },
      writeRefusal: { ...MEDIA_TYPE_WRITE_REFUSAL, syntax: () => own },
    });
    expect(thrown(() => format.read('texthtml'))).toBe(own);
    expect(thrown(() => format.writeString('texthtml'))).toBe(own);
    expect(thrown(() => format.read('x'.repeat(1025)))).toBeInstanceOf(MediaTypeConstraintError);
  });

  it('of the library is frozen, and answers its errors of what it is handed alone', () => {
    expect(Object.isFrozen(MEDIA_TYPE_READ_REFUSAL)).toBe(true);
    expect(Object.isFrozen(MEDIA_TYPE_WRITE_REFUSAL)).toBe(true);
    const error = MEDIA_TYPE_READ_REFUSAL.syntax('(a/*)', 1, 4, STANDARD, 'MEDIA_RANGE', 3);
    expect(error).toBeInstanceOf(MediaTypeSyntaxError);
    expect(error).toMatchObject({ reason: 'MEDIA_RANGE', index: 3 });
    expect(MEDIA_TYPE_WRITE_REFUSAL.length(STANDARD, 'MAX_LENGTH', 9, 8)).toStrictEqual(
      new MediaTypeConstraintError('MAX_LENGTH', 8, 9),
    );
    for (const [text] of REFUSED) {
      expect(refusalOf(STANDARD, text), text).toBeDefined();
    }
  });
});
