import { describe, expect, it } from 'vitest';
import {
  ACCEPT_READ_REFUSAL,
  ACCEPT_WRITE_REFUSAL,
  AcceptConstraintError,
  acceptFormat,
  acceptsEqual,
  AcceptSyntaxError,
  acceptText,
  acceptWeight,
  isAcceptParserError,
  isMediaTypeParserError,
  mediaRangeMatches,
  mediaRangesEqual,
  mediaRangeText,
  STANDARD_ACCEPT_FORMAT,
  STANDARD_MEDIA_TYPE_FORMAT,
  type Accept,
  type AcceptReadRefusal,
  type AcceptWriteRefusal,
  type MediaRange,
} from '../src/index.js';

/**
 * The value of an `Accept` field and one media range of it: the reads, the weight, the canonical
 * text, the writes, a caller's refusal, and the options.
 */

const STANDARD = STANDARD_ACCEPT_FORMAT;

class Handed extends Error {
  constructor(readonly args: readonly unknown[]) {
    super('refused');
  }
}

const HANDING_READ: AcceptReadRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
};

const HANDING_WRITE: AcceptWriteRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
};

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

const FIELD = 'text/html, application/xhtml+xml, application/xml;q=0.9, */*;q=0.8';

describe('a read of Accept', () => {
  it('answers the ranges in the order the field lists them, each with its weight', () => {
    const accept = STANDARD.read(FIELD);
    expect(accept.ranges.map((range) => [range.type, range.subtype, range.weight])).toEqual([
      ['text', 'html', 1000],
      ['application', 'xhtml+xml', 1000],
      ['application', 'xml', 900],
      ['*', '*', 800],
    ]);
    expect(Object.isFrozen(accept)).toBe(true);
    expect(Object.isFrozen(accept.ranges)).toBe(true);
    expect(accept.ranges.every((range) => Object.isFrozen(range))).toBe(true);
  });

  it('reads q in any case and in any place as the weight, and no parameter', () => {
    const [range] = STANDARD.read('Text/HTML;Q=0.5;level=1').ranges;
    expect(range).toMatchObject({ type: 'text', subtype: 'html', weight: 500 });
    expect(range?.parameters).toEqual([{ name: 'level', value: '1' }]);
    expect(STANDARD.readMediaRange('a/b;q=0.').weight).toBe(0);
    expect(STANDARD.readMediaRange('a/b;q=1.000').weight).toBe(1000);
    expect(STANDARD.readMediaRange('a/b;q=0.001').weight).toBe(1);
  });

  it('reads a field of no range as an Accept of no range', () => {
    for (const text of ['', ',', ', ,']) {
      expect(STANDARD.read(text).ranges).toEqual([]);
    }
    expect(acceptWeight(STANDARD.read(''), STANDARD_MEDIA_TYPE_FORMAT.read('a/b'))).toBe(0);
  });

  it.each([
    ['a/b;q=2;c', 'PARAMETER_NAME', 9],
    ['a/b;q=2;q=3', 'DUPLICATE_PARAMETER', 8],
    ['a/b;q="0.5"', 'WEIGHT', 6],
    ['a/b;q=0.1234', 'WEIGHT', 11],
    ['a/b;q=1.001', 'WEIGHT', 10],
    ['a/b;q=1e0', 'WEIGHT', 7],
    ['a/b;q=.5', 'WEIGHT', 6],
    ['*/html', 'TYPE_CHARACTER', 0],
    ['text/*html', 'SUBTYPE_CHARACTER', 5],
    [' a/b', 'TYPE_CHARACTER', 0],
    ['a/b ', 'TRAILING_WHITESPACE', 3],
    ['a/b, c', 'NO_SLASH', 5],
    ['a/b,c/d;x', 'PARAMETER_NAME', 9],
    ['  ', 'NO_SLASH', 0],
  ] as const)('refuses %j for %s at %d', (text, reason, index) => {
    const error = thrown(() => STANDARD.read(text));
    expect(error).toBeInstanceOf(AcceptSyntaxError);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(error).toMatchObject({ reason, index, name: 'AcceptSyntaxError' });
    expect(isAcceptParserError(error)).toBe(true);
    expect(isMediaTypeParserError(error)).toBe(false);
    expect(STANDARD.tryRead(text)).toBeUndefined();
    expect(STANDARD.isValid(text)).toBe(false);
    expect(thrown(() => STANDARD.read(`\u{1f600}z${text}z`, 3, 3 + text.length))).toMatchObject({
      reason,
      index: index + 3,
    });
  });

  it('reads one range alone as a field reads it, refusing a comma where it stands', () => {
    expect(thrown(() => STANDARD.readMediaRange('a/b,c/d'))).toMatchObject({
      reason: 'SUBTYPE_CHARACTER',
      index: 3,
    });
    expect(thrown(() => STANDARD.readMediaRange(''))).toMatchObject({
      reason: 'NO_SLASH',
      index: 0,
    });
    expect(STANDARD.isValidMediaRange('*/*')).toBe(true);
    expect(STANDARD.isValidMediaRange('*/*', 0, 2)).toBe(false);
    expect(STANDARD.tryReadMediaRange('a/b;q=0.5')?.weight).toBe(500);
  });

  it('answers the text as given', () => {
    expect(STANDARD.readString(FIELD)).toBe(FIELD);
    expect(STANDARD.readString(`(${FIELD})`, 1, FIELD.length + 1)).toBe(FIELD);
    expect(STANDARD.tryReadString('a')).toBeUndefined();
  });
});

