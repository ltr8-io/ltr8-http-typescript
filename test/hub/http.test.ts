import { describe, expect, it } from 'vitest';

import {
  AcceptConstraintError,
  AcceptSyntaxError,
  FieldSyntaxError,
  isOwsChar,
  isTchar,
  listElementEnd,
  listElementStart,
  MediaTypeConstraintError,
  MediaTypeSyntaxError,
  type MediaTypeValue,
} from '../../src/index.js';
import {
  CallerRefusal,
  COUNTS,
  httpAdapter,
  listElementsFormat,
  ofCodePoint,
  writtenAfterRead,
  rangeIndex,
} from './http.js';
import {
  codePointLength,
  describeHubSuite,
  describeReaderProofs,
  type FormatAdapter,
  type Hub,
  hubCases,
  type HubCase,
  type Json,
  judgeCase,
  openHub,
  plantedAdapter,
  withMember,
} from './suite.js';

/**
 * ltr8-http's stated cases, judged by the shared reader through this port's adapter; the reader's
 * proofs over them; and the answers of this library planted wrong, each failing a case, with what
 * the adapter adds to the shared reader: the indexes it states in code points, the code point it
 * gives a question of one, the walk of a list, the parts a value function is handed, and the
 * weight written as digits.
 */

describeHubSuite(httpAdapter());
describeHubSuite({ ...httpAdapter(), counts: { ...COUNTS, run: COUNTS.run - 1 } }, true);
describeReaderProofs(httpAdapter(), ['octets']);

const SUITE = hubCases('ltr8-http');
const OPENED = 'directory' in SUITE ? openHub(httpAdapter(), SUITE.directory) : undefined;
const HUB: Hub | undefined = OPENED === undefined || 'faults' in OPENED ? undefined : OPENED;
const ALL: readonly HubCase[] = HUB?.suite.files.flatMap((file) => file.cases) ?? [];

/** The first case of the suite that `fits`, which the reader passes as the library answers. */
function first(fits: (c: HubCase) => boolean): HubCase {
  // A case of octets is the port's declaration's, and is not judged.
  const found = ALL.find((c) => c.octets === undefined && fits(c));
  if (found === undefined || HUB === undefined) throw new Error('the suite holds no such case');
  expect(judgeCase(HUB, found), found.id).toEqual([]);
  return found;
}

/** The case of the suite whose id is `id`, which the reader passes. */
function byId(id: string): HubCase {
  return first((c) => c.id === id);
}

type Member = (...args: unknown[]) => unknown;

/** What the reader finds in `c` where `member` of its formats answers as `planted`. */
function planted(
  c: HubCase,
  member: string,
  plant: (original: Member, caller: boolean) => Member,
): readonly string[] {
  if (HUB === undefined) return [];
  const adapter = plantedAdapter(HUB.adapter, c.format, (made, caller) =>
    withMember(made, member, (original) => plant(original, caller)),
  );
  return judgeCase({ ...HUB, adapter }, c);
}

/**
 * A member of a format with the library's refusals that throws `thrown` where the library refuses,
 * and answers as it does elsewhere; of a format with the reader's, the library's own.
 */
function refusing(
  thrown: (caught: unknown) => unknown,
): (original: Member, caller?: boolean) => Member {
  return (original, caller = false) =>
    (...args) => {
      if (caller) return original(...args);
      try {
        return original(...args);
      } catch (caught) {
        throw thrown(caught);
      }
    };
}

/** The index of the library's refusal caught, moved by `by`. */
function moved(caught: unknown, by: number): number {
  return (caught as { readonly index: number }).index + by;
}

/**
 * What the reader finds in `c` where its format is `format`, as a test plants it; never that a
 * plant of no name was called, which would fail the case for no wrong answer.
 */
function judgedWith(c: HubCase, format: ReturnType<typeof listElementsFormat>): readonly string[] {
  if (HUB === undefined) return [];
  const found = judgeCase({ ...HUB, adapter: httpAdapter(format) }, c);
  expect(found.join('; ')).not.toContain('of no name');
  return found;
}

