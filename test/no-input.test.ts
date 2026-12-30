import { describe, expect, it } from 'vitest';
import { codePointLength } from '@ltr8/unicode-units';
import {
  MediaTypeConstraintError,
  MEDIA_TYPE_READ_REFUSAL,
  MEDIA_TYPE_WRITE_REFUSAL,
  mediaTypeFormat,
  type MediaTypeFormat,
  type MediaTypeFormatOptions,
  MediaTypeSyntaxError,
  STANDARD_MEDIA_TYPE_FORMAT,
} from '../src/index.js';

/**
 * A refusal holds nothing of the input: no character of it, quoted, escaped or named, no field of
 * the text or of the media type it spells, and no cause. What it says is its reason and index, or
 * its constraint, and a length or a bound; a caller that would show the text has it.
 *
 * The secret is letters and digits, which every name and value of the grammar may hold, mixed so
 * that no word of a message holds three of its characters in a row.
 */
const SECRET = 'Zq7Wv3KxPm9';
const PIECES = Array.from({ length: SECRET.length - 2 }, (_, i) => SECRET.slice(i, i + 3));
const S = SECRET;

/** Every string an error or a refusal holds: its message, each own field and each cause's. */
function said(value: unknown): string[] {
  const out: string[] = [];
  let at = value;
  while (typeof at === 'object' && at !== null) {
    const held = at as Readonly<Record<string, unknown>>;
    out.push(
      ...Object.getOwnPropertyNames(held)
        .map((key) => held[key])
        .map(String),
    );
    at = held.cause;
  }
  return out;
}

function expectNothingOfTheSecret(value: unknown, named: string): void {
  const leaks = said(value).filter((text) => PIECES.some((piece) => text.includes(piece)));
  expect(leaks, named).toEqual([]);
}

function thrown(read: () => unknown): Error {
  try {
    read();
  } catch (caught) {
    if (caught instanceof Error) return caught;
    throw new Error('a value that is no Error was thrown', { cause: caught });
  }
  throw new Error('nothing thrown');
}

/** A text that is no media type for each reason, the secret where it is found and around it. */
const SYNTAX: readonly (readonly [string, string])[] = [
  ['NO_SLASH', S],
  ['NO_SLASH', `${S};${S}=${S}`],
  ['MEDIA_RANGE', `${S}/*`],
  ['MEDIA_RANGE', `*/${S}`],
  ['MEDIA_RANGE', `${S}/*;${S}=${S}`],
  ['TYPE_LENGTH', `${S.repeat(12)}/${S}`],
  ['TYPE_LENGTH', `/${S}`],
  ['TYPE_CHARACTER', `-${S}/${S}`],
  ['TYPE_CHARACTER', `${S} ${S}/${S}`],
  ['TYPE_CHARACTER', `${S}\u00e9${S}/${S}`],
  ['SUBTYPE_LENGTH', `${S}/${S.repeat(12)}`],
  ['SUBTYPE_LENGTH', `${S}/;${S}=${S}`],
  ['SUBTYPE_CHARACTER', `${S}/.${S}`],
  ['SUBTYPE_CHARACTER', `${S}/${S}\u{1F600}${S}`],
  ['SUBTYPE_CHARACTER', `${S}/${S}/${S}`],
  ['TRAILING_WHITESPACE', `${S}/${S};${S}=${S} `],
  ['SEPARATOR', `${S}/${S} ${S}`],
  ['SEPARATOR', `${S}/${S};${S}="${S}"${S}`],
  ['PARAMETER_NAME', `${S}/${S};${S}`],
  ['PARAMETER_NAME', `${S}/${S};${S} =${S}`],
  ['UNCLOSED_QUOTE', `${S}/${S};${S}="${S}`],
  ['QUOTED_PAIR', `${S}/${S};${S}="${S}\\\u0001${S}"`],
  ['QUOTED_CHARACTER', `${S}/${S};${S}="${S}\u00e9${S}"`],
  ['QUOTED_CHARACTER', `${S}/${S};${S}="${S}\ud800${S}"`],
  ['NO_VALUE', `${S}/${S};${S}=;${S}=${S}`],
  ['NO_VALUE', `${S}/${S};${S}= ${S}`],
  ['DUPLICATE_PARAMETER', `${S}/${S};${S}=1;${S}=2`],
  ['DUPLICATE_PARAMETER', `${S}/${S};${S.toLowerCase()}=${S};${S.toUpperCase()}=${S}`],
];

