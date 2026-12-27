import { describe, expect, it } from 'vitest';
import {
  FieldSyntaxError,
  isFieldName,
  isFieldValue,
  isOwsChar,
  isQuotedString,
  isTchar,
  isToken,
  listElementEnd,
  listElementStart,
  owsEnd,
  owsStart,
  parseFieldValue,
  parseQuotedString,
  tokenEnd,
  tokenOrQuotedString,
  tokenStart,
  tryParseFieldValue,
  tryParseQuotedString,
} from '../src/index.js';

/**
 * RFC 9110 section 5's field grammar as functions over a text or a range of one: what each
 * answers, each refusal's reason and index, a range's answers the whole text's, moved, and what a
 * function answers of what is no text.
 */

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** The elements of a list, each `[from, to)`, as a caller walks them. */
function elements(text: string, from = 0, to = text.length): [number, number][] {
  const out: [number, number][] = [];
  for (let at = listElementStart(text, from, to); at < to;) {
    const end = listElementEnd(text, at, to);
    out.push([at, end]);
    at = listElementStart(text, end, to);
  }
  return out;
}

describe('a character', () => {
  it('is a tchar where RFC 9110 §5.6.2 lists it', () => {
    const tchars = "!#$%&'*+-.^_`|~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    for (let c = 0; c < 0x110000; c += c < 0x200 ? 1 : 0x101) {
      expect(isTchar(c), c.toString(16)).toBe(c < 0x80 && tchars.includes(String.fromCharCode(c)));
    }
    // A code point whose low bits are a tchar is none.
    expect(isTchar(0x141)).toBe(false);
    expect(isTchar(0x10041)).toBe(false);
  });

  it('is a field whitespace where it is a space or a tab alone', () => {
    for (let c = 0; c < 0x3000; c++) {
      expect(isOwsChar(c), c.toString(16)).toBe(c === 0x20 || c === 0x09);
    }
  });

  it('answers false of what is no integer, and throws nothing', () => {
    for (const value of [Number.NaN, 65.5, -1, Infinity, '65', null, undefined]) {
      expect(isTchar(value as number)).toBe(false);
      expect(isOwsChar(value as number)).toBe(false);
    }
  });
});

describe('a token and a run', () => {
  it('is one or more tchar', () => {
    expect(isToken('text')).toBe(true);
    expect(isToken('')).toBe(false);
    expect(isToken('a b')).toBe(false);
    expect(isToken('a:b')).toBe(false);
    expect(isToken('1')).toBe(true);
    expect(isFieldName('Content-Type')).toBe(true);
    expect(isFieldName('Content Type')).toBe(false);
    expect(isToken('(a)', 1, 2)).toBe(true);
    expect(isToken('(a)', 1, 1)).toBe(false);
  });

  it('ends and begins where a character that is no tchar stands, within the range', () => {
    expect(tokenEnd('abc def')).toBe(3);
    expect(tokenEnd(' abc')).toBe(0);
    expect(tokenEnd('abcdef', 1, 4)).toBe(4);
    expect(tokenStart('abc def')).toBe(4);
    expect(tokenStart('abc ')).toBe(4);
    expect(tokenStart('abcdef', 1, 4)).toBe(1);
    expect(owsEnd(' \t a')).toBe(3);
    expect(owsStart('a \t ')).toBe(1);
    expect(owsEnd('    ', 1, 3)).toBe(3);
    expect(owsStart('    ', 1, 3)).toBe(1);
    // An index is in UTF-16 units of the text given.
    expect(tokenEnd('\u{1f600}ab ', 2)).toBe(4);
  });
});

describe('a quoted string', () => {
  it('quotes its text, each quoted pair read as the character after its backslash', () => {
    expect(parseQuotedString('"a\\"b"')).toBe('a"b');
    expect(parseQuotedString('""')).toBe('');
    expect(parseQuotedString('"a\\\\"')).toBe('a\\');
    expect(parseQuotedString('x"a b"x', 1, 6)).toBe('a b');
    expect(tryParseQuotedString('"a')).toBeUndefined();
    expect(isQuotedString('"\t"')).toBe(true);
  });

  it.each([
    ['', 'NO_OPENING_QUOTE', 0],
    ['a"', 'NO_OPENING_QUOTE', 0],
    ['"a', 'UNCLOSED_QUOTE', 0],
    ['"a\\', 'QUOTED_PAIR', 2],
    ['"a\\\u0001"', 'QUOTED_PAIR', 2],
    ['"a\u00e9', 'QUOTED_CHARACTER', 2],
    ['"a\u007f"', 'QUOTED_CHARACTER', 2],
    ['"a"b', 'AFTER_CLOSING_QUOTE', 3],
  ] as const)('refuses %j for %s at %d', (text, reason, index) => {
    const error = thrown(() => parseQuotedString(text));
    expect(error).toBeInstanceOf(FieldSyntaxError);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(error).toMatchObject({ reason, index, name: 'FieldSyntaxError' });
    expect(isQuotedString(text)).toBe(false);
    // Of a range, the index into the larger text.
    expect(thrown(() => parseQuotedString(`\u{1f600}${text}"`, 2, 2 + text.length))).toMatchObject({
      reason,
      index: index + 2,
    });
  });
});