/** What the reader finds in `c` where its format's adapter is `fa`. */
function judgedAs(c: HubCase, fa: FormatAdapter): readonly string[] {
  if (HUB === undefined) return [];
  const formats = { ...HUB.adapter.formats, [c.format]: fa };
  return judgeCase({ ...HUB, adapter: { ...HUB.adapter, formats } }, c);
}

type Walker = typeof listElementStart;

/** A planted walk's start, by the name of the function it stands for, which the recorder notes. */
function start(fn: (text: string, from?: number, to?: number) => number): Walker {
  return Object.defineProperty(fn, 'name', { value: listElementStart.name });
}

/** A planted walk's end, by the name of the function it stands for. */
function end(fn: (text: string, from?: number, to?: number) => number): Walker {
  return Object.defineProperty(fn, 'name', { value: listElementEnd.name });
}

const accepted = (c: HubCase) =>
  c.input !== undefined && c.refused === undefined && c.written !== undefined;
const ofLength = (c: HubCase) =>
  c.refused?.constraint === 'max_length' && c.refused.count !== undefined;
const PAIR = /[\u{10000}-\u{10FFFF}]/u;
/** Whether a text is of ASCII alone, one unit to each code point, controls among them. */
const ASCII = {
  test: (text: string) =>
    Array.from({ length: text.length }, (_, i) => text.charCodeAt(i) < 0x80).every(Boolean),
};

/**
 * Holds that the reader fails what it found on `phrase`, the one comparison a plant is of, and not
 * on an index at no place, which another comparison finds.
 */
function failsOn(found: readonly string[], phrase: string): void {
  const said = found.join('\n');
  expect(said).toContain(phrase);
  expect(said).not.toContain('an index at no place');
}

describe('an index as a case states it', () => {
  it('counts code points from the range’s start, and refuses one outside the range', () => {
    const given = '\u{1F600}a\u{1D400}b';
    expect(rangeIndex(given, 0, given.length, 0)).toBe(0);
    expect(rangeIndex(given, 0, given.length, 3)).toBe(2);
    expect(rangeIndex(given, 2, given.length, 5)).toBe(2);
    expect(rangeIndex(given, 2, given.length, given.length)).toBe(3);
    expect(() => rangeIndex(given, 2, given.length, 1)).toThrow(RangeError);
    expect(() => rangeIndex(given, 2, 5, 6)).toThrow(RangeError);
    // Inside a surrogate pair is no index of a case.
    expect(() => rangeIndex(given, 0, given.length, 1)).toThrow(RangeError);
  });
});

