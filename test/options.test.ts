import { describe, expect, it } from 'vitest';
import {
  acceptFormat,
  type AcceptFormatOptions,
  type MediaTypeConstraint,
  MediaTypeConstraintError,
  mediaTypeFormat,
  type MediaTypeFormat,
  type MediaTypeFormatOptions,
  mediaTypeOptionViolations,
  MediaTypeSyntaxError,
  mediaTypeText,
  STANDARD_MEDIA_TYPE_FORMAT,
} from '../src/index.js';
import { refusedUnderRefuseParameters, violationOf } from './support.js';
import { ADMITTED, MEDIA_TYPES, outcome, REFUSED, texts } from './corpus.js';

/**
 * A format made with options: what each option refuses, the order they are judged in, the
 * options no format is made with, and the forms that do not throw agreeing with the one that
 * does.
 */
const ANY = mediaTypeFormat();
const NO_PARAMETERS = mediaTypeFormat({ refuseParameters: true });
const TEXT_OR_IMAGE = mediaTypeFormat({ types: ['Text', 'image'] });
const JSON_SUFFIX = mediaTypeFormat({ suffixes: ['JSON'] });
const ALL = mediaTypeFormat({
  refuseParameters: true,
  types: ['application'],
  suffixes: ['json', 'xml'],
});

const PARSERS: readonly (readonly [string, MediaTypeFormat])[] = [
  ['no option', ANY],
  ['no parameters', NO_PARAMETERS],
  ['text or image', TEXT_OR_IMAGE],
  ['the json suffix', JSON_SUFFIX],
  ['every option', ALL],
];

/** The constraint a read refuses `text` for, or `PARAMETER`, the reason of `refuseParameters`. */
function verdict(
  parser: MediaTypeFormat,
  text: string,
): MediaTypeConstraint | 'PARAMETER' | undefined {
  try {
    parser.read(text);
    return undefined;
  } catch (e) {
    if (e instanceof MediaTypeConstraintError) {
      return e.constraint;
    }
    if (e instanceof MediaTypeSyntaxError && e.reason === 'PARAMETER') {
      return e.reason;
    }
    throw e;
  }
}