/** A media type, or a text, that an option refuses, with the options and the constraint. */
const CONSTRAINED: readonly (readonly [
  string,
  MediaTypeFormatOptions,
  string,
  number | undefined,
])[] = [
  ['MAX_LENGTH', {}, `${S}/${S.repeat(100)}`, 1024],
  ['MAX_LENGTH', { maxLength: 20 }, `${S}/${S}`, 20],
  ['MIN_LENGTH', { minLength: 40 }, `${S}/${S}`, 40],
  ['TYPES', { types: ['text'] }, `${S}/${S}`, undefined],
  ['SUFFIXES', { suffixes: ['json'] }, `${S}/${S}+${S}`, undefined],
];

/** Where a read finds the `/` and the subtype's end in `text`, moved by `by`. */
function parts(text: string, by = 0): [number, number] {
  const slash = text.indexOf('/');
  if (slash < 0) return [by + text.length, by + text.length];
  let end = slash + 1;
  while (end < text.length && !';\t '.includes(text.charAt(end))) end++;
  return [by + slash, by + end];
}

/** Formats that every syntax refusal is asked of too: options never change what it says. */
const PARSERS: readonly MediaTypeFormat[] = [
  mediaTypeFormat(),
  mediaTypeFormat({ maxLength: 8192 }),
  mediaTypeFormat({ types: [S], suffixes: [S] }),
];

/** A format that refuses parameters, and texts it refuses for one, the secret all about it. */
const NO_PARAMETERS = mediaTypeFormat({ maxLength: 8192, refuseParameters: true });
const PARAMETERED: readonly string[] = [
  `${S}/${S};${S}=${S}`,
  `${S}/${S} ; ${S}="${S}"`,
  `${S}/${S};${S}`,
  `${S}/${S};;"${S}`,
  `${S}/${S};${S}é${S}`,
];

describe('a refusal of a text that is no media type', () => {
  it('reaches every reason', () => {
    expect(new Set([...SYNTAX.map(([reason]) => reason), 'PARAMETER']).size).toBe(15);
  });

  it.each(PARAMETERED)('for PARAMETER says nothing of the text: %j', (text) => {
    const reads: (() => unknown)[] = [
      () => NO_PARAMETERS.read(text),
      () => NO_PARAMETERS.readString(`${S}${text}`, S.length),
      () => NO_PARAMETERS.readValue(text, () => S),
      () => NO_PARAMETERS.writeString(text),
      () =>
        NO_PARAMETERS.writeParts(
          `${S}${text}${S}`,
          S.length,
          S.length + text.length,
          ...parts(text, S.length),
        ),
    ];
    const spelled = STANDARD_MEDIA_TYPE_FORMAT.tryRead(text);
    if (spelled !== undefined) reads.push(() => NO_PARAMETERS.write(spelled));
    for (const read of reads) {
      const error = thrown(read);
      expect(error).toBeInstanceOf(MediaTypeSyntaxError);
      expect(error).toMatchObject({ reason: 'PARAMETER' });
      expect('cause' in error).toBe(false);
      expectNothingOfTheSecret(error, text);
    }
    expect(NO_PARAMETERS.isValid(text)).toBe(false);
  });

  it.each(SYNTAX)('for %s says nothing of the text: %j', (reason, text) => {
    const reads: (() => unknown)[] = [
      () => STANDARD_MEDIA_TYPE_FORMAT.read(text),
      () => STANDARD_MEDIA_TYPE_FORMAT.readString(`${S}${text}`, S.length),
      () => STANDARD_MEDIA_TYPE_FORMAT.readValue(text, () => S),
      () => STANDARD_MEDIA_TYPE_FORMAT.writeString(text),
      () =>
        STANDARD_MEDIA_TYPE_FORMAT.writeParts(
          `${S}${text}${S}`,
          S.length,
          S.length + text.length,
          ...parts(text, S.length),
        ),
      ...PARSERS.map((parser) => () => parser.read(text)),
      ...PARSERS.map((parser) => () => parser.writeString(text)),
    ];
    for (const read of reads) {
      const error = thrown(read);
      expect(error).toBeInstanceOf(MediaTypeSyntaxError);
      expect(error).toMatchObject({ reason });
      expect(Object.keys(error).sort()).toEqual(
        reason === 'NO_SLASH'
          ? ['detail', 'name', 'reason']
          : ['detail', 'index', 'name', 'reason'],
      );
      expect('cause' in error).toBe(false);
      expectNothingOfTheSecret(error, text);
    }
    expect(STANDARD_MEDIA_TYPE_FORMAT.tryRead(text)).toBeUndefined();
    expect(STANDARD_MEDIA_TYPE_FORMAT.isValid(text)).toBe(false);
  });
});