describe('the weight a field gives a media type', () => {
  const field = STANDARD.read(
    'text/*;q=0.3, text/plain;q=0.7, text/plain;format=flowed, text/plain;format=fixed;q=0.4, */*;q=0.5',
  );
  it.each([
    ['text/plain;format=flowed', 1000],
    ['text/plain', 700],
    ['text/html', 300],
    ['image/jpeg', 500],
    ['text/plain;format=fixed', 400],
    ['text/html;level=3', 300],
  ])('of %s is %d, the most specific match', (text, weight) => {
    expect(acceptWeight(field, STANDARD_MEDIA_TYPE_FORMAT.read(text))).toBe(weight);
  });

  it('is 0 where no range matches, and the first of two as specific', () => {
    expect(acceptWeight(STANDARD.read('text/*'), STANDARD_MEDIA_TYPE_FORMAT.read('a/b'))).toBe(0);
    expect(
      acceptWeight(STANDARD.read('a/b;q=0.1, a/b;q=0.9'), STANDARD_MEDIA_TYPE_FORMAT.read('a/b')),
    ).toBe(100);
  });

  it('matches by each of the range’s parameters, as a media type’s values compare', () => {
    const [range] = STANDARD.read('text/plain;charset=UTF-8').ranges as [MediaRange];
    expect(
      mediaRangeMatches(range, STANDARD_MEDIA_TYPE_FORMAT.read('text/plain;charset="utf-8";a=b')),
    ).toBe(true);
    expect(mediaRangeMatches(range, STANDARD_MEDIA_TYPE_FORMAT.read('text/plain'))).toBe(false);
  });
});

describe('the canonical text', () => {
  it('writes each range as a media type is written, a weight in its fewest digits', () => {
    const accept = STANDARD.read('Text/HTML;Q=0.50 , */*;q=0.050,a/b;q=1.0;x="y z",c/d;q=0');
    expect(acceptText(accept)).toBe('text/html;q=0.5, */*;q=0.05, a/b;x="y z", c/d;q=0');
    expect(acceptsEqual(STANDARD.read(acceptText(accept)), accept)).toBe(true);
    const [first] = accept.ranges as [MediaRange];
    expect(mediaRangeText(first)).toBe('text/html;q=0.5');
    expect(
      mediaRangesEqual(first, STANDARD.readMediaRange('text/html;q=.5'.replace('.5', '0.500'))),
    ).toBe(true);
    expect(acceptText(STANDARD.read(''))).toBe('');
  });
});