describe('a format with options', () => {
  const p = 'PARAMETER';
  const t = 'TYPES';
  const s = 'SUFFIXES';
  const _ = undefined;
  // One verdict for each of MEDIA_TYPES, in its order.
  const judged: readonly (readonly [
    string,
    readonly (MediaTypeConstraint | 'PARAMETER' | undefined)[],
  ])[] = [
    ['no option', [_, _, _, _, _, _, _, _, _, _, _]],
    ['no parameters', [_, p, _, _, _, _, _, _, _, p, _]],
    ['text or image', [_, _, _, t, t, t, t, t, t, t, _]],
    ['the json suffix', [s, s, s, _, _, _, s, s, s, s, _]],
    ['every option', [t, p, t, _, _, _, s, s, _, p, t]],
  ];

  it.each(judged)('of %s admits and refuses as written', (name, verdicts) => {
    const parser = PARSERS.find(([named]) => named === name)?.[1] ?? ANY;
    expect(MEDIA_TYPES.map((text) => [text, verdict(parser, text)])).toEqual(
      MEDIA_TYPES.map((text, i) => [text, verdicts[i]]),
    );
  });

  it.each(PARSERS)('of %s judges a media type as it judges the text of one', (_name, parser) => {
    for (const text of MEDIA_TYPES) {
      expect(violationOf(parser, STANDARD_MEDIA_TYPE_FORMAT.read(text)), text).toBe(
        verdict(parser, text),
      );
    }
  });

  it('judges the parameters, then the type, then the suffix', () => {
    expect(violationOf(ALL, STANDARD_MEDIA_TYPE_FORMAT.read('text/plain;a=b'))).toBe('PARAMETER');
    expect(violationOf(ALL, STANDARD_MEDIA_TYPE_FORMAT.read('text/plain'))).toBe('TYPES');
    expect(violationOf(ALL, STANDARD_MEDIA_TYPE_FORMAT.read('application/plain'))).toBe('SUFFIXES');
    expect(violationOf(ALL, STANDARD_MEDIA_TYPE_FORMAT.read('application/xml'))).toBeUndefined();
  });

  it('admits by a suffix the subtype that is the suffix, and one that ends with + and it', () => {
    expect(JSON_SUFFIX.isValid('application/json')).toBe(true);
    expect(JSON_SUFFIX.isValid('application/geo+json')).toBe(true);
    expect(JSON_SUFFIX.isValid('application/a+b+json')).toBe(true);
    expect(JSON_SUFFIX.isValid('application/json+xml')).toBe(false);
    expect(JSON_SUFFIX.isValid('application/geojson')).toBe(false);
    expect(JSON_SUFFIX.isValid('application/json+')).toBe(false);
    expect(JSON_SUFFIX.isValid('application/+json')).toBe(false);
    // A type is no subtype: the suffix is asked of the subtype alone.
    expect(JSON_SUFFIX.isValid('json/plain')).toBe(false);
    expect(JSON_SUFFIX.isValid('a+json/plain')).toBe(false);
  });

  it('compares a type and a suffix without ASCII case', () => {
    expect(TEXT_OR_IMAGE.isValid('TEXT/plain')).toBe(true);
    expect(TEXT_OR_IMAGE.isValid('Image/PNG')).toBe(true);
    expect(JSON_SUFFIX.isValid('application/LD+Json')).toBe(true);
    expect(mediaTypeFormat({ suffixes: ['Json'] }).isValid('APPLICATION/JSON')).toBe(true);
  });

  it('counts as parameters only parameters: a semicolon alone is none', () => {
    expect(NO_PARAMETERS.isValid('text/html;')).toBe(true);
    expect(NO_PARAMETERS.isValid('text/html ; ;')).toBe(true);
    expect(NO_PARAMETERS.isValid('text/html; ')).toBe(true);
    expect(verdict(NO_PARAMETERS, 'text/html;a=""')).toBe('PARAMETER');
  });

  it('refuses a text that is no media type as that, before any option is judged', () => {
    // Under `refuseParameters` a parameter is refused at its first character, before its own
    // fault; every other text is refused as the standard's read refuses it.
    let moved = 0;
    for (const [text, reason, index] of REFUSED) {
      const refused = refusedUnderRefuseParameters(text);
      const under =
        refused !== undefined && 'reason' in refused
          ? `syntax ${refused.reason} ${String(refused.index)}`
          : 'none';
      if (refused !== undefined && 'reason' in refused && refused.reason === 'PARAMETER') moved++;
      for (const [, parser] of PARSERS) {
        expect(outcome(parser, text), text).toBe(
          parser.options.refuseParameters ? under : `syntax ${reason} ${String(index)}`,
        );
      }
    }
    expect(moved).toBeGreaterThan(5);
    // The length is judged first, by the model as by the library.
    const long = `a/b;c=${'d'.repeat(1020)}`;
    expect(refusedUnderRefuseParameters(long)).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 1024,
    });
    expect(outcome(NO_PARAMETERS, long)).toBe('constraint MAX_LENGTH');
    expect(outcome(ALL, 'text/*;a=b')).toBe('syntax MEDIA_RANGE 5');
  });

  // The hub's `options.parameter` cases, and the edges about them.
  const parameterAt: readonly (readonly [string, string])[] = [
    ['a/b; c=d', 'syntax PARAMETER 5'],
    ['a/b;\tc=d', 'syntax PARAMETER 5'],
    ['a/b;;c=d', 'syntax PARAMETER 5'],
    ['a/b; ;c=d', 'syntax PARAMETER 6'],
    ['a/b ;c=d', 'syntax PARAMETER 5'],
    ['a/b \t; \t;\t c=d', 'syntax PARAMETER 11'],
    ['a/b;=', 'syntax PARAMETER 4'],
    ['a/b;"x"', 'syntax PARAMETER 4'],
    ['a/b;c=d ', 'syntax PARAMETER 4'],
    ['a/b; c', 'syntax PARAMETER 5'],
    ['a/b;c', 'syntax PARAMETER 4'],
    ['a/b;c=d;c=e', 'syntax PARAMETER 4'],
    ['a/b;c="', 'syntax PARAMETER 4'],
    ['a/b;\u00e9', 'syntax PARAMETER 4'],
    ['a/b;\u0000', 'syntax PARAMETER 4'],
    ['a/b;,', 'syntax PARAMETER 4'],
    ['a/b;', 'read a/b'],
    ['a/b; ', 'read a/b'],
    ['a/b; ;', 'read a/b'],
    ['a/b;;;', 'read a/b'],
    ['a/b ; \t; ', 'read a/b'],
    ['a/b ', 'syntax TRAILING_WHITESPACE 3'],
    ['a/b c=d', 'syntax SEPARATOR 4'],
    ['a/b,c=d', 'syntax SUBTYPE_CHARACTER 3'],
    ['a/*;c=d', 'syntax MEDIA_RANGE 2'],
    ['a/b!@;c=d', 'syntax SUBTYPE_CHARACTER 4'],
    ['-a/b;c=d', 'syntax TYPE_CHARACTER 0'],
    ['a;c=d', 'syntax NO_SLASH undefined'],
  ];

  it.each(parameterAt)('under refuseParameters reads %j as %j', (text, expected) => {
    expect(outcome(NO_PARAMETERS, text)).toBe(expected);
    expect(outcome(mediaTypeFormat({ refuseParameters: true, types: ['b'] }), text)).toBe(
      expected.startsWith('read') ? 'constraint TYPES' : expected,
    );
  });

  it.each(parameterAt)('with refuseParameters false reads %j as with none', (text) => {
    expect(outcome(mediaTypeFormat({ refuseParameters: false }), text)).toBe(outcome(ANY, text));
  });

  it('refuses a parameter as syntax, at its first character, holding no constraint', () => {
    let refusal: unknown;
    try {
      NO_PARAMETERS.read('text/html; charset=utf-8');
    } catch (e) {
      refusal = e;
    }
    expect(refusal).toBeInstanceOf(MediaTypeSyntaxError);
    expect(refusal).toBeInstanceOf(SyntaxError);
    expect(refusal).not.toBeInstanceOf(MediaTypeConstraintError);
    const error = refusal as MediaTypeSyntaxError;
    expect([error.reason, error.index]).toEqual(['PARAMETER', 11]);
    expect(error.message).toBe(
      'media type refused: the media type has a parameter at index 11, and the format refuses parameters',
    );
    expect(Object.keys(error).sort()).toEqual(['detail', 'index', 'name', 'reason']);
  });

  it('refuses with the constraint alone', () => {
    let refusal: unknown;
    try {
      ALL.read('Application/LD+YAML');
    } catch (e) {
      refusal = e;
    }
    expect(refusal).toBeInstanceOf(MediaTypeConstraintError);
    expect(refusal).toBeInstanceOf(RangeError);
    const error = refusal as MediaTypeConstraintError;
    expect(error.name).toBe('MediaTypeConstraintError');
    expect(error.constraint).toBe('SUFFIXES');
    expect(Object.keys(error).sort()).toEqual(['constraint', 'name']);
  });

  it('is told apart from a refusal of the text by the class of the error', () => {
    expect(() => ALL.read('text/html')).toThrow(MediaTypeConstraintError);
    expect(() => ALL.read('text/html')).not.toThrow(MediaTypeSyntaxError);
    expect(() => ALL.read('texthtml')).toThrow(MediaTypeSyntaxError);
    expect(() => ALL.read('texthtml')).not.toThrow(MediaTypeConstraintError);
  });
});

