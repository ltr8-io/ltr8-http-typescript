import {
  acceptFormat,
  AcceptConstraintError,
  acceptsEqual,
  AcceptSyntaxError,
  acceptText,
  acceptWeight,
  listElementEnd,
  listElementStart,
  STANDARD_ACCEPT_FORMAT,
  STANDARD_MEDIA_TYPE_FORMAT,
  type Accept,
  type AcceptFormat,
  type AcceptFormatOptions,
  type MediaRange,
} from '../../src/index.js';
import {
  codePointIndex,
  codePointLength,
  describeThrown,
  type Format,
  type HubCase,
  type Json,
  jsonDiffers,
  judgeRead,
  namesConstraint,
  outcomeOf,
  type SyntaxRefusal,
} from './suite.js';

/**
 * RFC 9110's `Accept` and the list rule it is read by, as the hub's README asks them: the list
 * walked by its two functions, a range and a field read by a format whole and as a range of a
 * larger text, the canonical text of a field, and the weight a field gives a media type.
 */

/** What stands first before a range: a character beyond U+FFFF, the README's U+1F600. */
const PAIR = '\u{1F600}';
/** Beside a range or a field: a range's character, which a read past either end would take. */
const NAME_CHARACTER = 'z';
/** Before and after a list: a walk begun before the range, or run past it, finds another element. */
const LIST_BEFORE = 'a,';
const LIST_AFTER = ',a';

const LENGTHS = ['min_length', 'max_length'];

const READ: Format = {
  options: LENGTHS,
  reasons: Object.fromEntries(
    [
      'NO_SLASH',
      'TYPE_LENGTH',
      'TYPE_CHARACTER',
      'SUBTYPE_LENGTH',
      'SUBTYPE_CHARACTER',
      'TRAILING_WHITESPACE',
      'SEPARATOR',
      'PARAMETER_NAME',
      'UNCLOSED_QUOTE',
      'QUOTED_PAIR',
      'QUOTED_CHARACTER',
      'NO_VALUE',
      'DUPLICATE_PARAMETER',
      'WEIGHT',
    ].map((reason) => [reason, true]),
  ),
  constraints: LENGTHS,
  textConstraints: LENGTHS,
  writes: false,
};
const ANSWERS: Format = { options: [], reasons: {}, constraints: [], writes: false };

export const ACCEPT_FORMATS: Readonly<Record<string, Format>> = {
  'list-elements': ANSWERS,
  'media-range': READ,
  accept: READ,
  'accept-text': ANSWERS,
  'accept-weight': { options: [], reasons: {}, constraints: [], writes: true },
};

function around(
  text: string,
  before: string,
  after: string,
): { larger: string; from: number; to: number } {
  const head = `${PAIR}${before}`;
  return { larger: `${head}${text}${after}`, from: head.length, to: head.length + text.length };
}

function list(c: HubCase): string[] {
  const text = c.input;
  if (text === undefined) return ['the case holds no text'];
  const { larger, from, to } = around(text, LIST_BEFORE, LIST_AFTER);
  const out: string[] = [];
  for (const [name, of, start, end] of [
    ['listElementStart and listElementEnd', text, 0, text.length],
    ['listElementStart and listElementEnd of a range', larger, from, to],
  ] as const) {
    const walked = outcomeOf(() => {
      const elements: Json[] = [];
      for (let at = listElementStart(of, start, end); at < end;) {
        const stop = listElementEnd(of, at, end);
        if (at < start || stop <= at || stop > end) {
          throw new Error(`the element [${String(at)}, ${String(stop)}) of the range`);
        }
        elements.push({
          from: codePointIndex(of, at) - codePointIndex(of, start),
          to: codePointIndex(of, stop) - codePointIndex(of, start),
        });
        at = listElementStart(of, stop, end);
      }
      return elements;
    });
    if ('thrown' in walked) {
      out.push(`${name} threw ${describeThrown(walked.thrown)}`);
    } else if (c.accepted !== undefined) {
      const differs = jsonDiffers(walked.value, c.accepted);
      if (differs !== undefined) out.push(`${name} answered ${differs}`);
    }
  }
  return out;
}

