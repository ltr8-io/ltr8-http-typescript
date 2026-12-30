import { describe, expect, it } from 'vitest';
import {
  ACCEPT_READ_REFUSAL,
  ACCEPT_WRITE_REFUSAL,
  acceptFormat,
  MEDIA_TYPE_READ_REFUSAL,
  MEDIA_TYPE_WRITE_REFUSAL,
  mediaTypeFormat,
  mediaTypeOptionViolations,
  type AcceptFormatOptions,
  type MediaTypeFormatOptions,
  type MediaTypeReadRefusal,
} from '../src/index.js';

/**
 * A factory reads each option once into a copy, which the format judges, keeps and states, and a
 * refusal's methods once, where the format is made. So a getter that answers two values in turn
 * builds the format of the first or refuses it, and never a format the checks would refuse.
 */

/** Options whose `key` answers `first` on its first read and `then` on every read after. */
function flipping(key: string, first: unknown, then: unknown): Record<string, unknown> {
  let reads = 0;
  return Object.defineProperty({}, key, {
    enumerable: true,
    get: () => (reads++ === 0 ? first : then),
  });
}

/** What a format answers, so that two formats can be told apart by their answers alone. */
function behaviour(made: () => { read: (text: string) => unknown }): unknown {
  const texts = ['text/html', 'a/b+json', 'image/png;a=b', 'te xt/html', 'x/' + 'y'.repeat(30)];
  return texts.map((text) => {
    try {
      return { read: JSON.stringify(made().read(text)) };
    } catch (error) {
      return { refused: String(error), kind: (error as Error).constructor.name };
    }
  });
}

class Mine extends Error {}
const MY_READ: MediaTypeReadRefusal = {
  ...MEDIA_TYPE_READ_REFUSAL,
  syntax: () => new Mine('mine'),
};

/** Each option, a value that builds a format, and one that the factory refuses. */
const MEDIA_TYPE_OPTIONS: readonly (readonly [string, unknown, unknown])[] = [
  ['minLength', 10, -1],
  ['minLength', 10, 'ten'],
  ['maxLength', 20, 8193],
  ['maxLength', 20, 0],
  ['refuseParameters', true, 'yes'],
  ['types', ['text', 'a'], []],
  ['types', ['text'], ['te xt']],
  ['suffixes', ['json'], ['a+b']],
  ['suffixes', ['json'], 'json'],
  ['readRefusal', MY_READ, {}],
  ['readRefusal', MY_READ, null],
  ['writeRefusal', MEDIA_TYPE_WRITE_REFUSAL, { syntax: 1 }],
];

const ACCEPT_OPTIONS: readonly (readonly [string, unknown, unknown])[] = [
  ['minLength', 10, -1],
  ['maxLength', 20, 8193],
  ['maxLength', 20, 'twenty'],
  ['readRefusal', { ...ACCEPT_READ_REFUSAL, syntax: () => new Mine('mine') }, {}],
  ['writeRefusal', ACCEPT_WRITE_REFUSAL, null],
];

describe('an option read once', () => {
  it.each(MEDIA_TYPE_OPTIONS)(
    'of mediaTypeFormat, %s: the first of good then bad builds the good format',
    (key, good, bad) => {
      const made = mediaTypeFormat(flipping(key, good, bad));
      const plain = mediaTypeFormat({ [key]: good });
      expect(made.options).toStrictEqual(plain.options);
      expect(Object.isFrozen(made.options)).toBe(true);
      expect(behaviour(() => made)).toStrictEqual(behaviour(() => plain));
    },
  );

  it.each(MEDIA_TYPE_OPTIONS)(
    'of mediaTypeFormat, %s: the first of bad then good is refused',
    (key, good, bad) => {
      expect(() => mediaTypeFormat(flipping(key, bad, good) as MediaTypeFormatOptions)).toThrow();
    },
  );

  it.each(MEDIA_TYPE_OPTIONS)(
    'of mediaTypeOptionViolations, %s: judged by the first answer',
    (key, good, bad) => {
      expect(
        mediaTypeOptionViolations(flipping(key, good, bad) as MediaTypeFormatOptions),
      ).toStrictEqual([]);
      const once = (): unknown => mediaTypeOptionViolations({ [key]: bad });
      const flipped = (): unknown => mediaTypeOptionViolations(flipping(key, bad, good));
      let expected: unknown;
      try {
        expected = { violations: once() };
      } catch (error) {
        expected = { thrown: String(error) };
      }
      try {
        expect({ violations: flipped() }).toStrictEqual(expected);
      } catch (error) {
        expect({ thrown: String(error) }).toStrictEqual(expected);
      }
    },
  );

  it.each(ACCEPT_OPTIONS)(
    'of acceptFormat, %s: good then bad builds the good format, bad then good is refused',
    (key, good, bad) => {
      const made = acceptFormat(flipping(key, good, bad));
      const plain = acceptFormat({ [key]: good });
      expect(made.options).toStrictEqual(plain.options);
      expect(behaviour(() => made)).toStrictEqual(behaviour(() => plain));
      expect(() => acceptFormat(flipping(key, bad, good) as AcceptFormatOptions)).toThrow();
    },
  );
});