describe.skipIf(HUB === undefined)('the reader of ltr8-http, given a wrong answer', () => {
  it('fails a read refused for another reason, at another index, or of another kind', () => {
    // A text of ASCII alone, so that an index moved by one lands on a character in every form.
    const c = first(
      (o) =>
        o.format === 'media-type' &&
        o.refused?.reason === 'SEPARATOR' &&
        o.input !== undefined &&
        ASCII.test(o.input),
    );
    const index = c.refused?.index ?? 0;
    expect(index).toBeGreaterThan(0);
    const syntax = (reason: string, by: number | undefined) => (caught: unknown) =>
      new MediaTypeSyntaxError(
        reason as never,
        by === undefined ? undefined : moved(caught, by),
        'x'.repeat(moved(caught, 1)),
      );
    expect(planted(c, 'read', refusing(syntax('SEPARATOR', 0)))).toEqual([]);
    failsOn(planted(c, 'read', refusing(syntax('NO_VALUE', 0))), 'another kind or name');
    failsOn(planted(c, 'read', refusing(syntax('SEPARATOR', 1))), `the index ${String(index + 1)}`);
    failsOn(planted(c, 'read', refusing(syntax('SEPARATOR', undefined))), 'no index');
    failsOn(
      planted(
        c,
        'read',
        refusing(() => new MediaTypeConstraintError('TYPES')),
      ),
      'another kind or name',
    );
    // A syntax refusal that holds a count, where none is due.
    failsOn(
      planted(
        c,
        'read',
        refusing((caught) => Object.assign(syntax('SEPARATOR', 0)(caught), { count: 7 })),
      ),
      'a count, where the refusal holds none',
    );
    const slash = first((o) => o.format === 'media-type' && o.refused?.reason === 'NO_SLASH');
    failsOn(
      planted(
        slash,
        'read',
        refusing(() => new MediaTypeSyntaxError('NO_SLASH', 0, 'x')),
      ),
      'an index, where the refusal names no position',
    );
    const range = first(
      (o) =>
        o.format === 'accept' &&
        o.refused?.reason === 'WEIGHT' &&
        o.input !== undefined &&
        ASCII.test(o.input),
    );
    const weight = range.refused?.index ?? 0;
    expect(
      planted(
        range,
        'read',
        refusing((caught) => new AcceptSyntaxError('WEIGHT', moved(caught, 0))),
      ),
    ).toEqual([]);
    failsOn(
      planted(
        range,
        'read',
        refusing((caught) => new AcceptSyntaxError('WEIGHT', moved(caught, 1))),
      ),
      `the index ${String(weight + 1)}`,
    );
    const field = first(
      (o) =>
        o.format === 'field-value' &&
        o.refused?.reason === 'CONTROL' &&
        o.input !== undefined &&
        ASCII.test(o.input),
    );
    const at = field.refused?.index ?? 0;
    failsOn(
      planted(
        field,
        'parseFieldValue',
        refusing((caught) => new FieldSyntaxError('BEYOND_ASCII', moved(caught, 0))),
      ),
      'another kind or name',
    );
    failsOn(
      planted(
        field,
        'parseFieldValue',
        refusing((caught) => new FieldSyntaxError('CONTROL', moved(caught, 1))),
      ),
      `the index ${String(at + 1)}`,
    );
    failsOn(
      planted(
        field,
        'parseFieldValue',
        refusing((caught) =>
          Object.assign(new FieldSyntaxError('CONTROL', moved(caught, 0)), { count: 1 }),
        ),
      ),
      'a count, where the refusal holds none',
    );
  });

  it('fails a refusal for a constraint that carries an index', () => {
    const c = first(
      (o) =>
        o.format === 'media-type' && o.refused?.constraint === 'types' && o.input !== undefined,
    );
    const indexed = (caught: unknown) => Object.assign(caught as Error, { index: 0 });
    expect(
      planted(
        c,
        'read',
        refusing((caught) => caught),
      ),
    ).toEqual([]);
    failsOn(planted(c, 'read', refusing(indexed)), 'an index, where the refusal names no position');
    const field = first((o) => o.format === 'accept' && o.input !== undefined && ofLength(o));
    failsOn(
      planted(field, 'read', refusing(indexed)),
      'an index, where the refusal names no position',
    );
  });

  it('fails an index after a character beyond U+FFFF counted in UTF-16 units', () => {
    // The library's index is in UTF-16 units; an index already in code points is off by one.
    const c = first(
      (o) =>
        o.format === 'quoted-string' &&
        o.refused?.index !== undefined &&
        o.input !== undefined &&
        PAIR.test(o.input.slice(0, 4)),
    );
    // One unit less, as if the character beyond U+FFFF before it were one unit, is no index.
    expect(
      planted(
        c,
        'parseQuotedString',
        refusing((caught) => new FieldSyntaxError(c.refused?.reason as never, moved(caught, -1))),
      ),
    ).not.toEqual([]);
  });

  it('fails a refusal for a length of another count or bound, and a caller refusal of another', () => {
    const c = first((o) => o.format === 'media-type' && o.input !== undefined && ofLength(o));
    const count = c.refused?.count ?? 0;
    const option = c.options?.max_length;
    const bound = typeof option === 'number' ? option : 1024;
    const error = (b: number, n: number | undefined) => () =>
      new MediaTypeConstraintError('MAX_LENGTH', b, n);
    expect(planted(c, 'read', refusing(error(bound, count)))).toEqual([]);
    expect(planted(c, 'read', refusing(error(bound, count + 1)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(bound, undefined)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(bound + 1, count)))).not.toEqual([]);
    const field = first((o) => o.format === 'accept' && o.input !== undefined && ofLength(o));
    const n = field.refused?.count ?? 0;
    expect(
      planted(
        field,
        'read',
        refusing(() => new AcceptConstraintError('MAX_LENGTH', 1024, n + 1)),
      ),
    ).not.toEqual([]);
    const value = first((o) => o.format === 'accept' && o.value !== undefined && ofLength(o));
    const handed = (original: Member, caller: boolean): Member =>
      caller
        ? refusing(
            () =>
              new CallerRefusal({
                kind: 'constraint',
                name: 'MAX_LENGTH',
                count: (value.refused?.count ?? 0) + 1,
                caller: 'write',
              }),
          )(original)
        : original;
    expect(planted(value, 'write', handed)).not.toEqual([]);
  });

  /**
   * Holds that the reader fails a write of `c`, by `member`, refused with a message that holds
   * any one of `given`, text a caller gave of the value, and passes one that holds the value's
   * fixed words alone.
   */
  function holdsCallerText(c: HubCase, member: string, given: readonly string[]): void {
    const saying = (words: string) =>
      refusing((caught) => Object.assign(caught as Error, { message: `refused: ${words}` }));
    // The fixed words of the value's shape are no text a caller gave.
    expect(
      planted(c, member, saying('the parameters of a subtype, its type and weight')),
      c.id,
    ).toEqual([]);
    for (const text of given) {
      expect(JSON.stringify(c.value ?? c.accepted ?? null), c.id).toContain(JSON.stringify(text));
      failsOn(planted(c, member, saying(text)), 'message holds a string of the value');
    }
  }

  /** The first refused case of `format` whose value holds each of `texts` as a string. */
  function refusedValue(format: string, texts: readonly string[], more = (_: HubCase) => true) {
    return first(
      (o) =>
        o.format === format &&
        o.refused !== undefined &&
        o.value !== undefined &&
        texts.every((text) => JSON.stringify(o.value).includes(JSON.stringify(text))) &&
        more(o),
    );
  }

  const PARAMETER_VALUE = 'dddddd';

  it('fails a write refused with a message that holds text of the value a caller gave', () => {
    // A media type's parameter's name, a key of the value, and its subtype.
    holdsCallerText(
      refusedValue(
        'media-type',
        ['charset', 'html'],
        (o) => o.refused?.constraint === 'allow_parameters',
      ),
      'write',
      ['charset', 'html'],
    );
    // Its suffix, type and subtype, of a case whose options name none of them.
    holdsCallerText(
      refusedValue(
        'media-type',
        ['xml', 'a+xml', 'application'],
        (o) => !JSON.stringify(o.options ?? {}).includes('xml'),
      ),
      'write',
      ['xml', 'a+xml', 'application'],
    );
    // A range's subtype, and a parameter's value, of a range written alone and of an `Accept`
    // field's member. The suite's refused values of a range and of a field hold no type and no
    // parameter's name of three code points or more, which is what the reader holds, so neither
    // is planted; nor does any of them read again, and the refused writes of their accepted
    // cases, the spellings out of bounds, hold no string of three code points.
    holdsCallerText(refusedValue('media-range', ['bbbb']), 'writeMediaRange', ['bbbb']);
    holdsCallerText(refusedValue('media-range', [PARAMETER_VALUE]), 'writeMediaRange', [
      PARAMETER_VALUE,
    ]);
    holdsCallerText(refusedValue('accept', ['bbbb']), 'write', ['bbbb']);
    holdsCallerText(refusedValue('accept', [PARAMETER_VALUE]), 'write', [PARAMETER_VALUE]);
  });

  // A write again, of the value a text refused for a constraint on the value reads to: its case
  // holds no `value` or `accepted`, and the reader hands valueTexts the value read again. Only a
  // media type reads again; a range's and a field's constraints are on the text, so ignoring the
  // value handed, for the case's, changes nothing for those at the pin.
  it('fails a write again refused with a message that holds text of the value read', () => {
    const c = first(
      (o) =>
        o.format === 'media-type' &&
        o.refused?.constraint === 'allow_parameters' &&
        o.value === undefined &&
        o.input === 'text/html;charset=utf-8',
    );
    const saying = (words: string) =>
      refusing((caught) => Object.assign(caught as Error, { message: `refused: ${words}` }));
    expect(planted(c, 'write', saying('the parameters of a subtype'))).toEqual([]);
    for (const text of ['text', 'html', 'charset', 'utf-8']) {
      failsOn(planted(c, 'write', saying(text)), 'message holds a string of the value');
    }
  });

  it('fails a write of the text as given of an accept-text case, and its check, each alone', () => {
    // An input no case of `accept` has: `accept-text` alone asks the write of a text of it.
    const c = byId('choice-accept-text.spelling.18');
    expect(planted(c, 'writeString', () => (text) => `${String(text)} `)).not.toEqual([]);
    expect(planted(c, 'isWritableString', () => () => false)).not.toEqual([]);
  });

  it('fails a value read, a text written and a check, each of one entry point alone', () => {
    const c = first((o) => o.format === 'media-type' && accepted(o));
    expect(planted(c, 'readString', () => () => 'a/b')).not.toEqual([]);
    expect(planted(c, 'writeParts', () => () => 'a/b')).not.toEqual([]);
    expect(planted(c, 'isWritableParts', () => () => false)).not.toEqual([]);
    expect(planted(c, 'writeString', () => (text) => `${String(text)};a=b`)).not.toEqual([]);
    const range = first((o) => o.format === 'media-range' && accepted(o));
    expect(
      planted(
        range,
        'writeMediaRange',
        (original) =>
          (...args) =>
            `${String(original(...args))};q=0`,
      ),
    ).not.toEqual([]);
  });

  it('fails a value function handed the parts where a read does not find them', () => {
    const c = first(
      (o) => o.format === 'media-type' && accepted(o) && (o.input ?? '').includes(';'),
    );
    const moved =
      (by: number, end: number) =>
      (original: Member): Member =>
      (...args) => {
        const value = args[1] as MediaTypeValue<unknown>;
        const shifted: MediaTypeValue<unknown> = (text, from, to, slash, subtypeEnd) =>
          value(text, from, to, slash + by, subtypeEnd + end);
        return original(args[0], shifted, ...args.slice(2));
      };
    expect(planted(c, 'readValue', moved(0, 0))).toEqual([]);
    expect(planted(c, 'readValue', moved(1, 0))).not.toEqual([]);
    expect(planted(c, 'readValue', moved(0, 1))).not.toEqual([]);
    expect(planted(c, 'tryReadValue', moved(0, -1))).not.toEqual([]);
  });

  it('fails a write by parts given the canonical text but not as a range of a larger one', () => {
    const c = first((o) => o.format === 'media-type' && accepted(o));
    // Reading from the larger text's start writes what stands before the range.
    expect(
      planted(
        c,
        'writeParts',
        (original) =>
          (...args) =>
            original(args[0], 0, ...args.slice(2)),
      ),
    ).not.toEqual([]);
  });

  it('fails a question of one code point given less of it than the code point', () => {
    // Above U+FFFF and U+00FF stand code points whose low 16 or 8 bits, or whose offset as a tag,
    // are a `tchar` or whitespace. The adapter's format of a question of one code point, built
    // over the library's function judging those bits alone, fails a case: so the adapter gives
    // the code point, not a unit of it.
    const plants = [
      ['tchar', isTchar, 0xffff, 0x10000],
      ['tchar', isTchar, 0xff, 0x100],
      ['tchar', isTchar, 0xffff, 0xe0000],
      ['ows-char', isOwsChar, 0xffff, 0x10000],
      ['ows-char', isOwsChar, 0xffff, 0xe0000],
    ] as const;
    for (const [format, library, bits, above] of plants) {
      const c = first(
        (o) =>
          o.format === format &&
          o.accepted === false &&
          (o.input?.codePointAt(0) ?? 0) >= above &&
          library((o.input?.codePointAt(0) ?? 0) & bits),
      );
      const planted = Object.defineProperty((at: number) => library(at & bits), 'name', {
        value: library.name,
      });
      // The plant is no export of the package, which the reader also finds; it fails on its
      // answer as well, the case's code point being of neither.
      expect(judgedAs(c, ofCodePoint(planted)).join('\n'), c.id).toContain(
        'answered true, expected false',
      );
      expect(judgedAs(c, ofCodePoint(library)), c.id).toEqual([]);
    }
  });

  it('fails an index of a run in UTF-16 units, or from the range’s start', () => {
    const c = first(
      (o) =>
        o.format === 'token-start' &&
        typeof o.accepted === 'number' &&
        o.accepted > 0 &&
        PAIR.test((o.input ?? '').slice(0, 2)),
    );
    // The adapter's conversion is what makes the library's answer the case's: the port's index,
    // read as code points or as units from the range's start, is no answer of the case.
    const units =
      (original: Member): Member =>
      (text, from, to) => {
        const given = text as string;
        const start = (from as number | undefined) ?? 0;
        const answer = original(given, from, to) as number;
        return answer + (given.slice(start).length - codePointLength(given.slice(start)));
      };
    expect(planted(c, 'tokenStart', units)).not.toEqual([]);
    const start = first(
      (o) => o.format === 'ows-start' && typeof o.accepted === 'number' && o.accepted > 0,
    );
    expect(
      planted(
        start,
        'owsStart',
        (original) =>
          (...args) =>
            (original(...args) as number) + 1,
      ),
    ).not.toEqual([]);
  });

  it('fails a weight written otherwise than as its digits', () => {
    const c = first((o) => o.format === 'accept-weight' && o.written === '500');
    expect(planted(c, 'acceptWeight', () => () => 500)).not.toEqual([]);
    expect(planted(c, 'acceptWeight', () => () => '0.5')).not.toEqual([]);
    expect(planted(c, 'acceptWeight', () => () => '0500')).not.toEqual([]);
  });

  it('fails a value the writer cannot write, written or refused for another reason', () => {
    const c = first(
      (o) => o.format === 'token-or-quoted-string' && o.refused?.reason === 'QUOTED_CHARACTER',
    );
    expect(planted(c, 'tokenOrQuotedString', () => () => '""')).not.toEqual([]);
    expect(
      planted(
        c,
        'tokenOrQuotedString',
        refusing(() => new FieldSyntaxError('QUOTED_PAIR', 0)),
      ),
    ).not.toEqual([]);
    // The writer's refusal is the port's refusal for a value it cannot write, of no other class.
    expect(
      planted(
        c,
        'tokenOrQuotedString',
        refusing(() => new MediaTypeSyntaxError('QUOTED_CHARACTER', 0, '')),
      ),
    ).not.toEqual([]);
    const written = first((o) => o.format === 'token-or-quoted-string' && o.written === '""');
    expect(
      planted(
        written,
        'tokenOrQuotedString',
        refusing(() => new FieldSyntaxError('QUOTED_CHARACTER', 0)),
      ),
    ).toEqual([]);
    expect(planted(written, 'tokenOrQuotedString', () => () => '')).not.toEqual([]);
  });

  it('fails each of the spellings out of bounds where the write of the value read is not refused', () => {
    for (const id of [
      'choice-length-limit.spelling.2',
      'choice-length-limit.spelling.3',
      'choice-length-limit.spelling.5',
      'choice-length-limit.spelling.6',
      'choice-accept-length.default.9',
      'choice-accept-length.spelling.2',
      'choice-accept-length.spelling.3',
      'choice-accept-length.spelling.5',
      'choice-accept-length.spelling.6',
      'choice-accept-length.spelling.9',
      'choice-accept-length.spelling.11',
      'choice-accept-length.spelling.12',
      'choice-accept-length.spelling.14',
    ]) {
      const c = byId(id);
      const member = c.format === 'media-range' ? 'writeMediaRange' : 'write';
      const wide =
        (original: Member): Member =>
        (value) => {
          try {
            return original(value);
          } catch {
            return 'written';
          }
        };
      expect(planted(c, member, wide), id).not.toEqual([]);
    }
  });
});