describe('a value written', () => {
  it('is a token as itself, and otherwise quoted with a backslash before each quote and backslash', () => {
    expect(tokenOrQuotedString('utf-8')).toBe('utf-8');
    expect(tokenOrQuotedString('')).toBe('""');
    expect(tokenOrQuotedString('a b')).toBe('"a b"');
    expect(tokenOrQuotedString('a"b\\c')).toBe('"a\\"b\\\\c"');
    for (const value of ['', 'a b', 'a"b\\c', '\t', ';,=']) {
      expect(parseQuotedString(tokenOrQuotedString(value))).toBe(value);
    }
  });

  it('refuses a character no quoted string holds, at its index', () => {
    expect(thrown(() => tokenOrQuotedString('ab\u0001'))).toMatchObject({
      reason: 'QUOTED_CHARACTER',
      index: 2,
    });
    expect(thrown(() => tokenOrQuotedString('\u00e9'))).toMatchObject({ index: 0 });
    expect(() => tokenOrQuotedString(1 as never)).toThrow(TypeError);
  });
});

describe('a field value', () => {
  it('is itself, visible ASCII with whitespace within it', () => {
    expect(parseFieldValue('a b\tc')).toBe('a b\tc');
    expect(parseFieldValue('')).toBe('');
    expect(parseFieldValue(' a ', 1, 2)).toBe('a');
    expect(tryParseFieldValue(' a')).toBeUndefined();
    expect(isFieldValue('a\u00e9')).toBe(false);
  });

  it.each([
    [' a', 'LEADING_WHITESPACE', 0],
    ['  ', 'LEADING_WHITESPACE', 0],
    ['a\rb', 'CR_LF_OR_NUL', 1],
    ['a\u0000', 'CR_LF_OR_NUL', 1],
    ['a\u0001 ', 'CONTROL', 1],
    ['a\u007f', 'CONTROL', 1],
    ['a\u0085', 'BEYOND_ASCII', 1],
    ['a\ud800', 'BEYOND_ASCII', 1],
    ['a b \t', 'TRAILING_WHITESPACE', 3],
  ] as const)('refuses %j for %s at %d', (text, reason, index) => {
    expect(thrown(() => parseFieldValue(text))).toMatchObject({ reason, index });
    expect(thrown(() => parseFieldValue(`x${text}x`, 1, 1 + text.length))).toMatchObject({
      reason,
      index: index + 1,
    });
  });
});

describe('a list', () => {
  it('is split at each comma outside a quoted string, its whitespace the list’s', () => {
    expect(elements('a, b ,c')).toEqual([
      [0, 1],
      [3, 4],
      [6, 7],
    ]);
    expect(elements(',, ,')).toEqual([]);
    expect(elements('')).toEqual([]);
    expect(elements(' a')).toEqual([[0, 2]]);
    expect(elements('a ')).toEqual([[0, 2]]);
    expect(elements(' ,a')).toEqual([[2, 3]]);
    expect(elements('a;b="x,y", c')).toEqual([
      [0, 9],
      [11, 12],
    ]);
    // A quoted string never closed runs to the end, and a backslash takes the unit after it.
    expect(elements('a="x\\",y')).toEqual([[0, 8]]);
    expect(elements('a="x\\')).toEqual([[0, 5]]);
  });

  it('is split within a range alone, whitespace at its end beside no comma the element’s', () => {
    const text = 'a,b, c ,d';
    expect(elements(text, 2, 7)).toEqual([
      [2, 3],
      [5, 7],
    ]);
  });
});

describe('a function of the field grammar', () => {
  it('throws RangeError for a range that is none, and TypeError for no text where it throws', () => {
    for (const question of [
      isToken,
      isFieldName,
      tokenEnd,
      tokenStart,
      owsEnd,
      owsStart,
      listElementStart,
      listElementEnd,
      parseQuotedString,
      tryParseQuotedString,
      isQuotedString,
      parseFieldValue,
      tryParseFieldValue,
      isFieldValue,
    ]) {
      expect(() => question('abc', 2, 1)).toThrow(RangeError);
      expect(() => question('abc', 0, 4)).toThrow(RangeError);
      expect(() => question('abc', -1)).toThrow(RangeError);
    }
    for (const throwing of [
      tokenEnd,
      tokenStart,
      owsEnd,
      owsStart,
      listElementStart,
      listElementEnd,
      parseQuotedString,
      parseFieldValue,
    ]) {
      expect(() => throwing(1 as never)).toThrow(TypeError);
    }
    for (const quiet of [isToken, isFieldName, isQuotedString, isFieldValue]) {
      expect(quiet(1 as never)).toBe(false);
    }
    expect(tryParseQuotedString(null as never)).toBeUndefined();
    expect(tryParseFieldValue(null as never)).toBeUndefined();
  });

  it('refuses with an error that holds nothing of the text', () => {
    const secret = 'Zq7Wv3KxPm9';
    for (const run of [
      () => parseQuotedString(`"${secret}`),
      () => parseQuotedString(`"${secret}"${secret}`),
      () => parseFieldValue(`${secret}\u0001${secret}`),
      () => tokenOrQuotedString(`${secret}\u00e9`),
    ]) {
      const error = thrown(run) as FieldSyntaxError;
      const said = Object.getOwnPropertyNames(error).map((key) =>
        String((error as unknown as Record<string, unknown>)[key]),
      );
      expect(said.filter((text) => text.includes('Wv3'))).toEqual([]);
      expect('cause' in error).toBe(false);
    }
  });
});