/** A media range as a case states one. */
export function rangeValue(range: MediaRange): Json {
  return {
    type: range.type,
    subtype: range.subtype,
    parameters: Object.fromEntries(range.parameters.map(({ name, value }) => [name, value])),
    weight: range.weight,
  };
}

function acceptValue(accept: Accept): Json {
  return accept.ranges.map(rangeValue);
}

function optionsOf(c: HubCase): AcceptFormatOptions {
  const { min_length: minLength, max_length: maxLength } = c.options ?? {};
  return {
    ...(minLength === undefined ? {} : { minLength: minLength as number }),
    ...(maxLength === undefined ? {} : { maxLength: maxLength as number }),
  };
}

function syntaxOf(text: string, from: number, thrown: unknown): SyntaxRefusal | undefined {
  if (!(thrown instanceof AcceptSyntaxError)) return undefined;
  return {
    reason: thrown.reason,
    index: codePointIndex(text, thrown.index) - codePointIndex(text, from),
  };
}

function constraintOf(thrown: unknown): string | undefined {
  if (!(thrown instanceof AcceptConstraintError)) return undefined;
  return LENGTHS.find((option) => namesConstraint(thrown.constraint, option));
}

function read(c: HubCase, field: boolean): string[] {
  const options = optionsOf(c);
  const made = outcomeOf(() => acceptFormat(options));
  if (c.refused?.options === true) {
    if ('value' in made) return ['acceptFormat made a format, expected a refusal of the options'];
    return made.thrown instanceof RangeError && !(made.thrown instanceof AcceptConstraintError)
      ? []
      : [`acceptFormat threw ${describeThrown(made.thrown)}, expected a RangeError`];
  }
  if ('thrown' in made) return [`acceptFormat threw ${describeThrown(made.thrown)}`];
  const text = c.input;
  if (text === undefined) return ['the case holds no text'];
  const formats: readonly (readonly [string, AcceptFormat])[] =
    c.options === undefined
      ? [
          ['STANDARD_ACCEPT_FORMAT', STANDARD_ACCEPT_FORMAT],
          ['format', made.value],
        ]
      : [['format', made.value]];
  const { larger, from, to } = around(text, NAME_CHARACTER, NAME_CHARACTER);
  const out: string[] = [];
  for (const [name, format] of formats) {
    const value = (read: Accept | MediaRange, accepted: Json): string | undefined =>
      jsonDiffers(field ? acceptValue(read as Accept) : rangeValue(read as MediaRange), accepted);
    out.push(
      ...judgeRead<Accept | MediaRange>(c, {
        raising: field
          ? {
              [`${name}.read`]: () => format.read(text),
              [`${name}.readString`]: () => format.read(format.readString(text)),
              [`${name}.writeString`]: () => format.read(format.writeString(text)),
            }
          : { [`${name}.readMediaRange`]: () => format.readMediaRange(text) },
        optional: field
          ? { [`${name}.tryRead`]: () => format.tryRead(text) }
          : { [`${name}.tryReadMediaRange`]: () => format.tryReadMediaRange(text) },
        boolean: field
          ? {
              [`${name}.isValid`]: () => format.isValid(text),
              [`${name}.isWritableString`]: () => format.isWritableString(text),
            }
          : { [`${name}.isValidMediaRange`]: () => format.isValidMediaRange(text) },
        syntax: (thrown) => syntaxOf(text, 0, thrown),
        constraint: constraintOf,
        differs: value,
      }),
      // The same of a range of a larger text, every index from the larger text's start.
      ...judgeRead<Accept | MediaRange>(c, {
        raising: field
          ? {
              [`${name}.read of a range`]: () => format.read(larger, from, to),
              [`${name}.readString of a range`]: () =>
                format.read(format.readString(larger, from, to)),
            }
          : {
              [`${name}.readMediaRange of a range`]: () => format.readMediaRange(larger, from, to),
            },
        optional: field
          ? { [`${name}.tryRead of a range`]: () => format.tryRead(larger, from, to) }
          : {
              [`${name}.tryReadMediaRange of a range`]: () =>
                format.tryReadMediaRange(larger, from, to),
            },
        boolean: field
          ? { [`${name}.isValid of a range`]: () => format.isValid(larger, from, to) }
          : {
              [`${name}.isValidMediaRange of a range`]: () =>
                format.isValidMediaRange(larger, from, to),
            },
        syntax: (thrown) => syntaxOf(larger, from, thrown),
        constraint: constraintOf,
        differs: value,
      }),
    );
  }
  // The value read is written, and its text read back to the same value.
  if (c.accepted !== undefined) {
    const format = made.value;
    const wide = acceptFormat({ maxLength: 8192 });
    if (field) {
      const value = format.read(text);
      const written = acceptText(value);
      const again = wide.tryRead(written);
      if (again === undefined || !acceptsEqual(again, value)) {
        out.push('the canonical text does not read back to the same ranges');
      }
      const count = codePointLength(written);
      const { minLength, maxLength } = format.options;
      const writable = count >= minLength && count <= maxLength;
      if (format.isWritable(value) !== writable) out.push('format.isWritable answered otherwise');
      if (writable && format.write(value) !== written) out.push('format.write wrote otherwise');
    } else {
      const value = format.readMediaRange(text);
      const again = wide.tryReadMediaRange(format.writeMediaRange(value));
      if (again === undefined || jsonDiffers(rangeValue(again), rangeValue(value)) !== undefined) {
        out.push('the canonical text of the range does not read back to the same range');
      }
    }
    // The value the case states, as plain data, is written and read back to itself.
    const stated = statedOf(c.accepted, field);
    const written = outcomeOf(() =>
      field
        ? wide.read(wide.write(stated as Accept))
        : wide.readMediaRange(wide.writeMediaRange(stated as MediaRange)),
    );
    if ('thrown' in written) {
      out.push(`of the value the case states, the write threw ${describeThrown(written.thrown)}`);
    } else {
      const again = field
        ? acceptValue(written.value as Accept)
        : rangeValue(written.value as MediaRange);
      if (jsonDiffers(again, c.accepted) !== undefined) {
        out.push('the value the case states does not write and read back to itself');
      }
    }
  }
  return out;
}

