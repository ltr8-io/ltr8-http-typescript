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
 * it, or `undefined`: its lengths aside, which judge a text and not a media type.
 */
export function violationOf(
  format: MediaTypeFormat,
  mediaType: MediaType,
): MediaTypeValueConstraint | undefined {
  let found: MediaTypeValueConstraint | undefined;
  const judging = mediaTypeFormat({
    ...format.options,
    minLength: 0,
    maxLength: 8192,
    writeRefusal: {
      syntax: () => new Error('no write of a media type is refused for its syntax'),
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