describe('the forms of a format that do not throw', () => {
  it.each(PARSERS)('agree with read for the format of %s', (_name, parser) => {
    const all = [...MEDIA_TYPES, ...ADMITTED, ...texts()];
    let admitted = 0;
    for (const text of all) {
      const read = outcome(parser, text);
      const tried = parser.tryRead(text);
      if (read.startsWith('read ')) {
        admitted += 1;
        expect(tried === undefined ? undefined : `read ${mediaTypeText(tried)}`, text).toBe(read);
        expect(parser.isValid(text), text).toBe(true);
        expect(tried === undefined ? 'none' : violationOf(parser, tried), text).toBeUndefined();
      } else {
        expect(tried, text).toBeUndefined();
        expect(parser.isValid(text), text).toBe(false);
      }
    }
    expect(admitted).toBeGreaterThan(10);
    expect(admitted).toBeLessThan(all.length);
  });

  it('refuse a text that is no string: read with a TypeError, the others by their answer', () => {
    const notStrings: readonly unknown[] = [undefined, null, 1, {}];
    for (const value of notStrings) {
      const text = value as string;
      expect(() => ALL.read(text)).toThrow(new TypeError('text must be a string'));
      expect([ALL.tryRead(text), ALL.isValid(text)]).toEqual([undefined, false]);
    }
  });
});