/** The value a case states as the plain objects a caller's data would hold. */
function statedOf(accepted: Json, field: boolean): unknown {
  const range = (value: Json): unknown => {
    const { type, subtype, parameters, weight } = value as Readonly<Record<string, Json>>;
    const pairs = Object.entries((parameters ?? {}) as Readonly<Record<string, Json>>)
      .map(([name, held]) => ({ name, value: held }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    return { type, subtype, parameters: pairs, weight };
  };
  return field ? { ranges: (accepted as readonly Json[]).map(range) } : range(accepted);
}

function text(c: HubCase): string[] {
  const field = c.input;
  if (field === undefined) return ['the case holds no text'];
  const read = outcomeOf(() => STANDARD_ACCEPT_FORMAT.read(field));
  if ('thrown' in read) return [`the read threw ${describeThrown(read.thrown)}`];
  const written = acceptText(read.value);
  const out = written === c.accepted ? [] : [`acceptText wrote ${JSON.stringify(written)}`];
  const format = acceptFormat({ maxLength: 8192 });
  if (format.write(read.value) !== written) out.push('format.write wrote otherwise');
  return out;
}

function weight(c: HubCase): string[] {
  const value = c.value;
  if (typeof value !== 'object' || Array.isArray(value)) return ['the value is no object'];
  const { accept, media_type: mediaType } = value as Readonly<Record<string, Json>>;
  if (typeof accept !== 'string' || typeof mediaType !== 'string') {
    return ['the value holds no accept and media_type'];
  }
  const answered = outcomeOf(() =>
    String(
      acceptWeight(STANDARD_ACCEPT_FORMAT.read(accept), STANDARD_MEDIA_TYPE_FORMAT.read(mediaType)),
    ),
  );
  if ('thrown' in answered) return [`acceptWeight threw ${describeThrown(answered.thrown)}`];
  return answered.value === c.written
    ? []
    : [`acceptWeight answered ${answered.value}, expected ${String(c.written)}`];
}

export function judgeAccept(c: HubCase): readonly string[] {
  switch (c.format) {
    case 'list-elements':
      return list(c);
    case 'media-range':
      return read(c, false);
    case 'accept':
      return read(c, true);
    case 'accept-text':
      return text(c);
    case 'accept-weight':
      return weight(c);
    default:
      return [`the format ${c.format} is no question of Accept`];
  }
}
