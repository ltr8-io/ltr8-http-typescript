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
