import {
  AcceptConstraintError,
  acceptFormat,
  AcceptSyntaxError,
  acceptText,
  acceptWeight,
  FieldSyntaxError,
  isFieldName,
  isFieldValue,
  isMediaTypeName,
  isOwsChar,
  isQuotedString,
  isTchar,
  isToken,
  listElementEnd,
  listElementStart,
  MediaTypeConstraintError,
  mediaTypeFormat,
  mediaTypeOptionViolations,
  mediaTypeSuffix,
  MediaTypeSyntaxError,
  mediaTypeText,
  owsEnd,
  owsStart,
  parseFieldValue,
  parseQuotedString,
  STANDARD_ACCEPT_FORMAT,
  STANDARD_MEDIA_TYPE_FORMAT,
  tokenEnd,
  tokenOrQuotedString,
  tokenStart,
  tryParseFieldValue,
  tryParseQuotedString,
  type Accept,
  type AcceptFormatOptions,
  type AcceptReadRefusal,
  type AcceptWriteRefusal,
  type MediaRange,
  type MediaType,
  type MediaTypeFormatOptions,
  type MediaTypeReadRefusal,
  type MediaTypeValue,
  type MediaTypeWriteRefusal,
} from '../../src/index.js';
import {
  type Adapter,
  codePointIndex,
  type Counts,
  type FormatAdapter,
  type HubCase,
  isFields,
  type Json,
  jsonDiffers,
  type Listing,
  noteAsked,
  type Options,
  outcomeOf,
  type PortRefusal,
  type RefusalKind,
  walk,
} from './suite.js';

/**
 * ltr8-http's adapter for the shared reader of `suite.ts`: what the hub's README lists of each of
 * its eighteen formats, how this port asks each, with its own refusals and, where it takes them,
 * with the reader's caller refusals, and what each read and write answers as a case states it.
 *
 * `media-type` is `mediaTypeFormat`'s, and `media-range` and `accept` are `acceptFormat`'s, each
 * asked through the members of its own and holding the other's as unasked. The questions of the
 * field grammar and of `Accept` that are functions, and no format, are asked as a format whose
 * members are those functions: `tchar` and `ows-char` given the input's one code point, the four
 * runs answering an index that the adapter states in code points from the larger text's start, as
 * the README asks, `accept-weight` writing its weight as decimal digits, and `list-elements`
 * walked by its two functions beside the format (`more`). The field grammar takes no caller
 * refusal, so its formats are asked of none (`callerRefusals`).
 */

type Fields = Readonly<Record<string, Json>>;

const LENGTHS = ['min_length', 'max_length'];
const MEDIA_TYPE_OPTIONS = [...LENGTHS, 'allow_parameters', 'types', 'suffixes'];

const MEDIA_TYPE_REASONS = {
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
};

const ACCEPT_REASONS = {
  NO_SLASH: true,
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
  WEIGHT: true,
};

const QUOTED_STRING_REASONS = {
  NO_OPENING_QUOTE: true,
  UNCLOSED_QUOTE: true,
  QUOTED_PAIR: true,
  QUOTED_CHARACTER: true,
  AFTER_CLOSING_QUOTE: true,
};

const FIELD_VALUE_REASONS = {
  LEADING_WHITESPACE: true,
  CR_LF_OR_NUL: true,
  CONTROL: true,
  BEYOND_ASCII: true,
  TRAILING_WHITESPACE: true,
};

/** A listing of a format that answers whether, of no option. */
const WHETHER: Listing = {
  options: [],
  reasons: {},
  constraints: [],
  writes: false,
  answersWhether: true,
};

/** A listing of a format of no option, no refusal and no write. */
const ANSWERS: Listing = { options: [], reasons: {}, constraints: [], writes: false };

/**
 * The times the adapter itself called each function of the package, by the function's name: every
 * call it makes of the package, beside the members of a format that the reader calls. The
 * adapter's tests hold each figure, and which cases call each.
 */
export const CALLED = new Map<string, number>();

/** `fn`, which notes in {@link CALLED} its own name, or `name`, at each call, and then is called. */
function recorded<A extends readonly unknown[], R>(
  fn: (...args: A) => R,
  name: string = fn.name,
): (...args: A) => R {
  return (...args) => {
    CALLED.set(name, (CALLED.get(name) ?? 0) + 1);
    return fn(...args);
  };
}

const mediaTypeFormatOf = recorded(mediaTypeFormat);
const acceptFormatOf = recorded(acceptFormat);
const violationsOf = recorded(mediaTypeOptionViolations);
const suffixOf = recorded(mediaTypeSuffix);
const textOf = recorded(mediaTypeText);
const acceptTextOf = recorded(acceptText);
const weightOf = recorded(acceptWeight);
const standardAccept = recorded(
  (given: string) => STANDARD_ACCEPT_FORMAT.read(given),
  'STANDARD_ACCEPT_FORMAT.read',
);
const standardMediaType = recorded(
  (given: string) => STANDARD_MEDIA_TYPE_FORMAT.read(given),
  'STANDARD_MEDIA_TYPE_FORMAT.read',
);

/** A refusal the reader's caller refusals give, holding what the library handed them. */
export class CallerRefusal extends Error {
  constructor(readonly refusal: PortRefusal) {
    super('the reader’s caller refusal');
  }
}

