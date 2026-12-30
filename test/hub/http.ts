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
  type AcceptFormat,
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
import * as PACKAGE from '../../src/index.js';
import {
  type Adapter,
  codePointIndex,
  type Counts,
  type FormatAdapter,
  isFields,
  type Json,
  jsonDiffers,
  type Listing,
  type Options,
  outcomeOf,
  type PackageExports,
  type PortRefusal,
  recorded,
  type RefusalKind,
  refusalFigures,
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
 * members call those functions through the reader's recorder: `tchar` and `ows-char` given the
 * input's one code point, the four runs answering an index that the reader maps as it maps a
 * refusal's, to code points from the range's start, as the README asks, `accept-weight` writing
 * its weight as decimal digits, and `list-elements` walked by its two functions beside the format
 * (`more`). The field grammar takes no caller refusal, so its formats are asked of none
 * (`callerRefusals`). Every other function of the package the adapter calls goes through the
 * recorder too, and each format's `moreRequired` names those its cases ask beside the export an
 * entry of a format of functions names (`exported`), which the reader requires itself.
 */

type Fields = Readonly<Record<string, Json>>;

const LENGTHS = ['min_length', 'max_length'];
const MEDIA_TYPE_CONSTRAINTS = [...LENGTHS, 'types', 'suffixes'];
const MEDIA_TYPE_OPTIONS = [...LENGTHS, 'refuse_parameters', 'types', 'suffixes'];

const MEDIA_TYPE_REASONS = {
  NO_SLASH: false,
  MEDIA_RANGE: true,
  TYPE_LENGTH: true,
  TYPE_CHARACTER: true,
  SUBTYPE_LENGTH: true,
  SUBTYPE_CHARACTER: true,
  TRAILING_WHITESPACE: true,
  SEPARATOR: true,
  PARAMETER: true,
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
  writesValue: false,
  answersWhether: true,
};

/** A listing of a format of no option, no refusal and no write. */
const ANSWERS: Listing = {
  options: [],
  reasons: {},
  constraints: [],
  writes: false,
  writesValue: false,
};

/** A listing of a format of no option that reads no text and writes a case's value. */
const WRITER: Listing = {
  options: [],
  reasons: {},
  constraints: [],
  writes: true,
  writesValue: true,
  readsText: false,
};

/** A refusal the reader's caller refusals give, holding what the library handed them. */
export class CallerRefusal extends Error {
  constructor(readonly refusal: PortRefusal) {
    super('the reader’s caller refusal');
  }
}

/** The figures a caller refusal is handed, each `undefined` where the library hands none. */
interface Figures {
  readonly index?: number | undefined;
  readonly count?: number | undefined;
  readonly bound?: number | undefined;
}

/**
 * What the library hands a caller's refusal that the reader holds: of a read the text, the range
 * and the format; of a write the format. The text a write's refusal is handed is the canonical
 * text of a value, or the text a write of a text was given, which the refusal cannot tell apart,
 * and the reader holds the first to be no text of the case's, so a write's refusal keeps none.
 */
interface Given {
  readonly text?: string;
  readonly from?: number;
  readonly to?: number;
  readonly format: unknown;
}

/** A refusal of the reader's caller refusal of a read or of a write, and what it was handed. */
function caller(
  side: 'read' | 'write',
  kind: RefusalKind,
  name: string,
  more: Figures = {},
  given?: Given,
): CallerRefusal {
  const figures = Object.fromEntries(Object.entries(more).filter(([, held]) => held !== undefined));
  return new CallerRefusal({
    kind,
    name,
    ...figures,
    caller: side,
    ...(given === undefined ? {} : { handed: given }),
  });
}

/** The reader's refusals of a media type's format: each answers what it is handed. */
const MEDIA_TYPE_READ: MediaTypeReadRefusal = {
  syntax: (text, from, to, format, reason, index) =>
    caller('read', 'syntax', reason, { index }, { text, from, to, format }),
  length: (text, from, to, format, constraint, count, bound) =>
    caller('read', 'constraint', constraint, { count, bound }, { text, from, to, format }),
  constraint: (text, from, to, format, constraint) =>
    caller('read', 'constraint', constraint, {}, { text, from, to, format }),
};

const MEDIA_TYPE_WRITE: MediaTypeWriteRefusal = {
  syntax: (_text, _from, _to, format, reason, index) =>
    caller('write', 'syntax', reason, { index }, { format }),
  length: (format, constraint, count, bound) =>
    caller('write', 'constraint', constraint, { count, bound }, { format }),
  constraint: (_text, _from, _to, format, constraint) =>
    caller('write', 'constraint', constraint, {}, { format }),
};

/** The reader's refusals of an `Accept` format. */
const ACCEPT_READ: AcceptReadRefusal = {
  syntax: (text, from, to, format, reason, index) =>
    caller('read', 'syntax', reason, { index }, { text, from, to, format }),
  length: (text, from, to, format, constraint, count, bound) =>
    caller('read', 'constraint', constraint, { count, bound }, { text, from, to, format }),
};

const ACCEPT_WRITE: AcceptWriteRefusal = {
  syntax: (_text, format, reason, index) =>
    caller('write', 'syntax', reason, { index }, { format }),
  length: (format, constraint, count, bound) =>
    caller('write', 'constraint', constraint, { count, bound }, { format }),
};

/** The library's refusal, or the reader's, in what a media type's or an `Accept` format threw. */
function formatRefusal(thrown: unknown): PortRefusal | undefined {
  if (thrown instanceof CallerRefusal) return thrown.refusal;
  if (thrown instanceof MediaTypeSyntaxError || thrown instanceof AcceptSyntaxError) {
    return { kind: 'syntax', name: thrown.reason, ...refusalFigures(thrown) };
  }
  if (thrown instanceof MediaTypeConstraintError || thrown instanceof AcceptConstraintError) {
    return {
      kind: 'constraint',
      name: thrown.constraint,
      ...refusalFigures(thrown),
    };
  }
  return undefined;
}

/** The library's refusal in what a read of the field grammar threw: a syntax refusal. */
function fieldRefusal(thrown: unknown): PortRefusal | undefined {
  return thrown instanceof FieldSyntaxError
    ? { kind: 'syntax', name: thrown.reason, ...refusalFigures(thrown) }
    : undefined;
}

/** The library's refusal of a value the writer cannot write: its reason and its index. */
function writerRefusal(thrown: unknown): PortRefusal | undefined {
  return thrown instanceof FieldSyntaxError
    ? { kind: 'unwritable', name: thrown.reason, ...refusalFigures(thrown) }
    : undefined;
}

/** The `max_length` a media type's or an `Accept` format holds, as its options state it. */
function heldLength(format: object): number | undefined {
  const options: unknown = Reflect.get(format, 'options');
  if (typeof options !== 'object' || options === null) return undefined;
  const held: unknown = Reflect.get(options, 'maxLength');
  return typeof held === 'number' ? held : undefined;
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
  const refuseParameters = options.refuse_parameters;
  if (refuseParameters !== undefined && typeof refuseParameters !== 'boolean') {
    throw new TypeError('the option refuse_parameters is no boolean');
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
    ...(refuseParameters === undefined ? {} : { refuseParameters }),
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
  const suffix = recorded(mediaTypeSuffix, mediaType);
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

/**
 * The text a caller gave of a media type's or a range's value as a case states it: its type, its
 * subtype and its suffix, and each parameter's name, a key, and value. The value's own keys,
 * `type`, `subtype`, `suffix`, `parameters` and `weight`, are the README's fixed words, set aside
 * where no parameter is named by one; a weight is a number, no text.
 */
function partsTexts(value: Json): readonly string[] {
  if (!isFields(value)) return [];
  const out: string[] = [];
  for (const key of ['type', 'subtype', 'suffix']) {
    const held = value[key];
    if (typeof held === 'string') out.push(held);
  }
  const parameters = value.parameters;
  if (parameters !== undefined && isFields(parameters)) {
    for (const [name, held] of Object.entries(parameters)) {
      out.push(name);
      if (typeof held === 'string') out.push(held);
    }
  }
  return out;
}

/** The text a caller gave of an `Accept` value: that of each of its ranges. */
function acceptTexts(value: Json): readonly string[] {
  return Array.isArray(value) ? (value as readonly Json[]).flatMap(partsTexts) : [];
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

/**
 * Characters about a question asked of no range, which the reader holds to hold one beyond
 * U+FFFF as every format's do.
 */
const ABOUT_POINT = { before: '\u{1F600}', after: '' };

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
    constraints: MEDIA_TYPE_CONSTRAINTS,
    textConstraints: LENGTHS,
    writes: true,
    writesValue: true,
  },
  factory: mediaTypeFormat.name,
  make: (options, asCaller) =>
    recorded(mediaTypeFormat, {
      ...mediaTypeOptions(options),
      ...(asCaller ? { readRefusal: MEDIA_TYPE_READ, writeRefusal: MEDIA_TYPE_WRITE } : {}),
    }),
  standard: { name: 'STANDARD_MEDIA_TYPE_FORMAT', format: STANDARD_MEDIA_TYPE_FORMAT },
  optionsRefusal: RangeError,
  heldLength,
  violations: {
    name: mediaTypeOptionViolations.name,
    refuses: (options) => recorded(mediaTypeOptionViolations, mediaTypeOptions(options)).length > 0,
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
        const written = recorded(mediaTypeText, mediaType);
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
  valueTexts: (_c, value) => partsTexts(value),
  // A media type read, of a text accepted or read again, is stated with its suffix; the canonical
  // text is the range a write by parts is given, of a value written or written again.
  moreRequired: (c, again) => [
    ...(c.accepted !== undefined || again !== undefined ? [mediaTypeSuffix.name] : []),
    ...(c.value !== undefined || c.accepted !== undefined || again !== undefined
      ? [mediaTypeText.name]
      : []),
  ],
  readsOctets: false,
  around: ABOUT_NAME,
};

/** Why each of an `Accept` format's members is not asked of a range, or of a field. */
const FIELD = 'a field’s, asked by `accept`';
const FIELD_MEMBERS = {
  read: FIELD,
  tryRead: FIELD,
  readString: FIELD,
  tryReadString: FIELD,
  isValid: FIELD,
  write: FIELD,
  isWritable: FIELD,
  writeString: FIELD,
  isWritableString: FIELD,
};

const RANGE = 'a range’s, asked by `media-range`';
const RANGE_MEMBERS = {
  readMediaRange: RANGE,
  tryReadMediaRange: RANGE,
  isValidMediaRange: RANGE,
  writeMediaRange: RANGE,
  isWritableMediaRange: RANGE,
};

const ACCEPT_LISTING: Listing = {
  options: LENGTHS,
  reasons: ACCEPT_REASONS,
  constraints: LENGTHS,
  textConstraints: LENGTHS,
  writes: true,
  writesValue: true,
};

function makeAccept(options: Options | undefined, asCaller: boolean): object {
  return recorded(acceptFormat, {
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
  optionsRefusal: RangeError,
  heldLength,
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
  valueTexts: (_c, value) => partsTexts(value),
  readsOctets: false,
  around: ABOUT_NAME,
};

const ACCEPT: FormatAdapter = {
  listing: ACCEPT_LISTING,
  factory: acceptFormat.name,
  make: makeAccept,
  standard: ACCEPT_STANDARD,
  optionsRefusal: RangeError,
  heldLength,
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
  valueTexts: (_c, value) => acceptTexts(value),
  readsOctets: false,
  around: ABOUT_NAME,
};

/**
 * `accept-text`: the canonical text of the field read, asked of every read of `accept` that answers
 * a value, written by `acceptText`; the reads of the text as given answer it as given, the write of
 * the text as given writes it as given, and the checks whether it reads and is written.
 */
const canonical = (answer: unknown): Json => recorded(acceptText, answer as Accept);

/**
 * The reads of `accept` that answer a value, each followed by the format's `write` of it, and its
 * check: the field's canonical text as the format writes it, beside `acceptText`'s.
 */
export function writtenAfterRead(format: object): object {
  const made = format as AcceptFormat;
  return Object.freeze({
    read: (text: string, from?: number, to?: number) => made.write(made.read(text, from, to)),
    tryRead: (text: string, from?: number, to?: number) => {
      const read = made.tryRead(text, from, to);
      return read === undefined ? undefined : made.write(read);
    },
    isWritable: (text: string, from?: number, to?: number) => {
      const read = made.tryRead(text, from, to);
      return read !== undefined && made.isWritable(read);
    },
  });
}

/** `accept-text` asked by every read of `accept` and then by its write and the write's check. */
const ACCEPT_TEXT_WRITTEN: FormatAdapter = {
  listing: ANSWERS,
  factory: acceptFormat.name,
  make: (options, asCaller) => writtenAfterRead(makeAccept(options, asCaller)),
  // The standard format is this object over STANDARD_ACCEPT_FORMAT, the export it is made over.
  standard: {
    name: 'STANDARD_ACCEPT_FORMAT',
    format: writtenAfterRead(STANDARD_ACCEPT_FORMAT),
    of: 'STANDARD_ACCEPT_FORMAT',
  },
  optionsRefusal: RangeError,
  reads: [
    { name: 'read', kind: 'raising', answer: same },
    { name: 'tryRead', kind: 'quiet', answer: same },
    { name: 'isWritable', kind: 'whether' },
  ],
  refusal: formatRefusal,
  readsOctets: false,
  around: ABOUT_NAME,
};

const ACCEPT_TEXT: FormatAdapter = {
  listing: ANSWERS,
  factory: acceptFormat.name,
  make: makeAccept,
  standard: ACCEPT_STANDARD,
  optionsRefusal: RangeError,
  heldLength,
  reads: [
    { name: 'read', kind: 'raising', answer: canonical },
    { name: 'tryRead', kind: 'quiet', answer: canonical },
    { name: 'readString', kind: 'raising', answer: same, expected: asGiven },
    { name: 'tryReadString', kind: 'quiet', answer: same, expected: asGiven },
    { name: 'isValid', kind: 'whether' },
  ],
  // The write of a text, as `accept` asks it: the contract's A write of a text holds it of every
  // case with an input, and `accept-text` takes nothing away.
  writeText: { name: 'writeString', check: 'isWritableString' },
  unasked: {
    ...RANGE_MEMBERS,
    write: 'asked of the value read, by the format of `also`',
    isWritable: 'asked of the value read, by the format of `also`',
  },
  also: [ACCEPT_TEXT_WRITTEN],
  // The canonical text of every field read.
  moreRequired: (c) => (c.accepted === undefined ? [] : [acceptText.name]),
  refusal: formatRefusal,
  readsOctets: false,
  around: ABOUT_NAME,
};

/**
 * `accept-weight`: the weight a field gives a media type, `acceptWeight`'s, which the reader asks
 * as a write of the case's value, the weight written as its decimal digits.
 */
const ACCEPT_WEIGHT: FormatAdapter = {
  listing: WRITER,
  factory: acceptWeight.name,
  make: functions({
    acceptWeight: (accept: Accept, mediaType: MediaType): string =>
      String(recorded(acceptWeight, accept, mediaType)),
  }),
  optionsRefusal: RangeError,
  factoryExported: false,
  reads: [],
  writes: [
    {
      name: 'acceptWeight',
      exported: acceptWeight.name,
      args: (_fields, held) => {
        const { accept, mediaType } = held as { accept: Accept; mediaType: MediaType };
        return [accept, mediaType];
      },
    },
  ],
  refusal: () => undefined,
  // The field read by `accept` and the media type by `media-type`, each with no option. They are
  // members of the standard formats, which those formats ask of every case of theirs, and no
  // function of the package's index, which is all the recorder notes.
  value: (fields) => {
    const held = fieldsOf(fields);
    return {
      accept: STANDARD_ACCEPT_FORMAT.read(text(held, 'accept')),
      mediaType: STANDARD_MEDIA_TYPE_FORMAT.read(text(held, 'media_type')),
    };
  },
  callerRefusals: false,
  readsOctets: false,
  around: ABOUT_NAME,
};

/**
 * The functions of a question of the field grammar, as the reader asks a format's members: each
 * member by the name it is given, which calls the package's function through the reader's
 * recorder, so that the reader holds the export asked.
 */
function functions(
  of: Readonly<Record<string, (...args: never[]) => unknown>>,
): (options: Options | undefined, asCaller: boolean) => object {
  const frozen = Object.freeze({ ...of });
  return (_options, asCaller) => {
    if (asCaller) throw new TypeError('the functions take no caller’s refusal');
    return frozen;
  };
}

/** `fn`, a function of the package, as a member that calls it through the recorder. */
function through<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  return (...args) => recorded(fn, ...args);
}

/** A question of the field grammar that answers whether a text is of it, whole or of a range. */
function whether(
  member: (text: string, from?: number, to?: number) => boolean,
  around: { before: string; after: string },
): FormatAdapter {
  const name = member.name;
  return {
    listing: WHETHER,
    factory: name,
    make: functions({ [name]: through(member) }),
    optionsRefusal: RangeError,
    factoryExported: false,
    reads: [{ name, kind: 'whether', exported: name }],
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
export function ofCodePoint(member: (c: number) => boolean): FormatAdapter {
  const name = member.name;
  return {
    listing: WHETHER,
    factory: name,
    make: functions({ [name]: (given: string) => recorded(member, given.codePointAt(0) ?? -1) }),
    optionsRefusal: RangeError,
    factoryExported: false,
    reads: [{ name, kind: 'whether', ranged: false, exported: name }],
    refusal: () => undefined,
    callerRefusals: false,
    readsOctets: false,
    around: ABOUT_POINT,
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
 * text given, which the reader maps as it maps a refusal's index, to code points from the
 * range's start, as the README asks a port of another unit to convert it.
 */
function ofIndex(
  member: (text: string, from?: number, to?: number) => number,
  around: { before: string; after: string },
): FormatAdapter {
  const name = member.name;
  return {
    listing: ANSWERS,
    factory: name,
    make: functions({ [name]: through(member) }),
    optionsRefusal: RangeError,
    factoryExported: false,
    reads: [
      {
        name,
        kind: 'raising',
        exported: name,
        answer: (answer, index) => index(answer as number),
      },
    ],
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
const ABOUT_LIST = { before: '\u{1F600}a,', after: ',a' };

/** A read of the field grammar that refuses, by its three functions. */
function refusing(
  members: readonly [
    (text: string, from?: number, to?: number) => string,
    (text: string, from?: number, to?: number) => string | undefined,
    (text: string, from?: number, to?: number) => boolean,
  ],
  reasons: Readonly<Record<string, boolean>>,
  around: { before: string; after: string },
): FormatAdapter {
  const [raising, quiet, check] = members.map((member) => member.name) as [string, string, string];
  return {
    listing: { options: [], reasons, constraints: [], writes: false, writesValue: false },
    factory: raising,
    make: functions({
      [raising]: through(members[0]),
      [quiet]: through(members[1]),
      [check]: through(members[2]),
    }),
    optionsRefusal: RangeError,
    factoryExported: false,
    reads: [
      { name: raising, kind: 'raising', exported: raising, answer: same },
      { name: quiet, kind: 'quiet', exported: quiet, answer: same },
      { name: check, kind: 'whether', exported: check },
    ],
    refusal: fieldRefusal,
    callerRefusals: false,
    readsOctets: false,
    around,
  };
}

const TOKEN_OR_QUOTED_STRING: FormatAdapter = {
  listing: WRITER,
  factory: tokenOrQuotedString.name,
  make: functions({ tokenOrQuotedString: through(tokenOrQuotedString) }),
  optionsRefusal: RangeError,
  factoryExported: false,
  reads: [],
  writes: [
    { name: 'tokenOrQuotedString', exported: tokenOrQuotedString.name, args: (fields) => [fields] },
  ],
  refusal: writerRefusal,
  value: (fields) => {
    if (typeof fields !== 'string') throw new TypeError('the value is no text');
    return fields;
  },
  callerRefusals: false,
  readsOctets: false,
  around: ABOUT_POINT,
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
      const first = recorded(start, given, at, to);
      return first >= to ? undefined : { start: first, end: recorded(end, given, first, to) };
    }).map((part) => ({
      from: rangeIndex(given, from, to, part.start),
      to: rangeIndex(given, from, to, part.end),
    }));
}

/**
 * `list-elements`: the list walked by `listElementStart` and `listElementEnd`, of the whole text
 * and of a range of a larger one, beside the format, as the shared reader's `more` asks it, each
 * call through the reader's recorder. The walk's functions are given, so that a test plants a
 * wrong one, which carries the name of the one it stands for.
 */
export function listElementsFormat(
  start: typeof listElementStart = listElementStart,
  end: typeof listElementEnd = listElementEnd,
): FormatAdapter {
  const elements = listElements(start, end);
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
    // The walk's two functions, which no export names alone; each is noted where it is called.
    factory: 'listElementStart and listElementEnd',
    make: functions({ listElementStart: through(start), listElementEnd: through(end) }),
    optionsRefusal: RangeError,
    factoryExported: false,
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
        : [
            listElementStart.name,
            ...(Array.isArray(c.accepted) && c.accepted.length > 0 ? [listElementEnd.name] : []),
          ],
  };
}

/**
 * How many times over the suite at the pin the reader asks each entry point, as the tally names
 * it, every format a case is asked of counted. It changes with the pin.
 */
const ASKED: Readonly<Record<string, number>> = {
  acceptFormat: 32,
  acceptText: 492,
  acceptWeight: 262,
  isFieldName: 1272,
  'isFieldName(a range of a string)': 636,
  'isFieldName(string)': 636,
  isFieldValue: 2060,
  'isFieldValue(a range of a string)': 1030,
  'isFieldValue(string)': 1030,
  isMediaTypeName: 342,
  'isMediaTypeName(string)': 342,
  isOwsChar: 382,
  'isOwsChar(string)': 382,
  isQuotedString: 2520,
  'isQuotedString(a range of a string)': 1260,
  'isQuotedString(string)': 1260,
  isTchar: 382,
  'isTchar(string)': 382,
  isToken: 1272,
  'isToken(a range of a string)': 636,
  'isToken(string)': 636,
  'isValid(a range of a string)': 26733,
  'isValid(string)': 26733,
  'isValidMediaRange(a range of a string)': 2509,
  'isValidMediaRange(string)': 2509,
  isWritable: 9182,
  'isWritable again': 220,
  'isWritable(a range of a string)': 123,
  'isWritable(string)': 123,
  isWritableMediaRange: 908,
  isWritableParts: 3968,
  'isWritableParts again': 220,
  isWritableString: 26733,
  listElementEnd: 15390,
  listElementStart: 15486,
  mediaTypeFormat: 86,
  mediaTypeOptionViolations: 2597,
  mediaTypeSuffix: 15784,
  mediaTypeText: 14124,
  owsEnd: 542,
  'owsEnd(a range of a string)': 271,
  'owsEnd(string)': 271,
  owsStart: 542,
  'owsStart(a range of a string)': 271,
  'owsStart(string)': 271,
  parseFieldValue: 2060,
  'parseFieldValue(a range of a string)': 1030,
  'parseFieldValue(string)': 1030,
  parseQuotedString: 2520,
  'parseQuotedString(a range of a string)': 1260,
  'parseQuotedString(string)': 1260,
  'read again': 110,
  'read back': 3093,
  'read(a range of a string)': 26856,
  'read(string)': 26856,
  'readMediaRange(a range of a string)': 2509,
  'readMediaRange(string)': 2509,
  'readString(a range of a string)': 26733,
  'readString(string)': 26733,
  'readValue(a range of a string)': 7377,
  'readValue(string)': 7377,
  tokenEnd: 542,
  'tokenEnd(a range of a string)': 271,
  'tokenEnd(string)': 271,
  tokenOrQuotedString: 385,
  tokenStart: 542,
  'tokenStart(a range of a string)': 271,
  'tokenStart(string)': 271,
  tryParseFieldValue: 2060,
  'tryParseFieldValue(a range of a string)': 1030,
  'tryParseFieldValue(string)': 1030,
  tryParseQuotedString: 2520,
  'tryParseQuotedString(a range of a string)': 1260,
  'tryParseQuotedString(string)': 1260,
  'tryRead(a range of a string)': 26856,
  'tryRead(string)': 26856,
  'tryReadMediaRange(a range of a string)': 2509,
  'tryReadMediaRange(string)': 2509,
  'tryReadString(a range of a string)': 26733,
  'tryReadString(string)': 26733,
  'tryReadValue(a range of a string)': 7377,
  'tryReadValue(string)': 7377,
  write: 9182,
  'write again': 220,
  writeMediaRange: 908,
  writeParts: 3968,
  'writeParts again': 220,
  writeString: 26733,
};

const REFUSAL_CLASS = "an error the adapter's refusals read, as no case asks it";
const LIBRARY_REFUSAL =
  'the refusals a format holds where it is given none, which each format of no caller refusal ' +
  'holds; test/options-once.test.ts asks it';
const GUARD =
  "a guard of the library's errors; test/parser-error.test.ts and test/accept.test.ts ask it";
const EQUALITY = 'an equality, of which no case states anything; test/value-check.test.ts asks it';

/** The package's index, and the exports the reader does not ask, each with why. */
const EXPORTS: PackageExports = {
  index: PACKAGE,
  setAside: {
    ...Object.fromEntries(
      [
        'MediaTypeSyntaxError',
        'MediaTypeConstraintError',
        'AcceptSyntaxError',
        'AcceptConstraintError',
        'FieldSyntaxError',
      ].map((name) => [name, REFUSAL_CLASS]),
    ),
    ...Object.fromEntries(
      [
        'MEDIA_TYPE_READ_REFUSAL',
        'MEDIA_TYPE_WRITE_REFUSAL',
        'ACCEPT_READ_REFUSAL',
        'ACCEPT_WRITE_REFUSAL',
      ].map((name) => [name, LIBRARY_REFUSAL]),
    ),
    isMediaTypeParserError: GUARD,
    isAcceptParserError: GUARD,
    mediaTypesEqual: EQUALITY,
    mediaRangesEqual: EQUALITY,
    acceptsEqual: EQUALITY,
    mediaRangeMatches:
      'whether a range matches a media type, which no case states apart from the weight; ' +
      'test/accept.test.ts asks it',
    mediaRangeText:
      'the text of one range, which the suite asks of writeMediaRange; test/accept.test.ts asks it',
    mediaTypeParameter:
      'a parameter found by its name, of which no case states anything; ' +
      'test/media-type.test.ts asks it',
  },
};

/** The commit of ltr8-http the figures are of, which scripts/fetch-references.sh fetches. */
export const PIN = '9faa4a56a8ad4b4dfd45d64244f2903d5070b532';

/** What the suite comes to at the pinned commit. It changes with the pin. */
export const COUNTS: Counts = { run: 17988, skipped: { octets: 471 }, asked: ASKED };

/** The adapter of ltr8-http; `list` is the format of `list-elements`, which a test plants. */
export function httpAdapter(list: FormatAdapter = listElementsFormat()): Adapter {
  return {
    hub: 'ltr8-http',
    formats: {
      'media-type': MEDIA_TYPE,
      'restricted-name': {
        ...whether(isMediaTypeName, ABOUT_TOKEN),
        reads: [
          {
            name: 'isMediaTypeName',
            kind: 'whether',
            ranged: false,
            exported: isMediaTypeName.name,
          },
        ],
      },
      tchar: ofCodePoint(isTchar),
      'ows-char': ofCodePoint(isOwsChar),
      token: whether(isToken, ABOUT_TOKEN),
      'field-name': whether(isFieldName, ABOUT_TOKEN),
      'token-end': ofIndex(tokenEnd, ABOUT_TOKEN),
      'token-start': ofIndex(tokenStart, ABOUT_TOKEN_START),
      'ows-end': ofIndex(owsEnd, ABOUT_SPACE),
      'ows-start': ofIndex(owsStart, ABOUT_SPACE_START),
      'quoted-string': refusing(
        [parseQuotedString, tryParseQuotedString, isQuotedString],
        QUOTED_STRING_REASONS,
        ABOUT_QUOTE,
      ),
      'token-or-quoted-string': TOKEN_OR_QUOTED_STRING,
      'field-value': refusing(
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
    // The commit of the hub these figures are of, which scripts/fetch-references.sh fetches.
    pin: PIN,
    // A refusal's class name and the name of its reason or constraint; its figures; and its
    // detail, in fixed words.
    refusalFields: {
      name: 'name',
      reason: 'name',
      constraint: 'name',
      index: 'figure',
      count: 'figure',
      bound: 'bound',
      detail: 'words',
    },
    exports: EXPORTS,
  };
}