describe('the writes', () => {
  it('write an Accept and a range as their canonical text, and a text as given', () => {
    const accept = STANDARD.read(FIELD);
    expect(STANDARD.write(accept)).toBe(acceptText(accept));
    expect(STANDARD.writeMediaRange(STANDARD.readMediaRange('application/xml;q=0.9'))).toBe(
      'application/xml;q=0.9',
    );
    expect(STANDARD.writeString(FIELD)).toBe(FIELD);
    expect(STANDARD.isWritable(accept)).toBe(true);
    expect(STANDARD.isWritableString('a')).toBe(false);
  });

  it('refuse a length, counted and not made, and a text as the read refuses it', () => {
    const format = acceptFormat({ minLength: 4, maxLength: 12, writeRefusal: HANDING_WRITE });
    const accept = STANDARD.read('a/b,c/d');
    // The canonical text, 'a/b, c/d', is 8 long.
    expect(format.write(accept)).toBe('a/b, c/d');
    expect((thrown(() => format.write(STANDARD.read('a/b,c/d,e/f'))) as Handed).args).toStrictEqual(
      ['length', format, 'MAX_LENGTH', 13, 12],
    );
    expect(
      (thrown(() => format.writeMediaRange(STANDARD.readMediaRange('a/b'))) as Handed).args,
    ).toStrictEqual(['length', format, 'MIN_LENGTH', 3, 4]);
    const text = 'a/b;q=2';
    const syntax = thrown(() => format.writeString(text)) as Handed;
    expect(syntax.args).toStrictEqual(['syntax', text, format, 'WEIGHT', 6]);
    expect(syntax.args[1]).toBe(text);
    expect(format.isWritable(STANDARD.read('a/b,c/d,e/f'))).toBe(false);
  });

  it('refuse what is no value of their type with TypeError, which each check answers false', () => {
    const read = STANDARD.read('a/b;q=0.5');
    for (const value of [
      undefined,
      null,
      'a/b',
      7,
      {},
      [],
      [read.ranges],
      { ranges: [{}] },
      { ranges: [...read.ranges, { type: 'a b', subtype: 'c', parameters: [], weight: 1000 }] },
      { type: 'a', subtype: 'b', parameters: [], weight: 1001 },
    ]) {
      expect(() => STANDARD.write(value as unknown as Accept)).toThrow(TypeError);
      expect(STANDARD.isWritable(value as unknown as Accept)).toBe(false);
      expect(() => STANDARD.writeMediaRange(value as unknown as MediaRange)).toThrow(TypeError);
      expect(STANDARD.isWritableMediaRange(value as unknown as MediaRange)).toBe(false);
    }
    for (const value of [undefined, null, 7, {}, [], new String('a/b')]) {
      expect(() => STANDARD.writeString(value as string)).toThrow(TypeError);
      expect(STANDARD.isWritableString(value as string)).toBe(false);
    }
    expect(STANDARD.writeMediaRange(read.ranges.at(0) ?? STANDARD.readMediaRange(''))).toBe(
      'a/b;q=0.5',
    );
    expect(STANDARD.writeMediaRange(STANDARD.readMediaRange('a/b;Q=1'))).toBe('a/b');
    // A copy of a read's value, as another build or realm makes, writes as the value.
    expect(STANDARD.write(structuredClone(read))).toBe('a/b;q=0.5');
    expect(STANDARD.write(JSON.parse(JSON.stringify(read)) as Accept)).toBe('a/b;q=0.5');
    expect(STANDARD.writeMediaRange({ ...read.ranges[0] } as MediaRange)).toBe('a/b;q=0.5');
  });
});

describe('a write at its length bound', () => {
  it('counts a weight’s ;q= and its digits, writing at maxLength and refusing one past it', () => {
    // 'a/b;q=0.5' is 9 code points, 'a/b;c=d;q=0.25' 14, and the two as a field 25.
    const range = STANDARD.readMediaRange('A/B;Q=0.50');
    const other = STANDARD.readMediaRange('a/b;c=d;q=0.250');
    const accept = STANDARD.read('a/b;q=0.5, a/b;c=d;q=0.25');
    for (const [value, count] of [
      [range, 9],
      [other, 14],
    ] as const) {
      expect(acceptFormat({ maxLength: count }).writeMediaRange(value)).toBe(mediaRangeText(value));
      expect(acceptFormat({ maxLength: count }).isWritableMediaRange(value)).toBe(true);
      expect(
        thrown(() => acceptFormat({ maxLength: count - 1 }).writeMediaRange(value)),
      ).toStrictEqual(new AcceptConstraintError('MAX_LENGTH', count - 1, count));
      expect(acceptFormat({ maxLength: count - 1 }).isWritableMediaRange(value)).toBe(false);
    }
    expect(acceptFormat({ maxLength: 25 }).write(accept)).toBe('a/b;q=0.5, a/b;c=d;q=0.25');
    expect(thrown(() => acceptFormat({ maxLength: 24 }).write(accept))).toStrictEqual(
      new AcceptConstraintError('MAX_LENGTH', 24, 25),
    );
    expect(acceptFormat({ minLength: 26 }).isWritable(accept)).toBe(false);
    expect(acceptFormat({ minLength: 25 }).isWritable(accept)).toBe(true);
  });

  it('hands a text’s count in code points to the refusal of writeString', () => {
    const format = acceptFormat({ maxLength: 12, writeRefusal: HANDING_WRITE });
    // 16 code points, 26 UTF-16 units.
    const text = `a/b;x=${'\u{1f600}'.repeat(10)}`;
    expect((thrown(() => format.writeString(text)) as Handed).args).toStrictEqual([
      'length',
      format,
      'MAX_LENGTH',
      16,
      12,
    ]);
    const least = acceptFormat({ minLength: 20, writeRefusal: HANDING_WRITE });
    expect((thrown(() => least.writeString(text)) as Handed).args).toStrictEqual([
      'length',
      least,
      'MIN_LENGTH',
      16,
      20,
    ]);
  });
});