describe('a list option read once, by index', () => {
  it('reads its length once', () => {
    let reads = 0;
    const types = new Proxy(['text'], {
      get: (target, key, receiver) =>
        key === 'length' && reads++ > 0 ? 0 : (Reflect.get(target, key, receiver) as unknown),
    });
    // A second read of the length would judge the list empty, which no format is made with.
    expect(mediaTypeFormat({ types }).options.types).toStrictEqual(['text']);
    reads = 0;
    expect(mediaTypeOptionViolations({ types })).toStrictEqual([]);
  });

  it('reads each entry once', () => {
    let reads = 0;
    const suffixes = Object.defineProperty([], 0, {
      enumerable: true,
      get: () => (reads++ === 0 ? 'json' : 'a+b'),
    }) as string[];
    const format = mediaTypeFormat({ suffixes });
    expect(format.options.suffixes).toStrictEqual(['json']);
    expect(format.isValid('a/b+json')).toBe(true);
  });

  it('calls no iterator of the caller’s, and takes a hole for no string', () => {
    const types = ['text'];
    Object.defineProperty(types, Symbol.iterator, {
      value: () => {
        throw new Error('the caller’s iterator was called');
      },
    });
    expect(mediaTypeFormat({ types }).options.types).toStrictEqual(['text']);
    class Odd extends Array<string> {
      override *[Symbol.iterator](): ArrayIterator<string> {
        yield 'te xt';
      }
    }
    const odd = new Odd();
    odd.push('image');
    expect(mediaTypeFormat({ types: odd }).options.types).toStrictEqual(['image']);
    // eslint-disable-next-line no-sparse-arrays
    const sparse = ['text', , 'image'] as string[];
    expect(() => mediaTypeFormat({ types: sparse })).toThrow(
      new TypeError('types must be an array of strings'),
    );
  });

  it('holds a copy, which a later change to the caller’s list does not reach', () => {
    const types = ['text'];
    const format = mediaTypeFormat({ types });
    types[0] = 'image';
    types.push('a');
    expect(format.options.types).toStrictEqual(['text']);
    expect(format.isValid('image/png')).toBe(false);
  });
});

describe('a refusal’s methods read once, where the format is made', () => {
  it('ignores a method reassigned after the format is made', () => {
    const refusal: MediaTypeReadRefusal = {
      ...MEDIA_TYPE_READ_REFUSAL,
      syntax: () => new Mine('a'),
    };
    const format = mediaTypeFormat({ readRefusal: refusal });
    refusal.syntax = () => new Mine('b');
    expect(() => format.read('te xt/html')).toThrow(new Mine('a'));
    const write = { ...ACCEPT_WRITE_REFUSAL, syntax: () => new Mine('a') };
    const accept = acceptFormat({ writeRefusal: write });
    write.syntax = () => new Mine('b');
    expect(() => accept.writeString('te xt/html')).toThrow(new Mine('a'));
  });

  it('calls a getter of a method once, and keeps its first function', () => {
    for (const [make, wrong] of [
      [
        (readRefusal: MediaTypeReadRefusal) => mediaTypeFormat({ readRefusal }),
        MEDIA_TYPE_READ_REFUSAL,
      ],
      [
        (readRefusal: MediaTypeReadRefusal) => acceptFormat({ readRefusal: readRefusal as never }),
        ACCEPT_READ_REFUSAL,
      ],
    ] as const) {
      let reads = 0;
      const refusal = Object.freeze(
        Object.defineProperty({ ...wrong }, 'syntax', {
          enumerable: true,
          get: () => (reads++ === 0 ? () => new Mine('first') : () => new Mine('second')),
        }),
      ) as MediaTypeReadRefusal;
      const format = make(refusal);
      expect(reads).toBe(1);
      expect(() => format.read('te xt/html')).toThrow(new Mine('first'));
      expect(() => format.read('te xt/html')).toThrow(new Mine('first'));
      expect(reads).toBe(1);
    }
  });

  it('runs no trap of a proxied refusal after the format is made', () => {
    let gets = 0;
    const refusal = new Proxy(MEDIA_TYPE_READ_REFUSAL, {
      get: (target, key, receiver) => {
        gets++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    const format = mediaTypeFormat({ readRefusal: refusal, maxLength: 4, types: ['a'] });
    const made = gets;
    expect(made).toBe(3);
    expect(() => format.read('te xt/html')).toThrow();
    expect(() => format.read('a/bcdef')).toThrow();
    expect(() => format.read('b/c')).toThrow();
    expect(gets).toBe(made);
  });

  it('calls each method with the caller’s object as this', () => {
    class Counting implements MediaTypeReadRefusal {
      calls = 0;
      syntax(): Error {
        this.calls++;
        return new Mine(`syntax ${String(this.calls)}`);
      }
      length(): Error {
        this.calls++;
        return new Mine(`length ${String(this.calls)}`);
      }
      constraint(): Error {
        this.calls++;
        return new Mine(`constraint ${String(this.calls)}`);
      }
    }
    const refusal = new Counting();
    const format = mediaTypeFormat({ readRefusal: refusal, maxLength: 6, types: ['a'] });
    expect(() => format.read('te/xt/')).toThrow(new Mine('syntax 1'));
    expect(() => format.read('a/bcdef')).toThrow(new Mine('length 2'));
    expect(() => format.read('b/c')).toThrow(new Mine('constraint 3'));
    expect(refusal.calls).toBe(3);
  });

  it('refuses a null refusal, and every refusal that is no object of functions, as a TypeError', () => {
    for (const given of [null, 1, 'x', () => undefined, {}]) {
      expect(() => mediaTypeFormat({ readRefusal: given as never })).toThrow(TypeError);
      expect(() => mediaTypeFormat({ writeRefusal: given as never })).toThrow(TypeError);
      expect(() => acceptFormat({ readRefusal: given as never })).toThrow(TypeError);
      expect(() => acceptFormat({ writeRefusal: given as never })).toThrow(TypeError);
      expect(() => mediaTypeOptionViolations({ readRefusal: given as never })).toThrow(TypeError);
    }
  });
});
