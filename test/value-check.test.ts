import { describe, expect, it } from 'vitest';
import {
  acceptFormat,
  acceptsEqual,
  mediaRangesEqual,
  mediaTypeFormat,
  mediaTypesEqual,
  type Accept,
  type MediaRange,
  type MediaType,
} from '../src/index.js';

/**
 * The check a write makes of a value: it admits a value of a media type's, a media range's or an
 * `Accept`'s shape and grammar, wherever the object came from, and every value it admits writes a
 * text that the format's read reads back to an equal value. Records are drawn from parts each
 * marked good or bad, so that the test knows each record's verdict without asking the library.
 */

const WIDE = mediaTypeFormat({ maxLength: 8192 });
const WIDE_ACCEPT = acceptFormat({ maxLength: 8192 });

type Part = readonly [unknown, boolean];

const NAMES: readonly Part[] = [
  ['text', true],
  ['vnd.a-b+json', true],
  ['x'.repeat(127), true],
  ['a0!#$&-^_.+', true],
  ['Text', false],
  ['x'.repeat(128), false],
  ['', false],
  ['-a', false],
  ['a b', false],
  ['a/b', false],
  ['*', false],
  ['\u00e9', false],
  ['\u{1f600}', false],
  [1, false],
  [undefined, false],
];

const PARAMETER_NAMES: readonly Part[] = [
  ['a', true],
  ['charset', true],
  ['q', true],
  ["!#$%&'*+-.^_`|~0z", true],
  ['A', false],
  ['', false],
  ['a b', false],
  ['a=', false],
  ['a;', false],
  ['\u00e9', false],
  [2, false],
];

const VALUES: readonly Part[] = [
  ['', true],
  ['x', true],
  ['a b', true],
  ['"', true],
  ['\\', true],
  ['\t', true],
  ['a;b=c, d', true],
  ['UTF-8', true],
  ['\u00e9', false],
  ['\u0001', false],
  ['\u007f', false],
  ['\r\n', false],
  ['\ud800', false],
  ['\u{1f600}', false],
  [null, false],
];

const WEIGHTS: readonly Part[] = [
  [0, true],
  [1, true],
  [500, true],
  [999, true],
  [1000, true],
  [1001, false],
  [-1, false],
  [0.5, false],
  [Number.NaN, false],
  ['1000', false],
  [undefined, false],
];

let state = 20261227;
function below(bound: number): number {
  state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
  return (state >>> 8) % bound;
}
function pick(parts: readonly Part[]): Part {
  return parts[below(parts.length)] ?? [undefined, false];
}
/** Mostly good parts, so that both verdicts are common. */
function drawn(parts: readonly Part[]): Part {
  const good = parts.filter(([, ok]) => ok);
  return below(4) === 0 ? pick(parts) : pick(good);
}

/** Parameters, and whether a read makes them: names in order, none twice, `charset` in lower case. */
function parametersDrawn(range: boolean): [unknown, boolean] {
  const out: { name: unknown; value: unknown }[] = [];
  let ok = true;
  for (let n = below(4); n > 0; n--) {
    const [name, nameOk] = drawn(PARAMETER_NAMES);
    const [value, valueOk] = drawn(VALUES);
    out.push({ name, value });
    ok &&= nameOk && valueOk;
    if (name === 'charset' && typeof value === 'string' && value.toLowerCase() !== value)
      ok = false;
    if (range && name === 'q') ok = false;
  }
  if (below(3) !== 0) out.sort((a, b) => (String(a.name) < String(b.name) ? -1 : 1));
  for (let i = 1; i < out.length; i++) {
    if (!(String(out[i - 1]?.name) < String(out[i]?.name))) ok = false;
  }
  return [out, ok];
}

function mediaTypeDrawn(): [unknown, boolean] {
  const [type, typeOk] = drawn(NAMES);
  const [subtype, subtypeOk] = drawn(NAMES);
  const [parameters, parametersOk] = parametersDrawn(false);
  return [{ type, subtype, parameters }, typeOk && subtypeOk && parametersOk];
}

