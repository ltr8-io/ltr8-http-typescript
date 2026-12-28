import { describe, expect, it } from 'vitest';

import {
  isMediaTypeName,
  MEDIA_TYPE_WRITE_REFUSAL,
  type MediaType,
  type MediaTypeConstraint,
  MediaTypeConstraintError,
  mediaTypeFormat,
  type MediaTypeFormat,
  type MediaTypeFormatOptions,
  mediaTypeOptionViolations,
  mediaTypeParameter,
  mediaTypesEqual,
  mediaTypeSuffix,
  MediaTypeSyntaxError,
  mediaTypeText,
  type ResolvedMediaTypeFormatOptions,
  STANDARD_MEDIA_TYPE_FORMAT,
} from '../../src/index.js';
import { violationOf } from '../support.js';
import {
  codePointIndex,
  codePointLength,
  type Counts,
  type Declarations,
  describeHubSuite,
  hubCases,
  describeThrown,
  type Format,
  type HubCase,
  type Json,
  jsonDiffers,
  judgeRead,
  namesConstraint,
  outcomeOf,
  refusalText,
  type SyntaxRefusal,
  suiteLimits,
} from './suite.js';
import { ACCEPT_FORMATS, judgeAccept } from './accept.js';
import { FIELD_FORMATS, judgeField } from './field.js';

/**
 * ltr8-http's stated cases, each asked of every entry point of `src/`: a format's reads of a whole
 * text and of a range of a larger one, its value function, its reads of a text as given, its
 * check, its writes of a value, of parts and of a text, its judgement of a media type by its
 * options and the options it holds, the judge of a format's options, and the judge of a name
 * alone.
 */

/** What stands before a range a read is given: a character beyond U+FFFF, then a range's own. */
const BEFORE = '\u{1F600}z';
/** What stands after it, which a read past its end would take. */
const AFTER = 'z';

const LENGTHS = ['min_length', 'max_length'];
const OPTIONS = [...LENGTHS, 'allow_parameters', 'types', 'suffixes'];

const FORMATS: Readonly<Record<string, Format>> = {
  'media-type': {
    options: OPTIONS,
    reasons: {
      NO_SLASH: false,
      MEDIA_RANGE: true,
      TYPE_LENGTH: true,
      TYPE_CHARACTER: true,
      SUBTYPE_LENGTH: true,
      SUBTYPE_CHARACTER: true,
      TRAILING_WHITESPACE: true,
      SEPARATOR: true,
      PARAMETER_NAME: true,
      UNCLOSED_QUOTE: true,
      QUOTED_PAIR: true,
      QUOTED_CHARACTER: true,
      NO_VALUE: true,
      DUPLICATE_PARAMETER: true,
    },
    constraints: OPTIONS,
    textConstraints: LENGTHS,
    writes: true,
  },
  'restricted-name': {
    options: [],
    reasons: {},
    constraints: [],
    writes: false,
    answersWhether: true,
  },
};

/** The option a constraint of the library names, as a case names it, or `undefined`. */
function optionOf(constraint: MediaTypeConstraint): string | undefined {
  return OPTIONS.find((option) => namesConstraint(constraint, option));
}

function optionsOf(c: HubCase): MediaTypeFormatOptions {
  const allowParameters = c.options?.allow_parameters;
  if (allowParameters !== undefined && typeof allowParameters !== 'boolean') {
    throw new TypeError('the option allow_parameters is no boolean');
  }
  // What is no number is the library's to refuse, which fails the case.
  const { min_length: minLength, max_length: maxLength } = c.options ?? {};
  const names = (option: string): readonly string[] | undefined => {
    const value = c.options?.[option];
    if (value === undefined) return undefined;
    if (!Array.isArray(value) || !value.every((name) => typeof name === 'string')) {
      throw new TypeError(`the option ${option} is no array of names`);
    }
    return value;
  };
  const types = names('types');
  const suffixes = names('suffixes');
  return {
    ...(minLength === undefined ? {} : { minLength: minLength as number }),
    ...(maxLength === undefined ? {} : { maxLength: maxLength as number }),
    ...(allowParameters === undefined ? {} : { allowParameters }),
    ...(types === undefined ? {} : { types }),
    ...(suffixes === undefined ? {} : { suffixes }),
  };
}