describe.skipIf(HUB === undefined)('the walk of a list', () => {
  const c = () =>
    first(
      (o) => o.format === 'list-elements' && Array.isArray(o.accepted) && o.accepted.length >= 2,
    );
  const empty = () =>
    first(
      (o) =>
        o.format === 'list-elements' &&
        Array.isArray(o.accepted) &&
        o.accepted.length === 0 &&
        o.input !== '',
    );
  const beyond = () =>
    first(
      (o) =>
        o.format === 'list-elements' &&
        Array.isArray(o.accepted) &&
        o.accepted.length > 1 &&
        PAIR.test(o.input ?? ''),
    );
  const trailing = () =>
    first(
      (o) =>
        o.format === 'list-elements' &&
        Array.isArray(o.accepted) &&
        o.accepted.length > 0 &&
        /[ \t]$/u.test(o.input ?? ''),
    );

  it('fails an element begun or ended elsewhere', () => {
    expect(
      judgedWith(
        c(),
        listElementsFormat(
          start((t, f, e) => listElementStart(t, f, e) + 1),
          listElementEnd,
        ),
      ),
    ).not.toEqual([]);
    expect(
      judgedWith(
        c(),
        listElementsFormat(
          listElementStart,
          end((t, f, e) => Math.max(listElementEnd(t, f, e) - 1, (f ?? 0) + 1)),
        ),
      ),
    ).not.toEqual([]);
    // Run past the range's end, whitespace that ends the list is beside the comma after it.
    expect(
      judgedWith(
        trailing(),
        listElementsFormat(
          start((t, f) => listElementStart(t, f)),
          end((t, f) => listElementEnd(t, f)),
        ),
      ),
    ).not.toEqual([]);
    // From the larger text's start, the element before the range is found.
    expect(
      judgedWith(
        empty(),
        listElementsFormat(
          start((t, _f, e) => listElementStart(t, 0, e)),
          listElementEnd,
        ),
      ),
    ).not.toEqual([]);
  });

  it('fails an element counted in UTF-16 units after a character beyond U+FFFF', () => {
    // Each end in code points, where the walk asks UTF-16 units: one unit less a pair before it.
    const pairs = (t: string, n: number) => codePointLength(t.slice(0, n)) - n;
    expect(
      judgedWith(
        beyond(),
        listElementsFormat(
          listElementStart,
          end((t, f, e) => {
            const at = listElementEnd(t, f, e);
            return at + pairs(t, at);
          }),
        ),
      ),
    ).not.toEqual([]);
  });

  it('ends whatever the library answers, and fails the case by name', () => {
    // A start before the last end, an end not past its start, and an end past the range.
    const plants = [
      listElementsFormat(
        start((_t, f) => Math.max((f ?? 0) - 1, 0)),
        listElementEnd,
      ),
      listElementsFormat(
        listElementStart,
        end((_t, f) => f ?? 0),
      ),
      listElementsFormat(
        listElementStart,
        end((t) => t.length + 1),
      ),
    ];
    for (const plant of plants) {
      const found = judgedWith(c(), plant);
      expect(found.join('; ')).toMatch(
        /listElementStart and listElementEnd\(string\) answered a walk that threw/u,
      );
    }
  });
});

