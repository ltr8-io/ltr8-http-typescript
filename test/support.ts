import {
  MediaTypeConstraintError,
  MediaTypeSyntaxError,
  STANDARD_MEDIA_TYPE_FORMAT,
  mediaTypeFormat,
  type MediaType,
  type MediaTypeConstraint,
  type MediaTypeFormat,
  type MediaTypeSyntaxReason,
  type MediaTypeValueConstraint,
} from '../src/index.js';

/** What a read refused a text for, as the error the library's refusal throws states it. */
export interface SyntaxRefused {
  readonly reason: MediaTypeSyntaxReason;
  readonly index?: number;
  readonly detail: string;
}

/** What an option refused a text for, as the error states it. */
export interface ConstraintRefused {
  readonly constraint: MediaTypeConstraint;
  readonly bound?: number;
}

export type Refused = SyntaxRefused | ConstraintRefused;

/**
 * Why `format`, made with the library's refusals, refuses `text`, as plain data, or `undefined`
 * where it reads it: the tests' view of a refusal, which the library keeps as an error alone.
 */
export function refusalOf(
  format: Pick<MediaTypeFormat, 'read'>,
  text: string,
  from?: number,
  to?: number,
): Refused | undefined {
  try {
    format.read(text, from, to);
    return undefined;
  } catch (error) {
    if (error instanceof MediaTypeSyntaxError) {
      return error.index === undefined
        ? { reason: error.reason, detail: error.detail }
        : { reason: error.reason, index: error.index, detail: error.detail };
    }
    if (error instanceof MediaTypeConstraintError) {
      return error.bound === undefined
        ? { constraint: error.constraint }
        : { constraint: error.constraint, bound: error.bound };
    }
    throw error;
  }
}

/** {@link refusalOf} the standard's format. */
export function mediaTypeRefusal(text: string): Refused | undefined {
  return refusalOf(STANDARD_MEDIA_TYPE_FORMAT, text);
}

/**
 * The first option of `format`, in judging order, that refuses `mediaType`, as a write is handed
 * it, or `undefined`: its lengths aside, which judge a text and not a media type. A parameter
 * under `refuseParameters` is `PARAMETER`, the one reason of the syntax a write of a media type
 * is refused for.
 */
export function violationOf(
  format: MediaTypeFormat,
  mediaType: MediaType,
): MediaTypeValueConstraint | 'PARAMETER' | undefined {
  let found: MediaTypeValueConstraint | 'PARAMETER' | undefined;
  const judging = mediaTypeFormat({
    ...format.options,
    minLength: 0,
    maxLength: 8192,
    writeRefusal: {
      syntax: (_text, _format, reason, index) => {
        if (reason !== 'PARAMETER' || index === undefined) {
          return new Error('a write of a media type is refused for PARAMETER alone, at an index');
        }
        found = reason;
        return new Error(reason);
      },
      length: () => new Error('no length is refused at these bounds'),
      constraint: (_text, _format, constraint) => {
        found = constraint;
        return new Error(constraint);
      },
    },
  });
  try {
    judging.write(mediaType);
  } catch (error) {
    if (found === undefined) throw error;
  }
  return found;
}

/** The reasons a media type is refused for before its parameters are read. */
const NAME_REASONS: ReadonlySet<MediaTypeSyntaxReason> = new Set([
  'NO_SLASH',
  'MEDIA_RANGE',
  'TYPE_LENGTH',
  'TYPE_CHARACTER',
  'SUBTYPE_LENGTH',
  'SUBTYPE_CHARACTER',
]);

/**
 * A model of `refuseParameters`, apart from the library's scanner: where the first parameter of
 * `text` begins, after a `;` and the spaces and tabs that follow it, where the text up to it is
 * of the grammar; `undefined` where the text has no parameter, or a fault comes before it, or its
 * length or its type or subtype is refused, which the standard's read answers.
 */
export function firstParameterAt(text: string): number | undefined {
  const standard = refusalOf(STANDARD_MEDIA_TYPE_FORMAT, text);
  if (standard !== undefined && 'constraint' in standard) {
    return undefined;
  }
  if (standard !== undefined && NAME_REASONS.has(standard.reason)) {
    return undefined;
  }
  const blank = (at: number) => text[at] === ' ' || text[at] === '\t';
  let i = text.indexOf('/') + 1;
  while (i < text.length && text[i] !== ';' && !blank(i)) i++;
  while (i < text.length) {
    while (blank(i)) i++;
    if (i === text.length || text[i] !== ';') return undefined;
    i++;
    while (blank(i)) i++;
    if (i < text.length && text[i] !== ';') return i;
  }
  return undefined;
}

/**
 * What a read of `text` under `refuseParameters` answers, by the model: `PARAMETER` at
 * {@link firstParameterAt} where it finds one, and otherwise what the standard's read answers.
 */
export function refusedUnderRefuseParameters(text: string): Refused | undefined {
  const at = firstParameterAt(text);
  return at === undefined
    ? refusalOf(STANDARD_MEDIA_TYPE_FORMAT, text)
    : { reason: 'PARAMETER', index: at, detail: parameterDetail(at) };
}

/** The detail of a refusal for `PARAMETER` at `at`. */
export function parameterDetail(at: number): string {
  return `has a parameter at index ${String(at)}, and the format refuses parameters`;
}