describe('the options of a format', () => {
  it('are each unset where not given, which refuses nothing', () => {
    expect(ANY.options).toStrictEqual({ minLength: 0, maxLength: 1024, refuseParameters: false });
    expect(mediaTypeFormat({}).options).toEqual(ANY.options);
    for (const text of MEDIA_TYPES) {
      expect(mediaTypeText(ANY.read(text))).toBe(
        mediaTypeText(STANDARD_MEDIA_TYPE_FORMAT.read(text)),
      );
    }
  });

  it('are unset where given as undefined', () => {
    const options = {
      minLength: undefined,
      maxLength: undefined,
      refuseParameters: undefined,
      types: undefined,
      suffixes: undefined,
    } as unknown as MediaTypeFormatOptions;
    expect(mediaTypeFormat(options).options).toStrictEqual(ANY.options);
    expect(mediaTypeOptionViolations(options)).toEqual([]);
  });

  it('make no format of an empty list, which admits no media type', () => {
    expect(mediaTypeOptionViolations({ types: [] })).toEqual([
      { rule: 'EMPTY', option: 'types', message: 'types is empty, and admits no media type' },
    ]);
    expect(mediaTypeOptionViolations({ suffixes: [], types: [] }).map((v) => v.option)).toEqual([
      'types',
      'suffixes',
    ]);
    expect(() => mediaTypeFormat({ suffixes: [] })).toThrow(
      new RangeError('suffixes is empty, and admits no media type'),
    );
    expect(() => mediaTypeFormat({ types: [], suffixes: ['json'] })).toThrow(RangeError);
  });

  it('read a list as the set it holds: its order and a name twice change nothing', () => {
    const once = mediaTypeFormat({ types: ['image', 'text'] });
    const twice = mediaTypeFormat({ types: ['text', 'Text', 'image', 'text'] });
    for (const text of [...MEDIA_TYPES, 'image/png', 'audio/ogg']) {
      expect(twice.isValid(text), text).toBe(once.isValid(text));
    }
  });

  it('are answered as given, refuseParameters stated', () => {
    expect(TEXT_OR_IMAGE.options).toStrictEqual({
      minLength: 0,
      maxLength: 1024,
      refuseParameters: false,
      types: ['Text', 'image'],
    });
    expect(JSON_SUFFIX.options).toStrictEqual({
      minLength: 0,
      maxLength: 1024,
      refuseParameters: false,
      suffixes: ['JSON'],
    });
    expect(ALL.options).toEqual({
      minLength: 0,
      maxLength: 1024,
      refuseParameters: true,
      types: ['application'],
      suffixes: ['json', 'xml'],
    });
  });

  it('are frozen, and so is the format', () => {
    expect(Object.isFrozen(ALL)).toBe(true);
    expect(Object.isFrozen(ALL.options)).toBe(true);
    expect(Object.isFrozen(ALL.options.types)).toBe(true);
    expect(Object.isFrozen(ALL.options.suffixes)).toBe(true);
    expect(() => {
      (TEXT_OR_IMAGE.options.types as string[]).push('audio');
    }).toThrow(TypeError);
  });

  it('are copied when given: the list the caller keeps changes no format', () => {
    const types = ['text'];
    const parser = mediaTypeFormat({ types });
    types.push('image');
    expect(parser.options.types).toEqual(['text']);
    expect(parser.isValid('image/png')).toBe(false);
  });

  it('need no this: each function of a format stands by itself', () => {
    const { read, tryRead, isValid, write, isWritable, readString, writeString } = ALL;
    expect(mediaTypeText(read('application/json'))).toBe('application/json');
    expect(tryRead('text/html')).toBeUndefined();
    expect(isValid('application/ld+json')).toBe(true);
    expect(isWritable(STANDARD_MEDIA_TYPE_FORMAT.read('text/html'))).toBe(false);
    expect(write(read('Application/JSON'))).toBe('application/json');
    expect(readString('Application/JSON')).toBe('Application/JSON');
    expect(writeString('Application/JSON')).toBe('Application/JSON');
    expect(['application/json', 'text/html'].map((text) => isValid(text))).toEqual([true, false]);
  });

  it('take a type that holds a plus, which is a name', () => {
    expect(mediaTypeFormat({ types: ['a+b'] }).isValid('a+b/c')).toBe(true);
  });

  it('take the longest name', () => {
    const longest = 'x'.repeat(127);
    expect(mediaTypeFormat({ types: [longest], suffixes: [longest] }).options).toEqual({
      minLength: 0,
      maxLength: 1024,
      refuseParameters: false,
      types: [longest],
      suffixes: [longest],
    });
    expect(mediaTypeFormat({ types: ['vnd.a-b_c'] }).options.types).toEqual(['vnd.a-b_c']);
  });
});