describe('a refusal of the caller', () => {
  it('of a read is handed the very text, its range, the format and why', () => {
    const format = acceptFormat({ maxLength: 8, readRefusal: HANDING_READ });
    const text = '\u{1f600}(a/b, c)';
    expect((thrown(() => format.read(text, 3, 9)) as Handed).args).toStrictEqual([
      'syntax',
      text,
      3,
      9,
      format,
      'NO_SLASH',
      8,
    ]);
    // Of a range, the count is the range's alone, in code points.
    expect(
      (thrown(() => format.read('\u{1f600}a/b;c=\u{1f600}ddz', 2, 12)) as Handed).args,
    ).toStrictEqual(['length', '\u{1f600}a/b;c=\u{1f600}ddz', 2, 12, format, 'MAX_LENGTH', 9, 8]);
    expect((thrown(() => format.readMediaRange('a/b;c=ddd')) as Handed).args).toStrictEqual([
      'length',
      'a/b;c=ddd',
      0,
      9,
      format,
      'MAX_LENGTH',
      9,
      8,
    ]);
  });

  it('of the library, given by name, makes the format given none', () => {
    const named = acceptFormat({
      readRefusal: ACCEPT_READ_REFUSAL,
      writeRefusal: ACCEPT_WRITE_REFUSAL,
    });
    const larger = '\u{1f600}(a/b;q=2)';
    expect(thrown(() => named.read(larger, 3, 10))).toStrictEqual(
      thrown(() => STANDARD.read(larger, 3, 10)),
    );
    expect(thrown(() => named.readMediaRange('a/*;q=0.5;'))).toStrictEqual(
      thrown(() => STANDARD.readMediaRange('a/*;q=0.5;')),
    );
    expect(thrown(() => named.writeString('a/b;q=2'))).toStrictEqual(
      thrown(() => STANDARD.writeString('a/b;q=2')),
    );
    expect(named.write(STANDARD.read(FIELD))).toBe(STANDARD.write(STANDARD.read(FIELD)));
  });

  it('is never called by a quiet read or a check, and the library’s is frozen', () => {
    const never = {
      syntax: () => {
        throw new Error('called');
      },
      length: () => {
        throw new Error('called');
      },
    };
    const format = acceptFormat({ maxLength: 4, readRefusal: never });
    for (const text of ['a/b;q=2', 'abcdef', 'a']) {
      expect(format.tryRead(text)).toBeUndefined();
      expect(format.tryReadMediaRange(text)).toBeUndefined();
      expect(format.tryReadString(text)).toBeUndefined();
      expect(format.isValid(text)).toBe(false);
      expect(format.isValidMediaRange(text)).toBe(false);
    }
    expect(Object.isFrozen(ACCEPT_READ_REFUSAL)).toBe(true);
    expect(Object.isFrozen(ACCEPT_WRITE_REFUSAL)).toBe(true);
  });
});