/**
 * A media type as a case states one. The parameters are made with `Object.fromEntries`, which
 * defines each as the object's own, whatever a name is.
 */
function valueOf(mediaType: MediaType): Json {
  const suffix = mediaTypeSuffix(mediaType);
  return {
    type: mediaType.type,
    subtype: mediaType.subtype,
    parameters: Object.fromEntries(mediaType.parameters.map(({ name, value }) => [name, value])),
    ...(suffix === undefined ? {} : { suffix }),
  };
}

/**
 * The library's media type made from a case's value. The library makes one by a read alone, so
 * this is the test's: the type, the subtype and the parameters in the order of their names, as
 * a read holds them. `suffix` is the subtype's own and is not taken.
 */
function mediaTypeOf(value: Json): MediaType {
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('the value is no object');
  }
  const { type, subtype, parameters } = value as Readonly<Record<string, Json>>;
  if (typeof type !== 'string' || typeof subtype !== 'string') {
    throw new TypeError('the value holds no type and subtype');
  }
  if (typeof parameters !== 'object' || Array.isArray(parameters)) {
    throw new TypeError('the value holds no parameters');
  }
  const pairs = Object.entries(parameters as Readonly<Record<string, Json>>)
    .map(([name, held]) => {
      if (typeof held !== 'string') throw new TypeError(`the parameter ${name} is no string`);
      return Object.freeze({ name, value: held });
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  // An object of the value's parts, as another build, another realm or a caller's data holds
  // one: the write's check takes it by its shape and grammar.
  return { type, subtype, parameters: pairs } as unknown as MediaType;
}

/**
 * The library's refusal of `text` as a case states one, its index restated in code points. An
 * index that is none of the text's, -1 or one inside a character, is no absent index:
 * `codePointIndex` throws, which fails the case.
 */
function syntaxOf(text: string, thrown: unknown): SyntaxRefusal | undefined {
  if (!(thrown instanceof MediaTypeSyntaxError)) return undefined;
  return {
    reason: thrown.reason,
    index: thrown.index === undefined ? undefined : codePointIndex(text, thrown.index),
  };
}

/** A syntax refusal of a range of `larger` that begins at `from`, its index restated as the range's. */
function rangeSyntaxOf(larger: string, from: number, thrown: unknown): SyntaxRefusal | undefined {
  if (!(thrown instanceof MediaTypeSyntaxError)) return undefined;
  return {
    reason: thrown.reason,
    index:
      thrown.index === undefined
        ? undefined
        : codePointIndex(larger, thrown.index) - codePointIndex(larger, from),
  };
}

/** The constraint of a refusal, as a case names it. */
function constraintOf(thrown: unknown): string | undefined {
  return thrown instanceof MediaTypeConstraintError ? optionOf(thrown.constraint) : undefined;
}

/** Where a read finds the `/` and the end of the subtype of the media type over `[from, to)`. */
interface Parts {
  readonly slash: number;
  readonly subtypeEnd: number;
}

/** The parts a value function is handed by a read of `[from, to)` of `text`, or `undefined`. */
function partsOf(
  format: MediaTypeFormat,
  text: string,
  from: number,
  to: number,
): (Parts & { readonly text: string; readonly from: number; readonly to: number }) | undefined {
  return format.tryReadValue(
    text,
    (handed, start, end, slash, subtypeEnd) => ({
      text: handed,
      from: start,
      to: end,
      slash,
      subtypeEnd,
    }),
    from,
    to,
  );
}

/**
 * What `format` writes of `value`: its canonical text, or, where that text's length breaks a bound
 * the text read was within, the canonical text itself once the refusal is held to its figures. A
 * bound on the length judges the text read, and the one exception of the write rule is it.
 */
function writtenBy(format: MediaTypeFormat, value: MediaType): string {
  const canonical = mediaTypeText(value);
  const outcome = outcomeOf(() => format.write(value));
  if ('value' in outcome) {
    if (outcome.value !== canonical) {
      throw new Error(
        `write answered ${JSON.stringify(outcome.value)}, and mediaTypeText ${JSON.stringify(canonical)}`,
      );
    }
    return outcome.value;
  }
  const thrown = outcome.thrown;
  const { minLength, maxLength } = format.options;
  const count = codePointLength(canonical);
  // The count is handed to the write's refusal, and the error holds the same figure.
  let handed: number | undefined;
  outcomeOf(() =>
    mediaTypeFormat({
      ...format.options,
      writeRefusal: {
        ...MEDIA_TYPE_WRITE_REFUSAL,
        length: (_format, _constraint, given) => {
          handed = given;
          return new Error('length');
        },
      },
    }).write(value),
  );
  if (
    thrown instanceof MediaTypeConstraintError &&
    handed === count &&
    thrown.count === count &&
    ((thrown.constraint === 'MIN_LENGTH' && count < minLength && thrown.bound === minLength) ||
      (thrown.constraint === 'MAX_LENGTH' && count > maxLength && thrown.bound === maxLength))
  ) {
    return canonical;
  }
  throw thrown;
}

function judgeMediaType(c: HubCase): string[] {
  const options = optionsOf(c);

  if (c.refused?.options === true) {
    const out: string[] = [];
    if (mediaTypeOptionViolations(options).length === 0) {
      out.push('mediaTypeOptionViolations found none, expected a refusal of the options');
    }
    const built = outcomeOf(() => mediaTypeFormat(options));
    if ('value' in built) {
      out.push('mediaTypeFormat made a format, expected a refusal of the options');
    } else if (!(built.thrown instanceof RangeError)) {
      out.push(`mediaTypeFormat threw ${describeThrown(built.thrown)}, expected a RangeError`);
    }
    return out;
  }

  if (c.value !== undefined) {
    return ['the case holds a value, and a media type is made only by a read'];
  }

  const text = c.input;
  if (text === undefined) return ['the case holds octets, and the format reads a text'];
  const out: string[] = [];
  if (mediaTypeOptionViolations(options).length > 0) {
    out.push('mediaTypeOptionViolations found one, and the case makes a format');
  }
  const format = mediaTypeFormat(options);
  out.push(...heldOptions(options, format.options));
  // A case with no option is asked of the standard format too: it is the format of no option.
  const formats: readonly (readonly [string, MediaTypeFormat])[] =
    c.options === undefined
      ? [
          ['STANDARD_MEDIA_TYPE_FORMAT', STANDARD_MEDIA_TYPE_FORMAT],
          ['format', format],
        ]
      : [['format', format]];
  const larger = `${BEFORE}${text}${AFTER}`;
  const from = BEFORE.length;
  const to = from + text.length;
  const parts = partsOf(format, text, 0, text.length);
  const { written: _written, ...unwritten } = c;
  for (const [name, each] of formats) {
    out.push(
      ...judgeRead<MediaType>(c, {
        raising: {
          [`${name}.read`]: () => each.read(text),
          [`${name}.readValue`]: () =>
            each.readValue(text, (...handed) => each.read(handed[0], handed[1], handed[2])),
          [`${name}.readString`]: () => each.read(each.readString(text)),
          // A write of a text is refused as the read refuses it, with the same reason and index.
          [`${name}.writeString`]: () => each.read(each.writeString(text)),
        },
        optional: {
          [`${name}.tryRead`]: () => each.tryRead(text),
          [`${name}.tryReadValue`]: () =>
            each.tryReadValue(text, (...handed) => each.read(handed[0], handed[1], handed[2])),
          [`${name}.tryReadString`]: () => {
            const read = each.tryReadString(text);
            return read === undefined ? undefined : each.read(read);
          },
        },
        boolean: {
          [`${name}.isValid`]: () => each.isValid(text),
          [`${name}.isWritableString`]: () => each.isWritableString(text),
        },
        syntax: (thrown) => rangeSyntaxOf(text, 0, thrown),
        constraint: constraintOf,
        differs: (value, accepted) => jsonDiffers(valueOf(value), accepted),
        write: (value) => writtenBy(each, value),
      }),
    );
    // The same of a range of a larger text: an index counts from the larger text's start. The
    // value read is written above, so these are given the case without its text written.
    out.push(
      ...judgeRead<MediaType>(unwritten, {
        raising: {
          [`${name}.read of a range`]: () => each.read(larger, from, to),
          [`${name}.readValue of a range`]: () =>
            each.readValue(larger, (handed, start, end) => each.read(handed, start, end), from, to),
          [`${name}.readString of a range`]: () => each.read(each.readString(larger, from, to)),
        },
        optional: {
          [`${name}.tryRead of a range`]: () => each.tryRead(larger, from, to),
        },
        boolean: {
          [`${name}.isValid of a range`]: () => each.isValid(larger, from, to),
        },
        syntax: (thrown) => rangeSyntaxOf(larger, from, thrown),
        constraint: constraintOf,
        differs: (value, accepted) => jsonDiffers(valueOf(value), accepted),
      }),
    );
  }

  // What the reads above do not ask: the parts a value function is handed, the text written by
  // parts, the judgement of a media type already read, each parameter by its name, and the text
  // written read back.
  if (c.accepted !== undefined) {
    out.push(...judgeParts(format, text, parts));
    const read = format.read(text);
    if (!Object.isFrozen(read) || !Object.isFrozen(read.parameters)) {
      out.push('the media type read is not frozen');
    }
    const broken = violationOf(format, read);
    if (broken !== undefined)
      out.push(`the judgement by the options answered ${broken}, expected none`);
    for (const { name, value } of read.parameters) {
      const found = mediaTypeParameter(read, name.toUpperCase());
      if (found !== value) {
        out.push(
          `mediaTypeParameter answered ${JSON.stringify(found)} for ${name}, expected ${JSON.stringify(value)}`,
        );
      }
    }
    const written = outcomeOf(() => writtenBy(format, read));
    if ('thrown' in written) {
      out.push(`the write threw ${describeThrown(written.thrown)} for the media type read`);
    } else {
      const again = mediaTypeFormat({ maxLength: 8192 }).tryRead(written.value);
      if (again === undefined || !mediaTypesEqual(read, again)) {
        out.push(
          `the text written reads to ${again === undefined ? 'nothing' : 'another media type'}`,
        );
      }
    }
    // The writer given the case's value alone, made by the test as a read would make it.
    const stated = mediaTypeOf(c.accepted);
    const fromValue = outcomeOf(() => writtenBy(format, stated));
    if ('thrown' in fromValue) {
      out.push(`of the value the case states, the write threw ${describeThrown(fromValue.thrown)}`);
    } else if (c.written !== undefined && fromValue.value !== c.written) {
      out.push(
        `of the value the case states, the write wrote ${JSON.stringify(fromValue.value)}, expected ${JSON.stringify(c.written)}`,
      );
    }
  } else if (c.refused?.constraint !== undefined && !LENGTHS.includes(c.refused.constraint)) {
    const { minLength, maxLength } = format.options;
    const read = outcomeOf(() => mediaTypeFormat({ minLength, maxLength }).read(text));
    if ('thrown' in read) {
      out.push(
        `a format of no other option threw ${describeThrown(read.thrown)}, and only an option refuses the text`,
      );
    } else {
      const broken = violationOf(format, read.value);
      const named = broken === undefined ? undefined : optionOf(broken);
      if (named !== c.refused.constraint) {
        out.push(
          `the judgement by the options answered ${broken ?? 'none'}, expected ${refusalText(c.refused)}`,
        );
      }
      // A write of the media type is refused for the option, as its read was.
      const written = outcomeOf(() => format.write(read.value));
      if ('value' in written || constraintOf(written.thrown) !== c.refused.constraint) {
        out.push(
          `the write of the media type answered ${'value' in written ? JSON.stringify(written.value) : describeThrown(written.thrown)}, expected ${refusalText(c.refused)}`,
        );
      }
    }
  }
  if (c.refused !== undefined && parts === undefined) {
    // A write by the parts a read would find is refused as the read is.
    const found = partsFound(text);
    const outcome = outcomeOf(() =>
      format.writeParts(larger, from, to, found.slash + from, found.subtypeEnd + from),
    );
    const refused = c.refused;
    if ('value' in outcome) {
      out.push(
        `format.writeParts wrote ${JSON.stringify(outcome.value)}, expected ${refusalText(refused)}`,
      );
    } else if (refused.reason !== undefined) {
      const syntax = rangeSyntaxOf(text, 0, outcome.thrown);
      if (syntax?.reason !== refused.reason || syntax.index !== refused.index) {
        out.push(
          `format.writeParts threw ${describeThrown(outcome.thrown)}, expected ${refusalText(refused)}`,
        );
      }
    } else if (constraintOf(outcome.thrown) !== refused.constraint) {
      out.push(
        `format.writeParts threw ${describeThrown(outcome.thrown)}, expected ${refusalText(refused)}`,
      );
    }
  }
  return out;
}

/** Where a read would find the `/` and the subtype's end, found as the grammar finds them. */
function partsFound(text: string): Parts {
  const slash = text.indexOf('/');
  if (slash < 0) return { slash: text.length, subtypeEnd: text.length };
  let end = slash + 1;
  while (end < text.length && !';\t '.includes(text.charAt(end))) end++;
  return { slash, subtypeEnd: end };
}

/**
 * The parts a value function is handed, held to where the grammar finds them, and the write by
 * those parts, of the text and of a range of a larger one: the text as given, which reads back to
 * the same parts.
 */
function judgeParts(
  format: MediaTypeFormat,
  text: string,
  parts: ReturnType<typeof partsOf>,
): string[] {
  if (parts === undefined) return ['the value function was handed nothing of a text accepted'];
  const out: string[] = [];
  const found = partsFound(text);
  if (parts.text !== text || parts.from !== 0 || parts.to !== text.length) {
    out.push('the value function was handed another text or range');
  }
  if (parts.slash !== found.slash || parts.subtypeEnd !== found.subtypeEnd) {
    out.push(
      `the value function was handed the parts ${String(parts.slash)} and ${String(parts.subtypeEnd)}, expected ${String(found.slash)} and ${String(found.subtypeEnd)}`,
    );
  }
  const larger = `${BEFORE}${text}${AFTER}`;
  const from = BEFORE.length;
  const ranged = partsOf(format, larger, from, from + text.length);
  if (ranged?.slash !== parts.slash + from || ranged.subtypeEnd !== parts.subtypeEnd + from) {
    out.push("the value function was handed parts of a range that are not the text's, moved");
  }
  for (const [name, write] of [
    [
      'format.writeParts',
      () => format.writeParts(text, 0, text.length, parts.slash, parts.subtypeEnd),
    ],
    [
      'format.writeParts of a range',
      () =>
        format.writeParts(
          larger,
          from,
          from + text.length,
          parts.slash + from,
          parts.subtypeEnd + from,
        ),
    ],
  ] as const) {
    const written = outcomeOf(write);
    if ('thrown' in written) {
      out.push(`${name} threw ${describeThrown(written.thrown)}, expected the text`);
    } else if (written.value !== text) {
      out.push(`${name} wrote ${JSON.stringify(written.value)}, expected the text as given`);
    }
  }
  if (!format.isWritableParts(text, 0, text.length, parts.slash, parts.subtypeEnd)) {
    out.push('format.isWritableParts answered false of the parts a read found');
  }
  return out;
}

/**
 * The options as a format holds them: `minLength`, `maxLength` and `allowParameters` stated, and
 * each list as it was given, absent where it was not.
 */
function heldOptions(
  given: MediaTypeFormatOptions,
  held: ResolvedMediaTypeFormatOptions,
): string[] {
  const out: string[] = [];
  if (!Object.isFrozen(held)) out.push('format.options is not frozen');
  if (held.allowParameters !== (given.allowParameters ?? true)) {
    out.push(`format.options holds allowParameters ${String(held.allowParameters)}`);
  }
  if (held.minLength !== (given.minLength ?? 0)) {
    out.push(`format.options holds minLength ${String(held.minLength)}`);
  }
  if (held.maxLength !== (given.maxLength ?? 1024)) {
    out.push(`format.options holds maxLength ${String(held.maxLength)}`);
  }
  for (const option of ['types', 'suffixes'] as const) {
    const list = held[option];
    const stated = given[option];
    if (stated === undefined ? option in held : JSON.stringify(list) !== JSON.stringify(stated)) {
      out.push(
        `format.options holds ${option} ${JSON.stringify(list)}, given ${JSON.stringify(stated)}`,
      );
    }
  }
  if (Object.keys(held).some((key) => key.endsWith('Refusal'))) {
    out.push('format.options holds a refusal');
  }
  return out;
}

/**
 * A name alone. The format answers whether, and so do the library's judge and each option that
 * takes a name: a type given to the options is the name, and a suffix the name holding no `+`.
 * The README says a name that is not one is refused as a media type's type would be, so
 * `NAME/x` is asked too, where the name holds no `/` and is not `*`: read where the name is one,
 * and refused for the type's length or its characters where it is not.
 */
function judgeName(c: HubCase): string[] {
  const name = c.input;
  if (name === undefined) return ['the case holds no input, and the format reads a text'];
  const accepts = c.accepted === true;
  const out: string[] = [];

  const answered = outcomeOf(() => isMediaTypeName(name));
  if ('thrown' in answered) {
    out.push(`isMediaTypeName threw ${describeThrown(answered.thrown)}, and it raises nothing`);
  } else if (answered.value !== accepts) {
    out.push(`isMediaTypeName answered ${String(answered.value)}`);
  }

  const asOptions: [string, MediaTypeFormatOptions, boolean][] = [
    ['types', { types: [name] }, accepts],
    ['suffixes', { suffixes: [name] }, accepts && !name.includes('+')],
  ];
  for (const [option, options, taken] of asOptions) {
    if ((mediaTypeOptionViolations(options).length === 0) !== taken) {
      out.push(`mediaTypeOptionViolations ${taken ? 'refused' : 'took'} the name in ${option}`);
    }
    const built = outcomeOf(() => mediaTypeFormat(options));
    if ('value' in built !== taken) {
      out.push(`mediaTypeFormat ${taken ? 'refused' : 'took'} the name in ${option}`);
    } else if ('thrown' in built && !(built.thrown instanceof RangeError)) {
      out.push(`mediaTypeFormat threw ${describeThrown(built.thrown)}, expected a RangeError`);
    }
  }

  if (name.includes('/') || name === '*') return out;
  const text = `${name}/x`;
  const read = outcomeOf(() => STANDARD_MEDIA_TYPE_FORMAT.read(text));
  if ('value' in read) {
    if (!accepts) out.push('as a type it was accepted, and the name is none');
  } else {
    const syntax = syntaxOf(text, read.thrown);
    if (syntax === undefined) {
      out.push(`as a type it threw ${describeThrown(read.thrown)}`);
    } else if (accepts || !AS_A_TYPE.includes(syntax.reason)) {
      out.push(`as a type it was refused with ${refusalText(syntax)}, ${expectedAsType(accepts)}`);
    }
  }
  return out;
}

/** The reasons a type that is no name is refused for. */
const AS_A_TYPE: readonly string[] = ['TYPE_LENGTH', 'TYPE_CHARACTER'];

function expectedAsType(accepts: boolean): string {
  return accepts ? 'and the name is one' : `expected ${AS_A_TYPE.join(' or ')}`;
}

function judge(c: HubCase): readonly string[] {
  if (c.format in FIELD_FORMATS) return judgeField(c);
  if (c.format in ACCEPT_FORMATS) return judgeAccept(c);
  return c.format === 'restricted-name' ? judgeName(c) : judgeMediaType(c);
}

/** The capabilities this port lacks, as the hub's `docs/differences.md` states them. */
const LACKS: Declarations = {
  octets: 'every read takes a string, and none takes octets',
};

/** What the suite comes to at the pinned commit. It changes with the pin. */
const COUNTS: Counts = { run: 17452, skipped: { octets: 471 } };

describeHubSuite(
  'ltr8-http',
  { ...FORMATS, ...FIELD_FORMATS, ...ACCEPT_FORMATS },
  judge,
  COUNTS,
  {},
  LACKS,
);

/**
 * The README's list of limits, mapped onto this library's kinds of refusal: it has no limit kind,
 * so the list is empty, and no case is refused for a limit.
 */
describe(`ltr8-http's limits`, () => {
  const where = hubCases('ltr8-http');
  it.skipIf('missing' in where)('are none, so no case is refused for one', () => {
    if ('missing' in where) return;
    expect(suiteLimits(where.directory)).toEqual([]);
  });
});
