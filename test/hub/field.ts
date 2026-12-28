import {
  FieldSyntaxError,
  isFieldName,
  isFieldValue,
  isOwsChar,
  isQuotedString,
  isTchar,
  isToken,
  owsEnd,
  owsStart,
  parseFieldValue,
  parseQuotedString,
  tokenEnd,
  tokenOrQuotedString,
  tokenStart,
  tryParseFieldValue,
  tryParseQuotedString,
} from '../../src/index.js';
import {
  codePointIndex,
  describeThrown,
  type Format,
  type HubCase,
  judgeRead,
  judgeWrite,
  outcomeOf,
  type SyntaxRefusal,
} from './suite.js';

/**
 * RFC 9110 section 5's field grammar, as the hub's README asks it: each question of a whole text
 * and of a range of a larger one, with what stands about the range chosen so that a read past
 * either end changes the answer, and a character beyond U+FFFF before it.
 */

/** What stands first before a range: a character beyond U+FFFF, the README's U+1D400. */
const PAIR = '\u{1D400}';

const WHETHER: Format = {
  options: [],
  reasons: {},
  constraints: [],
  writes: false,
  answersWhether: true,
};
const INDEX: Format = { options: [], reasons: {}, constraints: [], writes: false };

export const FIELD_FORMATS: Readonly<Record<string, Format>> = {
  tchar: WHETHER,
  'ows-char': WHETHER,
  token: WHETHER,
  'field-name': WHETHER,
  'token-end': INDEX,
  'token-start': INDEX,
  'ows-end': INDEX,
  'ows-start': INDEX,
  'quoted-string': {
    options: [],
    reasons: {
      NO_OPENING_QUOTE: true,
      UNCLOSED_QUOTE: true,
      QUOTED_PAIR: true,
      QUOTED_CHARACTER: true,
      AFTER_CLOSING_QUOTE: true,
    },
    constraints: [],
    writes: false,
  },
  'field-value': {
    options: [],
    reasons: {
      LEADING_WHITESPACE: true,
      CR_LF_OR_NUL: true,
      CONTROL: true,
      BEYOND_ASCII: true,
      TRAILING_WHITESPACE: true,
    },
    constraints: [],
    writes: false,
  },
  'token-or-quoted-string': {
    options: [],
    reasons: {},
    constraints: [],
    writes: true,
    writerReasons: ['QUOTED_CHARACTER'],
  },
};

/** The case's text inside `about`, with the pair before it, and where the text stands. */
function around(text: string, about: string): { larger: string; from: number; to: number } {
  const before = `${PAIR}${about}`;
  return {
    larger: `${before}${text}${about}`,
    from: before.length,
    to: before.length + text.length,
  };
}

function syntaxOf(text: string, from: number, thrown: unknown): SyntaxRefusal | undefined {
  if (!(thrown instanceof FieldSyntaxError)) return undefined;
  return {
    reason: thrown.reason,
    index: codePointIndex(text, thrown.index) - codePointIndex(text, from),
  };
}

function whether(
  c: HubCase,
  about: string,
  name: string,
  question: (text: string, from?: number, to?: number) => boolean,
): string[] {
  const text = c.input;
  if (text === undefined) return ['the case holds octets, and the question reads a text'];
  const out: string[] = [];
  const { larger, from, to } = around(text, about);
  for (const [said, ask] of [
    [name, () => question(text)],
    [`${name} of a range`, () => question(larger, from, to)],
  ] as const) {
    const answered = outcomeOf(ask);
    if ('thrown' in answered) {
      out.push(`${said} threw ${describeThrown(answered.thrown)}, and it raises nothing`);
    } else if (answered.value !== c.accepted) {
      out.push(
        `${said} answered ${String(answered.value)}, expected ${JSON.stringify(c.accepted)}`,
      );
    }
  }
  return out;
}

function character(c: HubCase, name: string, question: (c: number) => boolean): string[] {
  const text = c.input;
  const point = text?.codePointAt(0);
  if (text === undefined || point === undefined || String.fromCodePoint(point) !== text) {
    return ['the case holds no one code point'];
  }
  const answered = outcomeOf(() => question(point));
  if ('thrown' in answered) return [`${name} threw ${describeThrown(answered.thrown)}`];
  return answered.value === c.accepted
    ? []
    : [`${name} answered ${String(answered.value)}, expected ${JSON.stringify(c.accepted)}`];
}