describe('a refusal by an option', () => {
  it('reaches every constraint', () => {
    expect(new Set(CONSTRAINED.map(([constraint]) => constraint)).size).toBe(4);
  });

  it.each(CONSTRAINED)(
    'for %s says nothing of the text: %j %j',
    (constraint, options, text, bound) => {
      const parser = mediaTypeFormat(options);
      const count = codePointLength(text);
      const expected = bound === undefined ? { constraint } : { constraint, bound, count };
      const reads: (() => unknown)[] = [
        () => parser.read(text),
        () => parser.readString(`${S}${text}${S}`, S.length, S.length + text.length),
        () => parser.writeString(text),
        () =>
          parser.writeParts(
            `${S}${text}`,
            S.length,
            S.length + text.length,
            ...parts(text, S.length),
          ),
      ];
      const spelled = STANDARD_MEDIA_TYPE_FORMAT.tryRead(text);
      if (spelled !== undefined && bound === undefined) reads.push(() => parser.write(spelled));
      if (Object.keys(options).length === 0)
        reads.push(() => STANDARD_MEDIA_TYPE_FORMAT.read(text));
      for (const read of reads) {
        const error = thrown(read);
        expect(error).toBeInstanceOf(MediaTypeConstraintError);
        expect(error).toMatchObject(expected);
        expect(Object.keys(error).sort()).toEqual([...Object.keys(expected), 'name'].sort());
        expect('cause' in error).toBe(false);
        expectNothingOfTheSecret(error, text);
      }
      // The count the error holds is the figure the caller's refusal is handed.
      if (bound !== undefined) {
        const counted: unknown[] = [];
        const handing = mediaTypeFormat({
          ...options,
          readRefusal: {
            ...MEDIA_TYPE_READ_REFUSAL,
            length: (_t, _f, _e, _format, _c, given) => (counted.push(given), new Error('length')),
          },
          writeRefusal: {
            ...MEDIA_TYPE_WRITE_REFUSAL,
            length: (_format, _c, given) => (counted.push(given), new Error('length')),
          },
        });
        thrown(() => handing.read(text));
        thrown(() => handing.read(`${S}${text}${S}`, S.length, S.length + text.length));
        thrown(() => handing.writeString(text));
        expect(counted).toEqual([count, count, count]);
      }
    },
  );
});

describe('a refusal of any text', () => {
  /** Texts of the secret's characters and the grammar's, the same on every run. */
  function texts(count: number): string[] {
    const alphabet = [...Array.from(`${S}/;= "\\*+-.\t`), '\u00e9', '\u{1F600}', '\ud800', S];
    let state = 7;
    const below = (bound: number): number => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return (state >>> 8) % bound;
    };
    const out: string[] = [];
    for (let n = 0; n < count; n++) {
      let text = '';
      for (let k = 1 + below(12); k > 0; k--) text += alphabet[below(alphabet.length)] ?? '';
      out.push(text);
    }
    return out;
  }

  it('says nothing of it, of a read and a write alike', () => {
    let refused = 0;
    for (const text of texts(5000)) {
      for (const parser of [...PARSERS, NO_PARAMETERS]) {
        if (parser.isValid(text)) continue;
        refused++;
        for (const error of [
          thrown(() => parser.read(text)),
          thrown(() => parser.writeString(text)),
          thrown(() => parser.read(`${S}${text}`, S.length)),
        ]) {
          expect('cause' in error).toBe(false);
          expectNothingOfTheSecret(error, text);
        }
      }
    }
    expect(refused).toBeGreaterThan(5000);
  }, 60_000);
});

describe('an error of a call that cannot be answered', () => {
  it('names nothing of what it was given, and has no cause', () => {
    const given = new String(S) as unknown as string;
    for (const read of [
      () => STANDARD_MEDIA_TYPE_FORMAT.read(given),
      () => STANDARD_MEDIA_TYPE_FORMAT.writeString(given),
      () => STANDARD_MEDIA_TYPE_FORMAT.write(given as never),
      () => STANDARD_MEDIA_TYPE_FORMAT.readValue(S, given as never),
      () => mediaTypeFormat({ types: ['text'] }).read(given),
      () => mediaTypeFormat({ types: [given] }),
    ]) {
      const error = thrown(read);
      expect(error).toBeInstanceOf(TypeError);
      expect('cause' in error).toBe(false);
      expectNothingOfTheSecret(error, S);
    }
  });
});