/** The figures a caller refusal is handed, each `undefined` where the library hands none. */
interface Handed {
  readonly index?: number | undefined;
  readonly count?: number | undefined;
  readonly bound?: number | undefined;
}

function caller(kind: RefusalKind, name: string, more: Handed = {}): CallerRefusal {
  const handed = Object.fromEntries(Object.entries(more).filter(([, held]) => held !== undefined));
  return new CallerRefusal({ kind, name, ...handed, caller: true });
}

/** The reader's refusals of a media type's format: each answers what it is handed. */
const MEDIA_TYPE_READ: MediaTypeReadRefusal = {
  syntax: (_t, _f, _to, _format, reason, index) => caller('syntax', reason, { index }),
  length: (_t, _f, _to, _format, constraint, count, bound) =>
    caller('constraint', constraint, { count, bound }),
  constraint: (_t, _f, _to, _format, constraint) => caller('constraint', constraint),
};

const MEDIA_TYPE_WRITE: MediaTypeWriteRefusal = {
  syntax: (_text, _format, reason, index) => caller('syntax', reason, { index }),
  length: (_format, constraint, count, bound) => caller('constraint', constraint, { count, bound }),
  constraint: (_text, _format, constraint) => caller('constraint', constraint),
};

/** The reader's refusals of an `Accept` format. */
const ACCEPT_READ: AcceptReadRefusal = {
  syntax: (_t, _f, _to, _format, reason, index) => caller('syntax', reason, { index }),
  length: (_t, _f, _to, _format, constraint, count, bound) =>
    caller('constraint', constraint, { count, bound }),
};

const ACCEPT_WRITE: AcceptWriteRefusal = {
  syntax: (_text, _format, reason, index) => caller('syntax', reason, { index }),
  length: (_format, constraint, count, bound) => caller('constraint', constraint, { count, bound }),
};

/**
 * The index, the count and the bound an error holds, each wherever it holds one, of any kind of
 * refusal: so that one where none is due fails the case, and is not dropped here.
 */
export function figuresOf(thrown: Error): Pick<PortRefusal, 'index' | 'count' | 'bound'> {
  const out: { index?: number; count?: number; bound?: number | bigint } = {};
  for (const key of ['index', 'count', 'bound'] as const) {
    const held: unknown = Reflect.get(thrown, key);
    if (held === undefined) continue;
    if (typeof held !== 'number' && !(key === 'bound' && typeof held === 'bigint')) {
      throw new TypeError(`the refusal's ${key} is no number`);
    }
    out[key] = held as number;
  }
  return out;
}

/** The library's refusal, or the reader's, in what a media type's or an `Accept` format threw. */
function formatRefusal(thrown: unknown): PortRefusal | undefined {
  if (thrown instanceof CallerRefusal) return thrown.refusal;
  if (thrown instanceof MediaTypeSyntaxError || thrown instanceof AcceptSyntaxError) {
    return { kind: 'syntax', name: thrown.reason, ...figuresOf(thrown), caller: false };
  }
  if (thrown instanceof MediaTypeConstraintError || thrown instanceof AcceptConstraintError) {
    return { kind: 'constraint', name: thrown.constraint, ...figuresOf(thrown), caller: false };
  }
  return undefined;
}

/** The library's refusal in what a read of the field grammar threw: a syntax refusal. */
function fieldRefusal(thrown: unknown): PortRefusal | undefined {
  return thrown instanceof FieldSyntaxError
    ? { kind: 'syntax', name: thrown.reason, ...figuresOf(thrown), caller: false }
    : undefined;
}

/** The library's refusal of a value the writer cannot write: its reason and its index. */
function writerRefusal(thrown: unknown): PortRefusal | undefined {
  return thrown instanceof FieldSyntaxError
    ? { kind: 'unwritable', name: thrown.reason, ...figuresOf(thrown), caller: false }
    : undefined;
}

/** What making a format threw, where the options make none: a `RangeError` of the factory. */
function refusesOptions(thrown: unknown): boolean {
  return (
    thrown instanceof RangeError &&
    !(thrown instanceof MediaTypeConstraintError) &&
    !(thrown instanceof AcceptConstraintError)
  );
}

function fieldsOf(value: Json): Fields {
  if (!isFields(value)) throw new TypeError('the value is no object of fields');
  return value;
}

function text(fields: Fields, name: string): string {
  const held = fields[name];
  if (typeof held !== 'string') throw new TypeError(`the field ${name} is no text`);
  return held;
}

function integer(fields: Fields, name: string): number {
  const held = fields[name];
  if (typeof held !== 'number') throw new TypeError(`the field ${name} is no integer`);
  return held;
}

/** A case's lengths, as the library's options. What is no number is the library's to refuse. */
function lengths(options: Options): { minLength?: number; maxLength?: number } {
  const { min_length: minLength, max_length: maxLength } = options;
  return {
    ...(minLength === undefined ? {} : { minLength: minLength as number }),
    ...(maxLength === undefined ? {} : { maxLength: maxLength as number }),
  };
}

