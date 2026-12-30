import { describe, expect, it } from 'vitest';
import { codePointLength } from '@ltr8/unicode-units';
import {
  MEDIA_TYPE_READ_REFUSAL,
  MediaTypeConstraintError,
  mediaTypeFormat,
  MediaTypeSyntaxError,
  STANDARD_MEDIA_TYPE_FORMAT,
  type MediaTypeFormat,
  type MediaTypeReadRefusal,
} from '../src/index.js';
import { refusalOf, violationOf, type Refused } from './support.js';
import { ADMITTED, MEDIA_TYPES, REFUSED } from './corpus.js';

/**
 * A read's refusal is handed what the library's error states: the same reason and index, or the
 * same constraint and bound, with the very text the read was given and its range, and nothing
 * where the text is read.
 */

/** One call of a refusal: its method and what it was handed. */
type Call = readonly [string, ...unknown[]];

/** A refusal that keeps what each method was handed, and answers a plain error. */
function recording(calls: Call[]): MediaTypeReadRefusal {
  return {
    syntax: (...args) => {
      calls.push(['syntax', ...args]);
      return new Error('syntax');
    },
    length: (...args) => {
      calls.push(['length', ...args]);
      return new Error('length');
    },
    constraint: (...args) => {
      calls.push(['constraint', ...args]);
      return new Error('constraint');
    },
  };
}

/** Where the subtype that begins at `from` ends: at a `;`, a space, a tab or `to`. */
function subtypeEndOf(text: string, from: number, to: number): number {
  let i = from;
  while (i < to && !';\t '.includes(text.charAt(i))) i++;
  return i;
}

/** What the library's error states, as the arguments a refusal is handed after the format. */
function stated(refused: Refused, text: string, from: number, to: number): Call {
  if ('reason' in refused) return ['syntax', refused.reason, refused.index];
  if (refused.bound !== undefined) {
    return ['length', refused.constraint, codePointLength(text, from, to), refused.bound];
  }
  const slash = text.indexOf('/', from);
  return ['constraint', refused.constraint, slash, subtypeEndOf(text, slash + 1, to)];
}

/** The text as a failure names it: printable ASCII, every other unit escaped. */
function shown(text: string): string {
  return JSON.stringify(text).replace(
    /[^\x20-\x7e]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/**
 * What a drawn text is changed by: the grammar's own characters, and characters beyond ASCII,
 * one of two UTF-16 units and the halves of a pair on their own.
 */
const CHANGES: readonly string[] = [
  ...Array.from('aZ09/;= \t"\\*+-.!#%xjsontml'),
  '\u0001',
  '\u007f',
  '\u00e9',
  '\u2028',
  '\u{1f600}',
  '\ud83d',
  '\ude00',
];

/**
 * The tables' texts, each as it is and changed by one to three characters added, replaced or
 * removed, the same on every run for one seed: some are media types, and the others are refused
 * each in its own way.
 */
function texts(seed: number, count: number): string[] {
  const seeds = [
    ...MEDIA_TYPES,
    ...ADMITTED,
    ...REFUSED.map(([text]) => text),
    'a/b;x=1;y=2;z=3;X=4',
    'Application/LD+YAML',
    'text/plain; A=b',
    'image/png;a="b\\"c";d=e',
  ];
  let state = seed;
  const below = (bound: number): number => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >>> 8) % bound;
  };
  const out = [...seeds];
  while (out.length < count) {
    let text = seeds[below(seeds.length)] ?? '';
    for (let n = 1 + below(3); n > 0; n--) {
      const change = CHANGES[below(CHANGES.length)] ?? '';
      const at = text.length === 0 ? 0 : below(text.length + 1);
      const how = below(3);
      if (how === 0) {
        text = text.slice(0, at) + change + text.slice(at);
      } else if (how === 1) {
        text = text.slice(0, at) + change + text.slice(at + 1);
      } else {
        text = text.slice(0, at) + text.slice(at + 1);
      }
    }
    out.push(text);
  }
  return out;
}