describe('the text a caller gave of a value', () => {
  // The suite reaches less of valueTexts than it states: no refused write of a range or of an
  // `Accept` field holds a type or a parameter's name of three code points or more, and neither
  // format reads again, so the value the reader hands is the case's. So ignoring the value handed
  // is equivalent at the pin for `media-range` and `accept`, through the suite; this test holds
  // each format's valueTexts to every kind of text, and to the value handed, not the case's.
  const range = {
    type: 'text',
    subtype: 'vnd.a+json',
    parameters: { charset: 'utf-8', level: 'one' },
    weight: 500,
  };
  const of = (format: string) => {
    const texts = httpAdapter().formats[format]?.valueTexts;
    if (texts === undefined) throw new Error(`${format} states no valueTexts`);
    // The case holds another value, and the reader hands this one.
    return (value: Json) => texts({ id: 'x', format, value: { type: 'a' } }, value);
  };

  it('names the type, the subtype, the suffix, and each parameter’s name and value', () => {
    expect(
      of('media-type')({ ...range, weight: undefined, suffix: 'json' } as never),
    ).toStrictEqual(['text', 'vnd.a+json', 'json', 'charset', 'utf-8', 'level', 'one']);
    expect(of('media-range')(range)).toStrictEqual([
      'text',
      'vnd.a+json',
      'charset',
      'utf-8',
      'level',
      'one',
    ]);
    expect(
      of('accept')([range, { ...range, type: 'image', parameters: { q2: 'x' } }]),
    ).toStrictEqual([
      'text',
      'vnd.a+json',
      'charset',
      'utf-8',
      'level',
      'one',
      'image',
      'vnd.a+json',
      'q2',
      'x',
    ]);
  });
});