function index(
  c: HubCase,
  about: string,
  name: string,
  question: (text: string, from?: number, to?: number) => number,
): string[] {
  const text = c.input;
  if (text === undefined) return ['the case holds octets, and the question reads a text'];
  const out: string[] = [];
  const { larger, from, to } = around(text, about);
  for (const [said, ask, of, start] of [
    [name, () => question(text), text, 0],
    [`${name} of a range`, () => question(larger, from, to), larger, from],
  ] as const) {
    const answered = outcomeOf(ask);
    if ('thrown' in answered) {
      out.push(`${said} threw ${describeThrown(answered.thrown)}, and it raises nothing`);
      continue;
    }
    const at = outcomeOf(() => codePointIndex(of, answered.value) - codePointIndex(of, start));
    if ('thrown' in at || at.value !== c.accepted) {
      out.push(
        `${said} answered ${String(answered.value)}, expected ${JSON.stringify(c.accepted)}`,
      );
    }
  }
  return out;
}

interface Reads {
  readonly name: string;
  readonly about: string;
  readonly parse: (text: string, from?: number, to?: number) => string;
  readonly tryParse: (text: string, from?: number, to?: number) => string | undefined;
  readonly is: (text: string, from?: number, to?: number) => boolean;
}

function read(c: HubCase, reads: Reads): string[] {
  const text = c.input;
  if (text === undefined) return ['the case holds octets, and the question reads a text'];
  const { larger, from, to } = around(text, reads.about);
  const differs = (value: string, accepted: unknown): string | undefined =>
    value === accepted
      ? undefined
      : `${JSON.stringify(value)}, expected ${JSON.stringify(accepted)}`;
  return [
    ...judgeRead<string>(c, {
      raising: { [`parse${reads.name}`]: () => reads.parse(text) },
      optional: { [`tryParse${reads.name}`]: () => reads.tryParse(text) },
      boolean: { [`is${reads.name}`]: () => reads.is(text) },
      syntax: (thrown) => syntaxOf(text, 0, thrown),
      differs,
    }),
    ...judgeRead<string>(c, {
      raising: { [`parse${reads.name} of a range`]: () => reads.parse(larger, from, to) },
      optional: { [`tryParse${reads.name} of a range`]: () => reads.tryParse(larger, from, to) },
      boolean: { [`is${reads.name} of a range`]: () => reads.is(larger, from, to) },
      syntax: (thrown) => syntaxOf(larger, from, thrown),
      differs,
    }),
  ];
}

function write(c: HubCase): string[] {
  const value = c.value;
  if (typeof value !== 'string') return ['the value is no text'];
  const out = judgeWrite(
    c,
    () => tokenOrQuotedString(value),
    (thrown) => thrown instanceof FieldSyntaxError && thrown.reason === 'QUOTED_CHARACTER',
  );
  // Each value written quoted is read back to itself.
  if (c.written?.startsWith('"') === true && tryParseQuotedString(c.written) !== value) {
    out.push('the text written does not read back to the value');
  }
  return out;
}

export function judgeField(c: HubCase): readonly string[] {
  switch (c.format) {
    case 'tchar':
      return character(c, 'isTchar', isTchar);
    case 'ows-char':
      return character(c, 'isOwsChar', isOwsChar);
    case 'token':
      return whether(c, 'a', 'isToken', isToken);
    case 'field-name':
      return whether(c, 'a', 'isFieldName', isFieldName);
    case 'token-end':
      return index(c, 'a', 'tokenEnd', tokenEnd);
    case 'token-start':
      return index(c, 'a', 'tokenStart', tokenStart);
    case 'ows-end':
      return index(c, ' ', 'owsEnd', owsEnd);
    case 'ows-start':
      return index(c, ' ', 'owsStart', owsStart);
    case 'quoted-string':
      return read(c, {
        name: 'QuotedString',
        about: '"',
        parse: parseQuotedString,
        tryParse: tryParseQuotedString,
        is: isQuotedString,
      });
    case 'field-value':
      return read(c, {
        name: 'FieldValue',
        about: ' ',
        parse: parseFieldValue,
        tryParse: tryParseFieldValue,
        is: isFieldValue,
      });
    case 'token-or-quoted-string':
      return write(c);
    default:
      return [`the format ${c.format} is no question of the field grammar`];
  }
}
