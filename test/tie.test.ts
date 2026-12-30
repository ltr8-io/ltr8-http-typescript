import { describe, expect, it } from 'vitest';
import {
  mediaTypeFormat,
  mediaTypesEqual,
  type MediaType,
  type MediaTypeFormat,
  type MediaTypeReadRefusal,
} from '../src/index.js';

/**
 * A caller that binds a field's type to one read and one write of a configured format, as a
 * schema-backed serializer does, through the public surface alone. TypeScript erases a type when
 * the program runs, so the binding is by name: a format's functions are bound to it already, and
 * a caller takes them as function values.
 */

/** The facets a schema states of a media type: its bound, and what it admits. */
interface MediaTypeType {
  readonly maxLength?: number;
  readonly refuseParameters?: boolean;
  readonly types?: readonly string[];
  readonly suffixes?: readonly string[];
}

/** A caller's diagnostic, which its refusal makes so that the caller words its own message. */
class Diagnostic extends Error {}

const DIAGNOSE: MediaTypeReadRefusal = {
  syntax: (_text, from, _to, _format, reason, index) =>
    new Diagnostic(
      `not a media type: ${reason}${index === undefined ? '' : ` at ${String(index - from)}`}`,
    ),
  length: (_text, _from, _to, _format, constraint, count, bound) =>
    new Diagnostic(`the media type is ${String(count)} long, past ${constraint} ${String(bound)}`),
  constraint: (_text, from, _to, _format, constraint, slash) =>
    new Diagnostic(`${constraint} refuses the type of ${String(slash - from)} characters`),
};

function configure(facets: MediaTypeType): MediaTypeFormat {
  return mediaTypeFormat({ ...facets, readRefusal: DIAGNOSE });
}

/** One read, the same read of a range, and one write of a field's type. */
interface Tie<T> {
  readonly read: (text: string) => T;
  readonly ranged: (text: string, from: number, to: number) => T;
  readonly write: (value: T) => string;
}

/** A caller's own type of a media type: the text as given, and where its parts stand in it. */
class Essence {
  constructor(
    readonly text: string,
    readonly slash: number,
    readonly subtypeEnd: number,
  ) {}
}

function tieMediaType(format: MediaTypeFormat): Tie<MediaType> {
  return { read: format.read, ranged: format.read, write: format.write };
}

function tieString(format: MediaTypeFormat): Tie<string> {
  return { read: format.readString, ranged: format.readString, write: format.writeString };
}

function tieEssence(format: MediaTypeFormat): Tie<Essence> {
  const value = (text: string, from: number, to: number, slash: number, end: number): Essence =>
    new Essence(text.slice(from, to), slash - from, end - from);
  return {
    read: (text) => format.readValue(text, value),
    ranged: (text, from, to) => format.readValue(text, value, from, to),
    write: (essence) =>
      format.writeParts(essence.text, 0, essence.text.length, essence.slash, essence.subtypeEnd),
  };
}

describe('a caller that binds a field to a format', () => {
  const formats = [
    configure({}),
    configure({ maxLength: 64, refuseParameters: true }),
    configure({ types: ['application'], suffixes: ['json'] }),
  ];
  const texts = [
    'text/html',
    'Text/HTML; Charset="UTF-8"',
    'application/ld+json',
    'application/json;q=1',
    'image/png',
    'texthtml',
    'text/*',
    `a/${'b'.repeat(80)}`,
  ];

  it('reads and writes through the functions it took, with no this', () => {
    for (const format of formats) {
      const ties = [tieMediaType(format), tieString(format), tieEssence(format)] as const;
      for (const text of texts) {
        const valid = format.isValid(text);
        for (const tie of ties) {
          const write = tie.write as (value: unknown) => string;
          if (!valid) {
            expect(() => tie.read(text), text).toThrow(Diagnostic);
            expect(() => tie.ranged(`(${text})`, 1, text.length + 1), text).toThrow(Diagnostic);
            continue;
          }
          const written = write(tie.read(text));
          expect(format.isValid(written), text).toBe(true);
          expect(write(tie.ranged(`(${text})`, 1, text.length + 1)), text).toBe(written);
        }
        if (valid) {
          const read = format.read(text);
          expect(mediaTypesEqual(format.read(format.write(read)), read), text).toBe(true);
          expect(tieString(format).write(tieString(format).read(text))).toBe(text);
          expect(tieEssence(format).write(tieEssence(format).read(text))).toBe(text);
        }
      }
    }
  });

  it("words the refusal as the caller's own, with what the format handed it", () => {
    const [plain, narrow, json] = formats as [MediaTypeFormat, MediaTypeFormat, MediaTypeFormat];
    expect(() => plain.read('(texthtml)', 1, 9)).toThrow(
      new Diagnostic('not a media type: NO_SLASH'),
    );
    expect(() => plain.read('(text/*)', 1, 7)).toThrow(
      new Diagnostic('not a media type: MEDIA_RANGE at 5'),
    );
    expect(() => narrow.read(`a/${'b'.repeat(80)}`)).toThrow(
      new Diagnostic('the media type is 82 long, past MAX_LENGTH 64'),
    );
    expect(() => narrow.read('(text/html; a=b)', 1, 15)).toThrow(
      new Diagnostic('not a media type: PARAMETER at 11'),
    );
    expect(() => json.read('(image/png)', 1, 10)).toThrow(
      new Diagnostic('TYPES refuses the type of 5 characters'),
    );
  });
});