describe('options no format is made with', () => {
  const notNames: readonly string[] = [
    '',
    '-json',
    'a b',
    'a/b',
    '*',
    't\u00e9xt',
    'a;b',
    'x'.repeat(128),
  ];

  it.each(notNames)('are a type or a suffix that is no name: %j', (name) => {
    expect(mediaTypeOptionViolations({ types: ['text', name] })).toEqual([
      {
        rule: 'OUT_OF_RANGE',
        option: 'types',
        index: 1,
        message: expect.stringMatching(/, which is not an RFC 6838 name$/) as unknown,
      },
    ]);
    expect(mediaTypeOptionViolations({ suffixes: [name] })).toEqual([
      {
        rule: 'OUT_OF_RANGE',
        option: 'suffixes',
        index: 0,
        message: expect.stringMatching(/, which is not an RFC 6838 name$/) as unknown,
      },
    ]);
    expect(() => mediaTypeFormat({ types: ['text', name] })).toThrow(RangeError);
    expect(() => mediaTypeFormat({ suffixes: [name] })).toThrow(RangeError);
  });

  it.each(['ld+json', '+json', 'json+', 'a+b;'])(
    'are a suffix that holds a plus, which is judged before its name: %j',
    (suffix) => {
      expect(mediaTypeOptionViolations({ suffixes: [suffix] })).toEqual([
        {
          rule: 'OUT_OF_RANGE',
          option: 'suffixes',
          index: 0,
          message: `suffixes holds "${suffix}", and a suffix is the text after a subtype's last '+'`,
        },
      ]);
      expect(() => mediaTypeFormat({ suffixes: [suffix] })).toThrow(
        new RangeError(
          `suffixes holds "${suffix}", and a suffix is the text after a subtype's last '+'`,
        ),
      );
    },
  );

  it('are listed whole, the types before the suffixes and each list in its order', () => {
    const violations = mediaTypeOptionViolations({
      refuseParameters: true,
      types: ['text', '*', 'image', ''],
      suffixes: ['json', 'ld+json', '-xml', 'xml', '+'],
    });
    expect(violations).toEqual([
      {
        rule: 'OUT_OF_RANGE',
        option: 'types',
        index: 1,
        message: 'types holds "*", which is not an RFC 6838 name',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'types',
        index: 3,
        message: 'types holds "", which is not an RFC 6838 name',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'suffixes',
        index: 1,
        message: "suffixes holds \"ld+json\", and a suffix is the text after a subtype's last '+'",
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'suffixes',
        index: 2,
        message: 'suffixes holds "-xml", which is not an RFC 6838 name',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'suffixes',
        index: 4,
        message: "suffixes holds \"+\", and a suffix is the text after a subtype's last '+'",
      },
    ]);
    expect(Object.isFrozen(violations)).toBe(true);
    expect(violations.every((violation) => Object.isFrozen(violation))).toBe(true);
  });

  it('are refused by the factory with the message of the first', () => {
    expect(() => mediaTypeFormat({ types: ['text', '*', ''], suffixes: ['ld+json'] })).toThrow(
      new RangeError('types holds "*", which is not an RFC 6838 name'),
    );
    expect(() => mediaTypeFormat({ suffixes: ['-xml', 'ld+json'] })).toThrow(
      new RangeError('suffixes holds "-xml", which is not an RFC 6838 name'),
    );
  });

  it('are none where the factory takes the options', () => {
    expect(mediaTypeOptionViolations()).toEqual([]);
    expect(mediaTypeOptionViolations({})).toEqual([]);
    expect(
      mediaTypeOptionViolations({ types: ['Text', 'a+b'], suffixes: ['JSON', 'xml'] }),
    ).toEqual([]);
  });

  it('are quoted in a message so that no entry breaks or forges a line of a log', () => {
    expect(mediaTypeOptionViolations({ types: ['a\n[INFO] forged'] })[0]?.message).toBe(
      'types holds "a\\u000A[INFO] forged", which is not an RFC 6838 name',
    );
    expect(mediaTypeOptionViolations({ suffixes: ['"\\+\u202e'] })[0]?.message).toBe(
      "suffixes holds \"\\u0022\\u005C+\\u202E\", and a suffix is the text after a subtype's last '+'",
    );
    expect(mediaTypeOptionViolations({ types: ['x'.repeat(128)] })[0]?.message).toBe(
      `types holds "${'x'.repeat(40)}...", which is not an RFC 6838 name`,
    );
  });

  const wrong: readonly (readonly [unknown, string])[] = [
    [null, 'options must be an object'],
    ['text', 'options must be an object'],
    [1, 'options must be an object'],
    [{ refuseParameters: 'yes' }, 'refuseParameters must be a boolean'],
    [{ refuseParameters: 1 }, 'refuseParameters must be a boolean'],
    [{ refuseParameters: null }, 'refuseParameters must be a boolean'],
    [{ types: 'text' }, 'types must be an array of strings'],
    [{ types: null }, 'types must be an array of strings'],
    [{ types: ['text', null] }, 'types must be an array of strings'],
    [{ types: [1] }, 'types must be an array of strings'],
    // A list with a hole, which an array's own `every` passes over.
    [{ types: new Array(1) }, 'types must be an array of strings'],
    [{ suffixes: Object.assign([], { 1: 'json' }) }, 'suffixes must be an array of strings'],
    [{ suffixes: 'json' }, 'suffixes must be an array of strings'],
    [{ suffixes: ['json', undefined] }, 'suffixes must be an array of strings'],
    [{ suffixes: new Set(['json']) }, 'suffixes must be an array of strings'],
    [{ minLength: '1' }, 'minLength must be a number'],
    [{ maxLength: null }, 'maxLength must be a number'],
    [
      { readRefusal: null },
      'readRefusal must be an object of the methods syntax, length, constraint',
    ],
    [
      { readRefusal: () => new Error() },
      'readRefusal must be an object of the methods syntax, length, constraint',
    ],
    [
      { readRefusal: { syntax: () => new Error(), length: () => new Error() } },
      'readRefusal.constraint must be a function',
    ],
    [
      { writeRefusal: 'throw' },
      'writeRefusal must be an object of the methods syntax, length, constraint',
    ],
    [
      { writeRefusal: { syntax: 1, length: () => new Error(), constraint: () => new Error() } },
      'writeRefusal.syntax must be a function',
    ],
  ];

  it.each(wrong)('of the wrong type are a TypeError: %j', (options, message) => {
    expect(() => mediaTypeFormat(options as MediaTypeFormatOptions)).toThrow(
      new TypeError(message),
    );
    expect(() => mediaTypeOptionViolations(options as MediaTypeFormatOptions)).toThrow(
      new TypeError(message),
    );
  });
});