/** A case's options of a media type, as the library's. */
function mediaTypeOptions(options: Options = {}): MediaTypeFormatOptions {
  const allowParameters = options.allow_parameters;
  if (allowParameters !== undefined && typeof allowParameters !== 'boolean') {
    throw new TypeError('the option allow_parameters is no boolean');
  }
  const names = (option: string): readonly string[] | undefined => {
    const held = options[option];
    if (held === undefined) return undefined;
    if (!Array.isArray(held) || !held.every((name) => typeof name === 'string')) {
      throw new TypeError(`the option ${option} is no array of names`);
    }
    return held;
  };
  const types = names('types');
  const suffixes = names('suffixes');
  return {
    ...lengths(options),
    ...(allowParameters === undefined ? {} : { allowParameters }),
    ...(types === undefined ? {} : { types }),
    ...(suffixes === undefined ? {} : { suffixes }),
  };
}

function acceptOptions(options: Options = {}): AcceptFormatOptions {
  return lengths(options);
}

/** A value's parameters as a case states them: an object of each name to its value. */
function parametersFields(parameters: MediaType['parameters']): Json {
  return Object.fromEntries(parameters.map(({ name, value }) => [name, value]));
}

/** The parameters of a case's value, as a read holds them: in the order of their names. */
function parametersOf(held: Json): MediaType['parameters'] {
  const object = fieldsOf(held);
  return Object.entries(object)
    .map(([name, value]) => {
      if (typeof value !== 'string') throw new TypeError(`the parameter ${name} is no text`);
      return Object.freeze({ name, value });
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** A media type as a case states one, its suffix with it where its subtype has a `+`. */
function mediaTypeFields(held: unknown): Json {
  const mediaType = held as MediaType;
  const suffix = suffixOf(mediaType);
  return {
    type: mediaType.type,
    subtype: mediaType.subtype,
    parameters: parametersFields(mediaType.parameters),
    ...(suffix === undefined ? {} : { suffix }),
  };
}

/**
 * The port's media type of a case's value: an object of its parts, as another build or a caller's
 * data holds one, which a write takes by its shape and grammar. `suffix` is the subtype's own.
 */
function mediaTypeOf(value: Json): MediaType {
  const fields = fieldsOf(value);
  return {
    type: text(fields, 'type'),
    subtype: text(fields, 'subtype'),
    parameters: parametersOf(fields.parameters ?? {}),
  } as unknown as MediaType;
}

function rangeFields(held: unknown): Json {
  const range = held as MediaRange;
  return {
    type: range.type,
    subtype: range.subtype,
    parameters: parametersFields(range.parameters),
    weight: range.weight,
  };
}

function rangeOf(value: Json): MediaRange {
  const fields = fieldsOf(value);
  return {
    type: text(fields, 'type'),
    subtype: text(fields, 'subtype'),
    parameters: parametersOf(fields.parameters ?? {}),
    weight: integer(fields, 'weight'),
  } as unknown as MediaRange;
}

function acceptFields(held: unknown): Json {
  return (held as Accept).ranges.map(rangeFields);
}

function acceptOf(value: Json): Accept {
  if (!Array.isArray(value)) throw new TypeError('the value is no array of ranges');
  return { ranges: (value as readonly Json[]).map(rangeOf) } as unknown as Accept;
}

/** The text as given, which a read of the text as given answers. */
const same = (answer: unknown): Json => answer as Json;
const asGiven = (_accepted: Json, given: string): Json => given;

/** Characters about a media type, a range or a field: one beyond U+FFFF, and a name's. */
const ABOUT_NAME = { before: '\u{1F600}z', after: 'z' };

/**
 * The value function a media type's `readValue` is handed: the text read over its range, and the
 * type and the subtype where the parts it is handed stand.
 */
const PARTS: MediaTypeValue<Json> = (given, from, to, slash, subtypeEnd) => ({
  text: given.slice(from, to),
  type: given.slice(from, slash),
  subtype: given.slice(slash + 1, subtypeEnd),
});

/** What `readValue` is asked to answer: the text read, and the type and subtype a read holds. */
function partsAnswer(answer: unknown): Json {
  const held = fieldsOf(answer as Json);
  return {
    text: held.text ?? 'none',
    type: typeof held.type === 'string' ? held.type.toLowerCase() : 'none',
    subtype: typeof held.subtype === 'string' ? held.subtype.toLowerCase() : 'none',
  };
}

function partsExpected(accepted: Json, given: string): Json {
  const held = fieldsOf(accepted);
  return { text: given, type: held.type ?? 'none', subtype: held.subtype ?? 'none' };
}

/** Before and after the canonical text a write by parts is given as a range of. */
const PARTS_BEFORE = '\u{1F600}(';
const PARTS_AFTER = ')';

const MEDIA_TYPE: FormatAdapter = {
  listing: {
    options: MEDIA_TYPE_OPTIONS,
    reasons: MEDIA_TYPE_REASONS,
    constraints: MEDIA_TYPE_OPTIONS,
    textConstraints: LENGTHS,
    writes: true,
  },
  factory: mediaTypeFormat.name,
  make: (options, asCaller) =>
    mediaTypeFormatOf({
      ...mediaTypeOptions(options),
      ...(asCaller ? { readRefusal: MEDIA_TYPE_READ, writeRefusal: MEDIA_TYPE_WRITE } : {}),
    }),
  standard: { name: 'STANDARD_MEDIA_TYPE_FORMAT', format: STANDARD_MEDIA_TYPE_FORMAT },
  refusesOptions,
  violations: {
    name: mediaTypeOptionViolations.name,
    refuses: (options) => violationsOf(mediaTypeOptions(options)).length > 0,
  },
  reads: [
    { name: 'read', kind: 'raising' },
    { name: 'tryRead', kind: 'quiet' },
    {
      name: 'readValue',
      kind: 'raising',
      extra: [PARTS],
      answer: partsAnswer,
      expected: partsExpected,
    },
    {
      name: 'tryReadValue',
      kind: 'quiet',
      extra: [PARTS],
      answer: partsAnswer,
      expected: partsExpected,
    },
    { name: 'readString', kind: 'raising', answer: same, expected: asGiven },
    { name: 'tryReadString', kind: 'quiet', answer: same, expected: asGiven },
    { name: 'isValid', kind: 'whether' },
  ],
  writes: [
    { name: 'write', check: 'isWritable', args: (_fields, held) => [held] },
    {
      // The canonical text, as a range of a larger text, with its parts where a read finds them.
      name: 'writeParts',
      check: 'isWritableParts',
      args: (_fields, held) => {
        const mediaType = held as MediaType;
        const written = textOf(mediaType);
        const from = PARTS_BEFORE.length;
        const slash = from + mediaType.type.length;
        return [
          `${PARTS_BEFORE}${written}${PARTS_AFTER}`,
          from,
          from + written.length,
          slash,
          slash + 1 + mediaType.subtype.length,
        ];
      },
    },
  ],
  writeText: { name: 'writeString', check: 'isWritableString' },
  refusal: formatRefusal,
  value: mediaTypeOf,
  valueFields: mediaTypeFields,
  readsOctets: false,
  around: ABOUT_NAME,
};

/** Why each of an `Accept` format's members is not asked of a range, or of a field. */
const FIELD_MEMBERS = {
  read: 'a field’s, asked by `accept`',
  tryRead: 'a field’s, asked by `accept`',
  readString: 'a field’s, asked by `accept`',
  tryReadString: 'a field’s, asked by `accept`',
  isValid: 'a field’s, asked by `accept`',
  write: 'a field’s, asked by `accept`',
  isWritable: 'a field’s, asked by `accept`',
  writeString: 'a field’s, asked by `accept`',
  isWritableString: 'a field’s, asked by `accept`',
};

const RANGE_MEMBERS = {
  readMediaRange: 'a range’s, asked by `media-range`',
  tryReadMediaRange: 'a range’s, asked by `media-range`',
  isValidMediaRange: 'a range’s, asked by `media-range`',
  writeMediaRange: 'a range’s, asked by `media-range`',
  isWritableMediaRange: 'a range’s, asked by `media-range`',
};

const ACCEPT_LISTING: Listing = {
  options: LENGTHS,
  reasons: ACCEPT_REASONS,
  constraints: LENGTHS,
  textConstraints: LENGTHS,
  writes: true,
};

function makeAccept(options: Options | undefined, asCaller: boolean): object {
  return acceptFormatOf({
    ...acceptOptions(options),
    ...(asCaller ? { readRefusal: ACCEPT_READ, writeRefusal: ACCEPT_WRITE } : {}),
  });
}

const ACCEPT_STANDARD = { name: 'STANDARD_ACCEPT_FORMAT', format: STANDARD_ACCEPT_FORMAT };

const MEDIA_RANGE: FormatAdapter = {
  listing: ACCEPT_LISTING,
  factory: acceptFormat.name,
  make: makeAccept,
  standard: ACCEPT_STANDARD,
  refusesOptions,
  reads: [
    { name: 'readMediaRange', kind: 'raising' },
    { name: 'tryReadMediaRange', kind: 'quiet' },
    { name: 'isValidMediaRange', kind: 'whether' },
  ],
  writes: [{ name: 'writeMediaRange', check: 'isWritableMediaRange', args: (_f, held) => [held] }],
  unasked: FIELD_MEMBERS,
  refusal: formatRefusal,
  value: rangeOf,
  valueFields: rangeFields,
  readsOctets: false,
  around: ABOUT_NAME,
};

const ACCEPT: FormatAdapter = {
  listing: ACCEPT_LISTING,
  factory: acceptFormat.name,
  make: makeAccept,
  standard: ACCEPT_STANDARD,
  refusesOptions,
  reads: [
    { name: 'read', kind: 'raising' },
    { name: 'tryRead', kind: 'quiet' },
    { name: 'readString', kind: 'raising', answer: same, expected: asGiven },
    { name: 'tryReadString', kind: 'quiet', answer: same, expected: asGiven },
    { name: 'isValid', kind: 'whether' },
  ],
  writes: [{ name: 'write', check: 'isWritable', args: (_f, held) => [held] }],
  writeText: { name: 'writeString', check: 'isWritableString' },
  unasked: RANGE_MEMBERS,
  refusal: formatRefusal,
  value: acceptOf,
  valueFields: acceptFields,
  readsOctets: false,
  around: ABOUT_NAME,
};

/**
 * `accept-text`: the canonical text of the field read, asked of every read of `accept` that answers
 * a value, written by `acceptText`; the reads of the text as given answer it as given, and the
 * check whether it reads.
 */
const canonical = (answer: unknown): Json => acceptTextOf(answer as Accept);

const ACCEPT_TEXT: FormatAdapter = {
  listing: ANSWERS,
  factory: acceptFormat.name,
  make: makeAccept,
  standard: ACCEPT_STANDARD,
  refusesOptions,
  reads: [
    { name: 'read', kind: 'raising', answer: canonical },
    { name: 'tryRead', kind: 'quiet', answer: canonical },
    { name: 'readString', kind: 'raising', answer: same, expected: asGiven },
    { name: 'tryReadString', kind: 'quiet', answer: same, expected: asGiven },
  ],
  unasked: {
    ...RANGE_MEMBERS,
    isValid:
      'asked by `accept`: every text of `accept-text` is a field, which no wrong answer moves',
    write: 'the text of a value read, asked by `accept`, whose `written` it is',
    isWritable: 'asked by `accept`',
    writeString: 'asked by `accept`',
    isWritableString: 'asked by `accept`',
  },
  refusal: formatRefusal,
  readsOctets: false,
  around: ABOUT_NAME,
};

/**
 * `accept-weight`: the weight a field gives a media type, `acceptWeight`'s, which the reader asks
 * as a write of the case's value, the weight written as its decimal digits.
 */
const WEIGHT_FUNCTIONS = Object.freeze({
  acceptWeight: (accept: Accept, mediaType: MediaType): string =>
    String(weightOf(accept, mediaType)),
});

const ACCEPT_WEIGHT: FormatAdapter = {
  listing: { options: [], reasons: {}, constraints: [], writes: true },
  factory: 'the weight function',
  make: functions(WEIGHT_FUNCTIONS),
  refusesOptions: () => false,
  reads: [],
  writes: [
    {
      name: 'acceptWeight',
      args: (_fields, held) => {
        const { accept, mediaType } = held as { accept: Accept; mediaType: MediaType };
        return [accept, mediaType];
      },
    },
  ],
  refusal: () => undefined,
  // The field read by `accept` and the media type by `media-type`, each with no option.
  value: (fields) => {
    const held = fieldsOf(fields);
    return {
      accept: standardAccept(text(held, 'accept')),
      mediaType: standardMediaType(text(held, 'media_type')),
    };
  },
  callerRefusals: false,
  readsOctets: false,
  around: ABOUT_NAME,
};

/** The functions of a question of the field grammar, as the reader asks a format's members. */
function functions(
  of: Readonly<Record<string, (...args: never[]) => unknown>>,
): (options: Options | undefined, asCaller: boolean) => object {
  const frozen = Object.freeze({ ...of });
  return (_options, asCaller) => {
    if (asCaller) throw new TypeError('the functions take no caller’s refusal');
    return frozen;
  };
}

/** A question of the field grammar that answers whether a text is of it, whole or of a range. */
function whether(
  name: string,
  member: (text: string, from?: number, to?: number) => boolean,
  around: { before: string; after: string },
): FormatAdapter {
  return {
    listing: WHETHER,
    factory: `the function ${name}`,
    make: functions({ [name]: member }),
    refusesOptions: () => false,
    reads: [{ name, kind: 'whether' }],
    refusal: () => undefined,
    callerRefusals: false,
    readsOctets: false,
    around,
  };
}

/**
 * A question of one code point: the port's function given the input's one, two units beyond
 * U+FFFF, as the README says a port of UTF-16 gives it.
 */
function ofCodePoint(name: string, member: (c: number) => boolean): FormatAdapter {
  return {
    listing: WHETHER,
    factory: `the function ${name}`,
    make: functions({ [name]: (given: string) => member(given.codePointAt(0) ?? -1) }),
    refusesOptions: () => false,
    reads: [{ name, kind: 'whether', ranged: false }],
    refusal: () => undefined,
    callerRefusals: false,
    readsOctets: false,
    around: { before: '', after: '' },
  };
}

/**
 * `index`, the port's index into `given` in UTF-16 units, as the case states one: in code points,
 * from the start of the range `[from, to)` the read was given. One outside the range, or inside a
 * surrogate pair, throws.
 */
export function rangeIndex(given: string, from: number, to: number, index: number): number {
  return codePointIndex(given.slice(from, to), index - from);
}

/**
 * A question of the field grammar that answers an index: the port's, in UTF-16 units into the
 * text given, stated in code points from the range's start, as the README asks a port of another
 * unit to convert it.
 */
function ofIndex(
  name: string,
  member: (text: string, from?: number, to?: number) => number,
  around: { before: string; after: string },
): FormatAdapter {
  const converted = (given: string, from?: number, to?: number): number => {
    const start = from ?? 0;
    const end = to ?? given.length;
    return rangeIndex(given, start, end, member(given, from, to));
  };
  return {
    listing: ANSWERS,
    factory: `the function ${name}`,
    make: functions({ [name]: converted }),
    refusesOptions: () => false,
    reads: [{ name, kind: 'raising', answer: same }],
    refusal: () => undefined,
    callerRefusals: false,
    readsOctets: false,
    around,
  };
}

/** About a token, a field name and a run of `tchar`: a `tchar`, and before it one beyond U+FFFF. */
const ABOUT_TOKEN = { before: '\u{1D400}a', after: 'a' };
/**
 * About the run of `tchar` that ends a text: a `tchar` before, and after it none, so that a read
 * to the larger text's end finds an empty run there, where a `tchar` would leave the start as it is.
 */
const ABOUT_TOKEN_START = { before: '\u{1D400}a', after: ' ' };
/** About a run of whitespace and a field value: a space. */
const ABOUT_SPACE = { before: '\u{1D400} ', after: ' ' };
/** About the run of whitespace that ends a text: a space before, and after it no space. */
const ABOUT_SPACE_START = { before: '\u{1D400} ', after: 'a' };
/** About a quoted string: a `"`. */
const ABOUT_QUOTE = { before: '\u{1D400}"', after: '"' };
/** About a list: a comma and an element, which a walk begun before or run past the range finds. */
export const ABOUT_LIST = { before: '\u{1F600}a,', after: ',a' };

/** A read of the field grammar that refuses, by its three functions. */
function refusing(
  names: readonly [string, string, string],
  members: readonly [
    (text: string, from?: number, to?: number) => string,
    (text: string, from?: number, to?: number) => string | undefined,
    (text: string, from?: number, to?: number) => boolean,
  ],
  reasons: Readonly<Record<string, boolean>>,
  around: { before: string; after: string },
): FormatAdapter {
  const [raising, quiet, check] = names;
  return {
    listing: { options: [], reasons, constraints: [], writes: false },
    factory: `the functions ${names.join(', ')}`,
    make: functions({ [raising]: members[0], [quiet]: members[1], [check]: members[2] }),
    refusesOptions: () => false,
    reads: [
      { name: raising, kind: 'raising', answer: same },
      { name: quiet, kind: 'quiet', answer: same },
      { name: check, kind: 'whether' },
    ],
    refusal: fieldRefusal,
    callerRefusals: false,
    readsOctets: false,
    around,
  };
}

const TOKEN_OR_QUOTED_STRING: FormatAdapter = {
  listing: { options: [], reasons: {}, constraints: [], writes: true },
  factory: 'the function tokenOrQuotedString',
  make: functions({ tokenOrQuotedString }),
  refusesOptions: () => false,
  reads: [],
  writes: [{ name: 'tokenOrQuotedString', args: (fields) => [fields] }],
  refusal: writerRefusal,
  value: (fields) => {
    if (typeof fields !== 'string') throw new TypeError('the value is no text');
    return fields;
  },
  callerRefusals: false,
  readsOctets: false,
  around: { before: '', after: '' },
};

/** The list's elements, each its `from` and `to`, walked by the port's two functions. */
type ListWalk = (text: string, from: number, to: number) => readonly Json[];

/**
 * The elements of `[from, to)` of `given` as `start` and `end` find them, each in code points from
 * the range's start; a walk that would not end is a fault of the library, thrown.
 */
export function listElements(start: typeof listElementStart, end: typeof listElementEnd): ListWalk {
  return (given, from, to) =>
    walk(from, to, (at) => {
      const first = start(given, at, to);
      return first >= to ? undefined : { start: first, end: end(given, first, to) };
    }).map((part) => ({
      from: rangeIndex(given, from, to, part.start),
      to: rangeIndex(given, from, to, part.end),
    }));
}

/**
 * `list-elements`: the list walked by `listElementStart` and `listElementEnd`, of the whole text
 * and of a range of a larger one, beside the format, as the shared reader's `more` asks it. The
 * walk's functions are given, so that a test plants a wrong one.
 */
export function listElementsFormat(
  start: typeof listElementStart = listElementStart,
  end: typeof listElementEnd = listElementEnd,
): FormatAdapter {
  // Each call of the walk's two functions is told to the reader's tally by the form it is of.
  const noted =
    <A extends readonly unknown[], R>(fn: (...args: A) => R, entry: string) =>
    (...args: A): R => {
      noteAsked(entry);
      return fn(...args);
    };
  const forms = (input: string) =>
    [
      ['string', input, 0, input.length],
      [
        'a range of a string',
        `${ABOUT_LIST.before}${input}${ABOUT_LIST.after}`,
        ABOUT_LIST.before.length,
        ABOUT_LIST.before.length + input.length,
      ],
    ] as const;
  return {
    listing: ANSWERS,
    factory: 'the functions listElementStart, listElementEnd',
    make: functions({ listElementStart, listElementEnd }),
    refusesOptions: () => false,
    reads: [],
    unasked: {
      listElementStart: 'walked with listElementEnd, by `more`',
      listElementEnd: 'walked with listElementStart, by `more`',
    },
    refusal: () => undefined,
    callerRefusals: false,
    readsOctets: false,
    around: ABOUT_LIST,
    more: (c) => {
      const input = c.input;
      if (input === undefined || c.accepted === undefined) return [];
      const out: string[] = [];
      for (const [form, given, from, to] of forms(input)) {
        const elements = listElements(
          noted(start, `listElementStart(${form})`),
          noted(end, `listElementEnd(${form})`),
        );
        const walked = outcomeOf(() => elements(given, from, to));
        const differs =
          'value' in walked
            ? jsonDiffers(walked.value, c.accepted)
            : `a walk that threw ${String(walked.thrown)}`;
        if (differs !== undefined) {
          out.push(`listElementStart and listElementEnd(${form}) answered ${differs}`);
        }
      }
      return out;
    },
    // The walk asks where the next element starts at least once of a text that is not empty, and
    // where one ends of a list that holds one.
    moreRequired: (c) =>
      c.input === undefined || c.input === '' || c.accepted === undefined
        ? []
        : forms(c.input).flatMap(([form]) => [
            `listElementStart(${form})`,
            ...(Array.isArray(c.accepted) && c.accepted.length > 0
              ? [`listElementEnd(${form})`]
              : []),
          ]),
  };
}

/**
 * How many times over the suite at the pin the reader asks each entry point, as the tally names
 * it, every format a case is asked of counted. It changes with the pin.
 */
const ASKED: Readonly<Record<string, number>> = {
  acceptFormat: 32,
  acceptWeight: 262,
  'isFieldName(a range of a string)': 636,
  'isFieldName(string)': 636,
  'isFieldValue(a range of a string)': 1030,
  'isFieldValue(string)': 1030,
  'isMediaTypeName(string)': 342,
  'isOwsChar(string)': 382,
  'isQuotedString(a range of a string)': 1260,
  'isQuotedString(string)': 1260,
  'isTchar(string)': 382,
  'isToken(a range of a string)': 636,
  'isToken(string)': 636,
  'isValid(a range of a string)': 26531,
  'isValid(string)': 26531,
  'isValidMediaRange(a range of a string)': 2509,
  'isValidMediaRange(string)': 2509,
  isWritable: 9141,
  'isWritable again': 236,
  isWritableMediaRange: 908,
  isWritableParts: 3929,
  'isWritableParts again': 236,
  isWritableString: 26531,
  'listElementEnd(a range of a string)': 7695,
  'listElementEnd(string)': 7695,
  'listElementStart(a range of a string)': 7743,
  'listElementStart(string)': 7743,
  mediaTypeFormat: 86,
  mediaTypeOptionViolations: 2563,
  'owsEnd(a range of a string)': 271,
  'owsEnd(string)': 271,
  'owsStart(a range of a string)': 271,
  'owsStart(string)': 271,
  'parseFieldValue(a range of a string)': 1030,
  'parseFieldValue(string)': 1030,
  'parseQuotedString(a range of a string)': 1260,
  'parseQuotedString(string)': 1260,
  'read again': 118,
  'read back': 3076,
  'read(a range of a string)': 26654,
  'read(string)': 26654,
  'readMediaRange(a range of a string)': 2509,
  'readMediaRange(string)': 2509,
  'readString(a range of a string)': 26654,
  'readString(string)': 26654,
  'readValue(a range of a string)': 7298,
  'readValue(string)': 7298,
  'tokenEnd(a range of a string)': 271,
  'tokenEnd(string)': 271,
  tokenOrQuotedString: 385,
  'tokenStart(a range of a string)': 271,
  'tokenStart(string)': 271,
  'tryParseFieldValue(a range of a string)': 1030,
  'tryParseFieldValue(string)': 1030,
  'tryParseQuotedString(a range of a string)': 1260,
  'tryParseQuotedString(string)': 1260,
  'tryRead(a range of a string)': 26654,
  'tryRead(string)': 26654,
  'tryReadMediaRange(a range of a string)': 2509,
  'tryReadMediaRange(string)': 2509,
  'tryReadString(a range of a string)': 26654,
  'tryReadString(string)': 26654,
  'tryReadValue(a range of a string)': 7298,
  'tryReadValue(string)': 7298,
  write: 9141,
  'write again': 236,
  writeMediaRange: 908,
  writeParts: 3929,
  'writeParts again': 236,
  writeString: 26531,
};

/**
 * How many times over the suite at the pin, each judged case judged once, the adapter calls each
 * function of the package itself ({@link CALLED}). It changes with the pin.
 */
export const CALLED_COUNTS: Readonly<Record<string, number>> = {
  'STANDARD_ACCEPT_FORMAT.read': 524,
  'STANDARD_MEDIA_TYPE_FORMAT.read': 524,
  acceptFormat: 22719,
  acceptText: 492,
  acceptWeight: 262,
  isOwsChar: 382,
  isTchar: 382,
  mediaTypeFormat: 10732,
  mediaTypeOptionViolations: 2563,
  mediaTypeSuffix: 15604,
  mediaTypeText: 15595,
  owsEnd: 542,
  owsStart: 542,
  tokenEnd: 542,
  tokenStart: 542,
};

/** What a case is, as which of the adapter's own calls it asks: its shape, judged. */
export interface CaseShape {
  readonly c: HubCase;
  /** The entry points the case's shape asks, as the reader names them. */
  readonly required: readonly string[];
  /** Whether a read again of it read a value. */
  readonly readAgain: boolean;
}

const asks = (shape: CaseShape, entry: string) => shape.required.includes(entry);

/**
 * The cases that call each function of {@link CALLED_COUNTS}: a case calls it exactly where its
 * shape says, and no other case does.
 */
export const CALLED_BY: Readonly<Record<string, (shape: CaseShape) => boolean>> = {
  'STANDARD_ACCEPT_FORMAT.read': (shape) => shape.c.format === 'accept-weight',
  'STANDARD_MEDIA_TYPE_FORMAT.read': (shape) => shape.c.format === 'accept-weight',
  // Every case of a format is asked of a format made.
  acceptFormat: (shape) => ['media-range', 'accept', 'accept-text'].includes(shape.c.format),
  acceptText: (shape) => shape.c.format === 'accept-text' && asks(shape, 'read(string)'),
  acceptWeight: (shape) => asks(shape, 'acceptWeight'),
  isOwsChar: (shape) => asks(shape, 'isOwsChar(string)'),
  isTchar: (shape) => asks(shape, 'isTchar(string)'),
  mediaTypeFormat: (shape) => shape.c.format === 'media-type',
  mediaTypeOptionViolations: (shape) => asks(shape, 'mediaTypeOptionViolations'),
  // A media type read as a value: of a text accepted, or read again.
  mediaTypeSuffix: (shape) =>
    shape.c.format === 'media-type' &&
    ((shape.c.accepted !== undefined && asks(shape, 'read(string)')) || shape.readAgain),
  // The canonical text a write by parts is given, of a value written or written again.
  mediaTypeText: (shape) =>
    asks(shape, 'writeParts') || (shape.c.format === 'media-type' && shape.readAgain),
  owsEnd: (shape) => asks(shape, 'owsEnd(string)'),
  owsStart: (shape) => asks(shape, 'owsStart(string)'),
  tokenEnd: (shape) => asks(shape, 'tokenEnd(string)'),
  tokenStart: (shape) => asks(shape, 'tokenStart(string)'),
};

/**
 * The package's exports the adapter does not ask, each with why: what no case of the suite states,
 * and a named test of the port's own asks.
 */
export const SET_ASIDE: Readonly<Record<string, string>> = {
  MEDIA_TYPE_READ_REFUSAL:
    'the refusals a format holds where it is given none, asked as such; `options-once.test.ts`',
  MEDIA_TYPE_WRITE_REFUSAL:
    'the refusals a format holds where it is given none, asked as such; `options-once.test.ts`',
  ACCEPT_READ_REFUSAL:
    'the refusals a format holds where it is given none, asked as such; `options-once.test.ts`',
  ACCEPT_WRITE_REFUSAL:
    'the refusals a format holds where it is given none, asked as such; `options-once.test.ts`',
  isMediaTypeParserError: 'a type guard over the errors; `parser-error.test.ts`',
  isAcceptParserError: 'a type guard over the errors; `accept.test.ts`',
  mediaTypesEqual: 'an equality, which no case states; `media-type.test.ts`',
  mediaRangesEqual: 'an equality, which no case states; `accept.test.ts`',
  acceptsEqual: 'an equality, which no case states; `accept.test.ts`',
  mediaRangeMatches:
    'whether a range matches, which no case states apart from a weight; `accept.test.ts`',
  mediaRangeText:
    'the text of one range, which the suite asks by `writeMediaRange`; `accept.test.ts`',
  mediaTypeParameter: 'a parameter found by its name, which no case states; `media-type.test.ts`',
};

/** The errors the adapter's refusals read, each of the formats whose refusal it is. */
export const REFUSAL_CLASSES: Readonly<Record<string, readonly string[]>> = {
  MediaTypeSyntaxError: ['media-type'],
  MediaTypeConstraintError: ['media-type'],
  AcceptSyntaxError: ['media-range', 'accept'],
  AcceptConstraintError: ['media-range', 'accept'],
  FieldSyntaxError: ['quoted-string', 'field-value', 'token-or-quoted-string'],
};

/** What the suite comes to at the pinned commit. It changes with the pin. */
export const COUNTS: Counts = { run: 17954, skipped: { octets: 471 }, asked: ASKED };

/** The adapter of ltr8-http; `list` is the format of `list-elements`, which a test plants. */
export function httpAdapter(list: FormatAdapter = listElementsFormat()): Adapter {
  return {
    hub: 'ltr8-http',
    formats: {
      'media-type': MEDIA_TYPE,
      'restricted-name': {
        ...whether('isMediaTypeName', isMediaTypeName, ABOUT_TOKEN),
        reads: [{ name: 'isMediaTypeName', kind: 'whether', ranged: false }],
      },
      tchar: ofCodePoint('isTchar', recorded(isTchar)),
      'ows-char': ofCodePoint('isOwsChar', recorded(isOwsChar)),
      token: whether('isToken', isToken, ABOUT_TOKEN),
      'field-name': whether('isFieldName', isFieldName, ABOUT_TOKEN),
      'token-end': ofIndex('tokenEnd', recorded(tokenEnd), ABOUT_TOKEN),
      'token-start': ofIndex('tokenStart', recorded(tokenStart), ABOUT_TOKEN_START),
      'ows-end': ofIndex('owsEnd', recorded(owsEnd), ABOUT_SPACE),
      'ows-start': ofIndex('owsStart', recorded(owsStart), ABOUT_SPACE_START),
      'quoted-string': refusing(
        ['parseQuotedString', 'tryParseQuotedString', 'isQuotedString'],
        [parseQuotedString, tryParseQuotedString, isQuotedString],
        QUOTED_STRING_REASONS,
        ABOUT_QUOTE,
      ),
      'token-or-quoted-string': TOKEN_OR_QUOTED_STRING,
      'field-value': refusing(
        ['parseFieldValue', 'tryParseFieldValue', 'isFieldValue'],
        [parseFieldValue, tryParseFieldValue, isFieldValue],
        FIELD_VALUE_REASONS,
        ABOUT_SPACE,
      ),
      'list-elements': list,
      'media-range': MEDIA_RANGE,
      accept: ACCEPT,
      'accept-text': ACCEPT_TEXT,
      'accept-weight': ACCEPT_WEIGHT,
    },
    // Every read takes a string, so octets that are no UTF-8 cannot be given (differences.md).
    declared: {
      octets: 'every read takes a string, and none octets (ltr8-http docs/differences.md)',
    },
    counts: COUNTS,
  };
}