describe('the options of an Accept format', () => {
  it('hold the lengths in force, frozen', () => {
    expect(STANDARD.options).toStrictEqual({ minLength: 0, maxLength: 1024 });
    expect(Object.isFrozen(STANDARD)).toBe(true);
    expect(Object.isFrozen(STANDARD.options)).toBe(true);
    expect(acceptFormat({ maxLength: 8192 }).options.maxLength).toBe(8192);
  });

  it('refuse a length out of range with RangeError, and a value of the wrong type with TypeError', () => {
    for (const options of [
      { maxLength: 0 },
      { maxLength: 8193 },
      { minLength: -1 },
      { minLength: 1025 },
      { maxLength: 1.5 },
    ]) {
      expect(() => acceptFormat(options)).toThrow(RangeError);
    }
    for (const options of [
      null,
      1,
      { maxLength: '1' },
      { readRefusal: {} },
      { writeRefusal: { syntax: () => new Error() } },
    ]) {
      expect(() => acceptFormat(options as never)).toThrow(TypeError);
    }
  });

  it('refuse a length with the count in code points, of a read, a ranged read and a write', () => {
    const format = acceptFormat({ maxLength: 12 });
    // Ten characters beyond the BMP: 16 code points, 26 UTF-16 units.
    const text = `a/b;x=${'\u{1f600}'.repeat(10)}`;
    const larger = `\u{1f600}(${text})`;
    for (const run of [
      () => format.read(text),
      () => format.readMediaRange(text),
      () => format.read(larger, 3, 3 + text.length),
      () => format.writeString(text),
    ]) {
      expect(thrown(run)).toStrictEqual(new AcceptConstraintError('MAX_LENGTH', 12, 16));
    }
    // Of a write of a value, the canonical text's, which a value holds in ASCII alone: 'a/b;x="y z"'
    // is 11 code points, and with ';q=0.5' 17.
    const read = acceptFormat({ maxLength: 64 }).read('A/B ; X="y z" ; Q=0.50');
    expect(thrown(() => format.write(read))).toStrictEqual(
      new AcceptConstraintError('MAX_LENGTH', 12, 17),
    );
    expect(
      thrown(() => format.writeMediaRange(read.ranges.at(0) ?? STANDARD.readMediaRange(''))),
    ).toMatchObject({
      count: 17,
    });
  });

  it('refuse a text of a length they refuse before anything else', () => {
    const format = acceptFormat({ minLength: 5 });
    const error = thrown(() => format.read('a'));
    expect(error).toBeInstanceOf(AcceptConstraintError);
    expect(error).toBeInstanceOf(RangeError);
    expect(error).toMatchObject({ constraint: 'MIN_LENGTH', bound: 5, count: 1 });
    expect(Object.keys(error as object).sort()).toEqual(['bound', 'constraint', 'count', 'name']);
    expect((error as Error).message).toBe(
      'Accept refused: the text is shorter than minLength, 5 code points: it is 1',
    );
    expect(thrown(() => STANDARD.read('a,'.repeat(600)))).toMatchObject({
      constraint: 'MAX_LENGTH',
      bound: 1024,
    });
  });
});

describe('what is no text', () => {
  it('is a TypeError of a read that throws, and nothing of one that does not', () => {
    for (const value of [undefined, null, 1, {}, new String('a/b')]) {
      const text = value as string;
      expect(() => STANDARD.read(text)).toThrow(TypeError);
      expect(() => STANDARD.readMediaRange(text)).toThrow(TypeError);
      expect(() => STANDARD.writeString(text)).toThrow(TypeError);
      expect(STANDARD.tryRead(text)).toBeUndefined();
      expect(STANDARD.isValid(text)).toBe(false);
      expect(STANDARD.isValidMediaRange(text)).toBe(false);
      expect(STANDARD.isWritableString(text)).toBe(false);
    }
    expect(() => STANDARD.tryRead('a/b', 2, 1)).toThrow(RangeError);
    expect(() => STANDARD.isValidMediaRange('a/b', 0, 9)).toThrow(RangeError);
  });

  it('is never told by an error that holds the text', () => {
    const secret = 'Zq7Wv3KxPm9';
    for (const run of [
      () => STANDARD.read(`${secret}/${secret};q=${secret}`),
      () => STANDARD.read(secret),
      () => acceptFormat({ maxLength: 4 }).read(secret),
      () => STANDARD.writeString(`${secret}/${secret} `),
    ]) {
      const error = thrown(run) as Error;
      const said = Object.getOwnPropertyNames(error).map((key) =>
        String((error as unknown as Record<string, unknown>)[key]),
      );
      expect(said.filter((text) => text.includes('Wv3'))).toEqual([]);
    }
  });
});