describe("a read's refusal", () => {
  const FORMATS: readonly MediaTypeFormat[] = [
    mediaTypeFormat(),
    mediaTypeFormat({ refuseParameters: true }),
    mediaTypeFormat({ types: ['text', 'image'] }),
    mediaTypeFormat({ suffixes: ['json'] }),
    mediaTypeFormat({ suffixes: ['xml', 'JSON'] }),
    mediaTypeFormat({ refuseParameters: true, types: ['Application'], suffixes: ['json'] }),
    mediaTypeFormat({ types: ['a', 'x'], suffixes: ['b', 'html'] }),
    mediaTypeFormat({ minLength: 9, maxLength: 20 }),
  ];

  it("is handed what the library's error states, with the text and the range, and only on a refusal", () => {
    const reasons = new Set<string>();
    const constraints = new Set<string>();
    let read = 0;
    const calls: Call[] = [];
    const OWN = new Map(
      FORMATS.map((format) => [
        format,
        mediaTypeFormat({ ...format.options, readRefusal: recording(calls) }),
      ]),
    );
    for (const text of texts(3, 3000)) {
      for (const format of FORMATS) {
        const named = `${JSON.stringify(format.options)} ${shown(text)}`;
        calls.length = 0;
        const own = OWN.get(format) ?? format;
        const refused = refusalOf(format, text);
        let thrown: unknown;
        try {
          own.read(text);
        } catch (error) {
          thrown = error;
        }
        expect(refused === undefined, named).toBe(format.isValid(text));
        expect(refused === undefined, named).toBe(format.tryRead(text) !== undefined);
        expect(own.isValid(text), named).toBe(format.isValid(text));
        expect(own.tryRead(text), named).toStrictEqual(format.tryRead(text));
        if (refused === undefined) {
          read++;
          expect(calls, named).toHaveLength(0);
          continue;
        }
        expect(calls, named).toHaveLength(1);
        const [call] = calls;
        if (call === undefined) continue;
        const [method, handed, from, to, by, ...why] = call;
        // The very text the read was given, its range, and the format whose read refused.
        expect(handed, named).toBe(text);
        expect([from, to], named).toEqual([0, text.length]);
        expect(by, named).toBe(own);
        expect([method, ...why], named).toStrictEqual(stated(refused, text, 0, text.length));
        expect((thrown as Error).message, named).toBe(method);
        if ('reason' in refused) reasons.add(refused.reason);
        else constraints.add(refused.constraint);
        if ('constraint' in refused && refused.bound === undefined) {
          const spelled = STANDARD_MEDIA_TYPE_FORMAT.tryRead(text);
          expect(spelled, named).toBeDefined();
          if (spelled !== undefined)
            expect(violationOf(format, spelled), named).toBe(refused.constraint);
        }
      }
    }
    expect([...constraints].sort()).toEqual(['MAX_LENGTH', 'MIN_LENGTH', 'SUFFIXES', 'TYPES']);
    expect(reasons.size).toBe(15);
    expect(read).toBeGreaterThan(1000);
  }, 60_000);

  it('is handed a range of a larger text as indexes into that text', () => {
    for (const text of texts(5, 1500)) {
      const larger = `\u{1f600}x${text};`;
      const calls: Call[] = [];
      const own = mediaTypeFormat({ readRefusal: recording(calls) });
      const refused = refusalOf(STANDARD_MEDIA_TYPE_FORMAT, text);
      expect(own.isValid(larger, 3, 3 + text.length), shown(text)).toBe(refused === undefined);
      try {
        own.read(larger, 3, 3 + text.length);
      } catch {
        // The refusal is what is judged.
      }
      if (refused === undefined) {
        expect(calls, shown(text)).toHaveLength(0);
        continue;
      }
      const [method, handed, from, to, , ...why] = calls[0] ?? [];
      expect(handed, shown(text)).toBe(larger);
      expect([from, to], shown(text)).toEqual([3, 3 + text.length]);
      const expected = stated(refused, text, 0, text.length);
      // A syntax index and the constraint's positions move by the range's start; a length does not.
      const moved =
        expected[0] === 'syntax'
          ? [
              expected[0],
              expected[1],
              expected[2] === undefined ? undefined : (expected[2] as number) + 3,
            ]
          : expected[0] === 'constraint'
            ? [expected[0], expected[1], (expected[2] as number) + 3, (expected[3] as number) + 3]
            : expected;
      expect([method, ...why], shown(text)).toStrictEqual(moved);
    }
  });

  it('answers the reason, the index and the detail of each text of the table', () => {
    for (const [text, reason, index] of REFUSED) {
      const answered = refusalOf(STANDARD_MEDIA_TYPE_FORMAT, text);
      expect(
        answered !== undefined && 'reason' in answered
          ? [answered.reason, answered.index]
          : answered,
        shown(text),
      ).toEqual([reason, index]);
      expect(
        answered !== undefined && 'detail' in answered ? answered.detail : undefined,
        shown(text),
      ).toBe(new MediaTypeSyntaxError(reason, index, text).detail);
    }
  });

  it('has an index only where the reason names a position', () => {
    const none = refusalOf(STANDARD_MEDIA_TYPE_FORMAT, 'texthtml');
    expect(none).toStrictEqual({
      reason: 'NO_SLASH',
      detail: "has no '/', and a media type is a type and a subtype",
    });
    expect(refusalOf(STANDARD_MEDIA_TYPE_FORMAT, 'text/*')).toStrictEqual({
      reason: 'MEDIA_RANGE',
      index: 5,
      detail: "is a media range, Accept's pattern over media types, with a wildcard at index 5",
    });
    for (const text of texts(2, 4000)) {
      const answered = refusalOf(STANDARD_MEDIA_TYPE_FORMAT, text);
      if (answered === undefined || !('reason' in answered)) continue;
      expect('index' in answered, shown(text)).toBe(answered.reason !== 'NO_SLASH');
      if ('index' in answered) expect(typeof answered.index, shown(text)).toBe('number');
    }
  });

  it('counts an index in UTF-16 units', () => {
    // The star follows a type of one character, which is two units.
    expect(refusalOf(STANDARD_MEDIA_TYPE_FORMAT, '\u{1f600}/*')).toMatchObject({ index: 3 });
    expect(refusalOf(STANDARD_MEDIA_TYPE_FORMAT, `text/${'y'.repeat(126)}\u{1f600}`)).toMatchObject(
      { index: 131 },
    );
  });

  it('names the option alone where the text is a media type', () => {
    const refused = refusalOf(mediaTypeFormat({ types: ['image'] }), 'Text/HTML; Charset="UTF-8"');
    expect(refused).toStrictEqual({ constraint: 'TYPES' });
  });

  it('names the first option broken, in the order parameters, type, suffix', () => {
    const format = mediaTypeFormat({ refuseParameters: true, types: ['text'], suffixes: ['xml'] });
    const constraint = (text: string): unknown => {
      const refused = refusalOf(format, text);
      return refused === undefined
        ? refused
        : 'constraint' in refused
          ? refused.constraint
          : refused.reason;
    };
    expect(constraint('image/png;a=b')).toBe('PARAMETER');
    expect(constraint('image/png')).toBe('TYPES');
    expect(constraint('text/html')).toBe('SUFFIXES');
    expect(constraint('text/xml')).toBeUndefined();
  });

  it('refuses a text that is no media type as such, whatever the options', () => {
    const format = mediaTypeFormat({ types: ['image'] });
    expect(refusalOf(format, 'text/html;a=')).toStrictEqual({
      reason: 'NO_VALUE',
      index: 12,
      detail: 'has a parameter with no value at index 12',
    });
    // Under refuseParameters the parameter is refused before its own fault is met.
    expect(
      refusalOf(mediaTypeFormat({ refuseParameters: true, types: ['image'] }), 'text/html;a='),
    ).toStrictEqual({
      reason: 'PARAMETER',
      index: 10,
      detail: 'has a parameter at index 10, and the format refuses parameters',
    });
    expect(refusalOf(format, 'texthtml')).toStrictEqual(
      refusalOf(STANDARD_MEDIA_TYPE_FORMAT, 'texthtml'),
    );
  });

  it("is the library's own where a caller spreads it and replaces one method", () => {
    const format = mediaTypeFormat({
      types: ['text'],
      readRefusal: { ...MEDIA_TYPE_READ_REFUSAL, constraint: () => new TypeError('mine') },
    });
    expect(() => format.read('texthtml')).toThrow(MediaTypeSyntaxError);
    expect(() => format.read('image/png')).toThrow(new TypeError('mine'));
    expect(() =>
      mediaTypeFormat({ maxLength: 3, readRefusal: { ...MEDIA_TYPE_READ_REFUSAL } }).read('a/bc'),
    ).toThrow(MediaTypeConstraintError);
  });

  it('is never called by a quiet read or a check', () => {
    const calls: Call[] = [];
    const format = mediaTypeFormat({ types: ['text'], readRefusal: recording(calls) });
    for (const text of texts(6, 2000)) {
      format.tryRead(text);
      format.isValid(text);
      format.tryReadString(text);
      format.tryReadValue(text, () => 1);
    }
    expect(calls).toHaveLength(0);
  });

  it('throws a TypeError for what is no text, before any refusal', () => {
    const calls: Call[] = [];
    const format = mediaTypeFormat({ types: ['text'], readRefusal: recording(calls) });
    for (const value of [undefined, null, 42, {}, ['text/html'], new String('text/html')]) {
      expect(() => format.read(value as string)).toThrow(TypeError);
      expect(() => format.readString(value as string)).toThrow(TypeError);
      expect(format.tryRead(value as string)).toBeUndefined();
      expect(format.isValid(value as string)).toBe(false);
    }
    expect(calls).toHaveLength(0);
  });
});

describe('ADMITTED and MEDIA_TYPES', () => {
  it('are read by the standard format', () => {
    for (const text of [...ADMITTED, ...MEDIA_TYPES]) {
      expect(refusalOf(STANDARD_MEDIA_TYPE_FORMAT, text), shown(text)).toBeUndefined();
    }
  });
});