describe('accept-text asked by the write of the value read', () => {
  it('answers what the format writes of what it read, and the check of that write', () => {
    const read = { ranges: [] };
    const asked: unknown[][] = [];
    const format = {
      read: (...args: unknown[]) => (asked.push(['read', ...args]), read),
      tryRead: (...args: unknown[]) => (
        asked.push(['tryRead', ...args]),
        args[0] === '' ? undefined : read
      ),
      write: (value: unknown) => (asked.push(['write', value]), 'written'),
      isWritable: (value: unknown) => (asked.push(['isWritable', value]), value === read),
    };
    const composite = writtenAfterRead(format) as {
      read: (text: string, from?: number, to?: number) => unknown;
      tryRead: (text: string, from?: number, to?: number) => unknown;
      isWritable: (text: string, from?: number, to?: number) => unknown;
    };
    expect(composite.read('a/b', 1, 2)).toBe('written');
    expect(composite.tryRead('a/b')).toBe('written');
    expect(composite.tryRead('')).toBeUndefined();
    expect(composite.isWritable('a/b')).toBe(true);
    expect(composite.isWritable('')).toBe(false);
    expect(asked).toStrictEqual([
      ['read', 'a/b', 1, 2],
      ['write', read],
      ['tryRead', 'a/b', undefined, undefined],
      ['write', read],
      ['tryRead', '', undefined, undefined],
      ['tryRead', 'a/b', undefined, undefined],
      ['isWritable', read],
      ['tryRead', '', undefined, undefined],
    ]);
  });
});