describe("1.0's allowParameters, which a JavaScript caller may still pass", () => {
  const REMOVED = 'allowParameters is removed: refuseParameters takes its place';
  const removed = (value: unknown) =>
    ({ allowParameters: value, types: ['text'] }) as unknown as MediaTypeFormatOptions;

  it.each([true, false, null, 0, 'no', {}])('is a TypeError given %j', (value) => {
    expect(() => mediaTypeFormat(removed(value))).toThrow(new TypeError(REMOVED));
    expect(() => mediaTypeOptionViolations(removed(value))).toThrow(new TypeError(REMOVED));
    // Judged before every other option, whose own fault it is told before.
    const both = {
      ...removed(value),
      refuseParameters: 'yes',
    } as unknown as MediaTypeFormatOptions;
    expect(() => mediaTypeFormat(both)).toThrow(new TypeError(REMOVED));
  });

  it('is no key of the options type, which the compiler refuses', () => {
    // @ts-expect-error The type has no such key: a TypeScript caller is stopped before it runs.
    expect(() => mediaTypeFormat({ allowParameters: false })).toThrow(new TypeError(REMOVED));
  });

  it('holds nothing of the options but the two names', () => {
    let thrown: unknown;
    try {
      mediaTypeFormat({ allowParameters: false, types: ['Zq7Wv3'] } as MediaTypeFormatOptions);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TypeError);
    expect(Object.keys(thrown as object)).toEqual([]);
    expect('cause' in (thrown as object)).toBe(false);
    expect((thrown as Error).message).toBe(REMOVED);
  });

  it('is honoured never, and is left out where undefined or absent', () => {
    const undefinedKey = mediaTypeFormat(removed(undefined));
    const absent = mediaTypeFormat({ types: ['text'] });
    expect(undefinedKey.options).toStrictEqual(absent.options);
    expect(undefinedKey.options).toStrictEqual({
      minLength: 0,
      maxLength: 1024,
      refuseParameters: false,
      types: ['text'],
    });
    expect(undefinedKey.isValid('text/html;a=b')).toBe(true);
    expect(mediaTypeOptionViolations(removed(undefined))).toEqual([]);
  });

  it('leaves every other unknown key ignored, and acceptFormat ignores it', () => {
    const unknown = { allowparameters: false, refuse: true } as unknown as MediaTypeFormatOptions;
    expect(mediaTypeFormat(unknown).options).toStrictEqual(ANY.options);
    const accept = acceptFormat({ allowParameters: false } as unknown as AcceptFormatOptions);
    expect(accept.options).toStrictEqual(acceptFormat().options);
  });
});