function rangeDrawn(): [unknown, boolean] {
  const star = below(5);
  const [type, typeOk] = star === 0 ? ['*', true] : drawn(NAMES);
  const [subtype, subtypeOk] = star <= 1 ? ['*', true] : drawn(NAMES);
  const [parameters, parametersOk] = parametersDrawn(true);
  const [weight, weightOk] = drawn(WEIGHTS);
  // A `*` is no name, but a range's subtype, and its type before a `*` subtype.
  const namesOk = type === '*' ? subtype === '*' : typeOk && (subtype === '*' || subtypeOk);
  return [{ type, subtype, parameters, weight }, namesOk && parametersOk && weightOk];
}

function verdict(run: () => string): string | undefined {
  try {
    return run();
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

describe('the check of a value a write makes', () => {
  it('admits a media type of the grammar, which reads back equal, and refuses every other', () => {
    let admitted = 0;
    for (let n = 0; n < 20_000; n++) {
      const [value, ok] = mediaTypeDrawn();
      const written = verdict(() => WIDE.write(value as MediaType));
      expect(written !== undefined, JSON.stringify(value)).toBe(ok);
      expect(WIDE.isWritable(value as MediaType)).toBe(ok);
      if (written !== undefined) {
        admitted++;
        const again = WIDE.read(written);
        expect(mediaTypesEqual(again, value as MediaType), written).toBe(true);
        expect(JSON.parse(JSON.stringify(again))).toStrictEqual(value);
      }
    }
    expect(admitted).toBeGreaterThan(3000);
  });

  it('admits a media range and an Accept of the grammar, which read back equal, and refuses every other', () => {
    let admitted = 0;
    for (let n = 0; n < 20_000; n++) {
      const ranges: unknown[] = [];
      let ok = true;
      for (let k = below(4); k > 0; k--) {
        const [range, rangeOk] = rangeDrawn();
        ranges.push(range);
        ok &&= rangeOk;
        const written = verdict(() => WIDE_ACCEPT.writeMediaRange(range as MediaRange));
        expect(written !== undefined, JSON.stringify(range)).toBe(rangeOk);
        expect(WIDE_ACCEPT.isWritableMediaRange(range as MediaRange)).toBe(rangeOk);
        if (written !== undefined) {
          const again = WIDE_ACCEPT.readMediaRange(written);
          expect(mediaRangesEqual(again, range as MediaRange), written).toBe(true);
          expect(JSON.parse(JSON.stringify(again))).toStrictEqual(range);
        }
      }
      const accept = { ranges };
      const written = verdict(() => WIDE_ACCEPT.write(accept as unknown as Accept));
      expect(written !== undefined, JSON.stringify(accept)).toBe(ok);
      expect(WIDE_ACCEPT.isWritable(accept as unknown as Accept)).toBe(ok);
      if (written !== undefined) {
        admitted++;
        expect(acceptsEqual(WIDE_ACCEPT.read(written), accept as unknown as Accept), written).toBe(
          true,
        );
      }
    }
    expect(admitted).toBeGreaterThan(3000);
  });

  it('refuses each kind of malformed part alone', () => {
    const good = { type: 'text', subtype: 'html', parameters: [{ name: 'a', value: 'b' }] };
    const broken: unknown[] = [
      { ...good, type: 'Text' },
      { ...good, subtype: 'a b' },
      { ...good, type: '*' },
      { ...good, parameters: {} },
      { ...good, parameters: [null] },
      { ...good, parameters: [{ name: 'A', value: 'b' }] },
      { ...good, parameters: [{ name: 'a', value: '\u00e9' }] },
      { ...good, parameters: [{ name: 'a', value: 1 }] },
      { ...good, parameters: [{ name: 'charset', value: 'UTF-8' }] },
      {
        ...good,
        parameters: [
          { name: 'b', value: '' },
          { name: 'a', value: '' },
        ],
      },
      {
        ...good,
        parameters: [
          { name: 'a', value: '' },
          { name: 'a', value: '' },
        ],
      },
      { subtype: 'html', parameters: [] },
    ];
    expect(WIDE.write(good as unknown as MediaType)).toBe('text/html;a=b');
    for (const value of broken) {
      expect(() => WIDE.write(value as MediaType), JSON.stringify(value)).toThrow(TypeError);
    }
    const range = { type: 'text', subtype: '*', parameters: [], weight: 500 };
    expect(WIDE_ACCEPT.writeMediaRange(range as unknown as MediaRange)).toBe('text/*;q=0.5');
    for (const value of [
      { ...range, type: '*', subtype: 'html' },
      { ...range, parameters: [{ name: 'q', value: '1' }] },
      { ...range, weight: 1001 },
      { ...range, weight: 0.5 },
      { ...range, weight: undefined },
    ]) {
      expect(
        () => WIDE_ACCEPT.writeMediaRange(value as unknown as MediaRange),
        JSON.stringify(value),
      ).toThrow(TypeError);
      expect(() => WIDE_ACCEPT.write({ ranges: [range, value] } as unknown as Accept)).toThrow(
        TypeError,
      );
    }
    expect(() => WIDE_ACCEPT.write({ ranges: {} } as unknown as Accept)).toThrow(TypeError);
  });
});

/**
 * A property that answers `first` on its first read and `then` on every read after it, as a
 * caller's getter may. A check and a write that read it once see `first` alone.
 */
function flipping<T extends object>(target: T, key: string, first: unknown, then: unknown): T {
  let reads = 0;
  return Object.defineProperty(target, key, {
    enumerable: true,
    get: () => (reads++ === 0 ? first : then),
  });
}

describe('a value read once', () => {
  const RANGE = {
    type: 'text',
    subtype: '*',
    parameters: [{ name: 'a', value: 'b' }],
    weight: 250,
  };

  /** Each answer of a check and a write of what `make` builds, each built afresh. */
  function answers(
    make: () => unknown,
    kind: 'media type' | 'range' | 'accept',
  ): { checked: boolean; written: string | undefined } {
    const check =
      kind === 'media type'
        ? (v: unknown) => WIDE.isWritable(v as MediaType)
        : kind === 'range'
          ? (v: unknown) => WIDE_ACCEPT.isWritableMediaRange(v as MediaRange)
          : (v: unknown) => WIDE_ACCEPT.isWritable(v as Accept);
    const write =
      kind === 'media type'
        ? (v: unknown) => WIDE.write(v as MediaType)
        : kind === 'range'
          ? (v: unknown) => WIDE_ACCEPT.writeMediaRange(v as MediaRange)
          : (v: unknown) => WIDE_ACCEPT.write(v as Accept);
    return { checked: check(make()), written: verdict(() => write(make())) };
  }

  it.each([
    [
      'a type that answers a name, then one with a space',
      () => flipping({ subtype: 'html', parameters: [] }, 'type', 'text', 'te xt'),
      'text/html',
    ],
    [
      'a parameter value that answers b, then é',
      () => ({
        type: 'text',
        subtype: 'html',
        parameters: [flipping({ name: 'a' }, 'value', 'b', '\u00e9')],
      }),
      'text/html;a=b',
    ],
    [
      'parameters that answer an array, then another',
      () =>
        flipping(
          { type: 'text', subtype: 'html' },
          'parameters',
          [{ name: 'a', value: 'b' }],
          [{ name: 'a', value: '\u0000' }],
        ),
      'text/html;a=b',
    ],
    [
      'an Array subclass whose iterator yields another parameter',
      () => {
        class Odd extends Array<unknown> {
          override *[Symbol.iterator](): ArrayIterator<unknown> {
            yield { name: 'a', value: 'b"\u0001' };
          }
        }
        const parameters = new Odd();
        parameters.push({ name: 'a', value: 'b' });
        return { type: 'text', subtype: 'html', parameters };
      },
      'text/html;a=b',
    ],
    [
      'an array with an own iterator that yields nothing',
      () => {
        const parameters: unknown[] = [{ name: 'a', value: 'b' }];
        Object.defineProperty(parameters, Symbol.iterator, {
          value: function* () {
            yield* [];
          },
        });
        return { type: 'text', subtype: 'html', parameters };
      },
      'text/html;a=b',
    ],
    [
      'a proxy over the parameters whose elements answer twice otherwise',
      () => {
        let reads = 0;
        return {
          type: 'text',
          subtype: 'html',
          parameters: new Proxy([{ name: 'a', value: 'x' }], {
            get: (target, key, receiver) =>
              key === '0' && reads++ > 0
                ? { name: 'a', value: 'x\u0000' }
                : (Reflect.get(target, key, receiver) as unknown),
          }),
        };
      },
      'text/html;a=x',
    ],
    [
      'a proxy whose length answers twice otherwise',
      () => {
        let reads = 0;
        return {
          type: 'text',
          subtype: 'html',
          parameters: new Proxy([{ name: 'a', value: 'b' }], {
            get: (target, key, receiver) =>
              key === 'length' && reads++ > 0 ? 0 : (Reflect.get(target, key, receiver) as unknown),
          }),
        };
      },
      'text/html;a=b',
    ],
  ])('of a media type: %s, judged and spelt as its first answers', (_, make, text) => {
    expect(answers(make, 'media type')).toStrictEqual({ checked: true, written: text });
    // The text written reads back to the value's first answers.
    expect(WIDE.read(WIDE.write(make() as MediaType))).toStrictEqual(WIDE.read(text));
  });

  it.each([
    [
      'a weight that answers 500, then 1.5',
      () => flipping({ ...RANGE, parameters: [] }, 'weight', 500, 1.5),
      'text/*;q=0.5',
    ],
    [
      'a subtype that answers *, then a b',
      () => flipping({ ...RANGE, parameters: [] }, 'subtype', '*', 'a b'),
      'text/*;q=0.25',
    ],
  ])('of a media range: %s, judged and spelt as its first answers', (_, make, text) => {
    expect(answers(make, 'range')).toStrictEqual({ checked: true, written: text });
  });

  it.each([
    [
      'ranges that answer a range, then a bad one',
      () => flipping({}, 'ranges', [RANGE], [{ ...RANGE, type: 'te xt' }]),
      'text/*;a=b;q=0.25',
    ],
    [
      'ranges with an own iterator that yields nothing',
      () => {
        const ranges: unknown[] = [RANGE, RANGE];
        Object.defineProperty(ranges, Symbol.iterator, {
          value: function* () {
            yield* [];
          },
        });
        return { ranges };
      },
      'text/*;a=b;q=0.25, text/*;a=b;q=0.25',
    ],
  ])('of an Accept: %s, judged and spelt as its first answers', (_, make, text) => {
    expect(answers(make, 'accept')).toStrictEqual({ checked: true, written: text });
    expect(
      acceptsEqual(WIDE_ACCEPT.read(text), WIDE_ACCEPT.read(WIDE_ACCEPT.write(make() as Accept))),
    ).toBe(true);
  });

  it('judges the options by the first answers, as the write spells them', () => {
    // A check that read the caller's object again would judge the parameters it answers second.
    const bare = mediaTypeFormat({ allowParameters: false });
    const make = (): MediaType =>
      flipping(
        { type: 'text', subtype: 'html' },
        'parameters',
        [],
        [{ name: 'a', value: 'b' }],
      ) as unknown as MediaType;
    expect(bare.isWritable(make())).toBe(true);
    expect(bare.write(make())).toBe('text/html');
    const short = mediaTypeFormat({ maxLength: 9 });
    const long = (): MediaType =>
      flipping(
        { subtype: 'html', parameters: [] },
        'type',
        'text',
        'application',
      ) as unknown as MediaType;
    expect(short.isWritable(long())).toBe(true);
    expect(short.write(long())).toBe('text/html');
  });

  it('counts a media range by its first answers, for the check and the write alike', () => {
    // 'a/b' is 3 code points; a range that read its subtype again would count 42.
    const bounded = acceptFormat({ maxLength: 10 });
    const range = (): MediaRange =>
      flipping(
        { type: 'a', parameters: [], weight: 1000 },
        'subtype',
        'b',
        'b'.repeat(40),
      ) as unknown as MediaRange;
    expect(bounded.isWritableMediaRange(range())).toBe(true);
    expect(bounded.writeMediaRange(range())).toBe('a/b');
  });

  it('reads the length of the ranges once', () => {
    const read = WIDE_ACCEPT.readMediaRange('a/b');
    const make = (): Accept => {
      let reads = 0;
      const ranges = new Proxy([read], {
        get: (target, key, receiver) =>
          key === 'length' && reads++ > 0 ? 2 : (Reflect.get(target, key, receiver) as unknown),
      });
      return { ranges } as unknown as Accept;
    };
    // A second read of the length would find a hole at index 1, and no Accept.
    expect(WIDE_ACCEPT.isWritable(make())).toBe(true);
    expect(WIDE_ACCEPT.write(make())).toBe('a/b');
  });

  it('takes a hole in the parameters for no parameter, whatever the first one answers', () => {
    // The parameter at 0 answers a=1 first and z=2 after: a hole taken for it would be read as
    // z=2, in order after a=1, and the sparse array would be admitted.
    const make = (): MediaType => {
      let reads = 0;
      // eslint-disable-next-line no-sparse-arrays
      const parameters: unknown[] = [, ,];
      Object.defineProperty(parameters, 0, {
        enumerable: true,
        get: () => (reads++ === 0 ? { name: 'a', value: '1' } : { name: 'z', value: '2' }),
      });
      return { type: 'text', subtype: 'html', parameters } as unknown as MediaType;
    };
    expect(make().parameters.length).toBe(2);
    expect(WIDE.isWritable(make())).toBe(false);
    expect(() => WIDE.write(make())).toThrow(new TypeError('mediaType must be a media type'));
  });

  it('takes a hole for undefined, which is no value: false of the check, TypeError of the write', () => {
    const read = WIDE_ACCEPT.readMediaRange('text/*;a=b;q=0.25');
    // eslint-disable-next-line no-sparse-arrays
    for (const ranges of [[read, , read], new Array(2), structuredClone([read, , read])]) {
      expect(WIDE_ACCEPT.isWritable({ ranges } as unknown as Accept)).toBe(false);
      expect(() => WIDE_ACCEPT.write({ ranges } as unknown as Accept)).toThrow(
        new TypeError('accept must be an Accept value'),
      );
    }
    // eslint-disable-next-line no-sparse-arrays
    const parameters = [{ name: 'a', value: 'b' }, , { name: 'c', value: 'd' }];
    const value = { type: 'a', subtype: 'b', parameters } as unknown as MediaType;
    expect(WIDE.isWritable(value)).toBe(false);
    expect(() => WIDE.write(value)).toThrow(new TypeError('mediaType must be a media type'));
  });

  it('lets what the caller’s own code throws pass through, and catches nothing', () => {
    const mine = new Error('mine');
    const throwing = Object.defineProperty({ subtype: 'b', parameters: [] }, 'type', {
      get: () => {
        throw mine;
      },
    }) as unknown as MediaType;
    expect(() => WIDE.isWritable(throwing)).toThrow(mine);
    expect(() => WIDE.write(throwing)).toThrow(mine);
    const { proxy, revoke } = Proxy.revocable({ ranges: [] }, {});
    revoke();
    expect(() => WIDE_ACCEPT.isWritable(proxy as unknown as Accept)).toThrow(TypeError);
  });
});