describe('the refusals the adapter reads', () => {
  it('pass on every figure an error holds, of each kind, where none is due too', () => {
    const adapter = httpAdapter();
    const errors: readonly (readonly [string, () => Error])[] = [
      ['media-type', () => new MediaTypeSyntaxError('NO_VALUE', 1, 'x;')],
      ['media-type', () => new MediaTypeConstraintError('MAX_LENGTH', 5, 6)],
      ['media-range', () => new AcceptSyntaxError('WEIGHT', 2)],
      ['accept', () => new AcceptConstraintError('MAX_LENGTH', 1024, 1025)],
      ['quoted-string', () => new FieldSyntaxError('CONTROL', 3)],
      ['field-value', () => new FieldSyntaxError('CONTROL', 3)],
      ['token-or-quoted-string', () => new FieldSyntaxError('QUOTED_CHARACTER', 3)],
    ];
    for (const [format, made] of errors) {
      const error = made();
      const refusal = adapter.formats[format]?.refusal(error);
      expect(refusal, `${error.name} of ${format}`).toBeDefined();
      for (const key of ['index', 'count', 'bound'] as const) {
        expect(refusal?.[key], `${error.name}'s ${key}`).toBe(Reflect.get(error, key));
      }
      // A figure no refusal of the kind holds is passed on as well, for the reader to fail.
      const stray = Object.assign(made(), { index: 9, count: 8 });
      expect(adapter.formats[format]?.refusal(stray), `${error.name} of ${format}`).toMatchObject({
        index: 9,
        count: 8,
      });
    }
  });
});
