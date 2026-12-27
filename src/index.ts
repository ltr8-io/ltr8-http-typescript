/**
 * The values an HTTP field carries, each to its RFC: the media type, as in
 * `text/html;charset=utf-8`, whose names are RFC 6838's and whose parameters are RFC 9110's; the
 * value of an `Accept` field, RFC 9110 §12.5.1's media ranges and their weights; and RFC 9110
 * section 5's field grammar, the tokens, quoted strings, whitespace and lists those are made of.
 *
 * A media type is read from its text in any spelling to one value, written back as one canonical
 * text, compared, and asked for its parts, by a format: {@link STANDARD_MEDIA_TYPE_FORMAT}, or one
 * {@link mediaTypeFormat} makes of options. A text of more than 1,024 code points is refused before
 * it is read, and a format made with a `maxLength` takes another bound. A format's options also
 * refuse a media type that has parameters, or whose type or structured syntax suffix is not one
 * listed. Nothing here knows a registry: any type, subtype and parameter of the grammar is read.
 *
 * This is the whole surface, an explicit list.
 */

// The value: its text, its parts, and whether two are the same.
export {
  isMediaTypeName,
  mediaTypeParameter,
  mediaTypesEqual,
  mediaTypeSuffix,
  mediaTypeText,
  type MediaType,
  type MediaTypeParameter,
} from './mediaType.js';

// Reading and writing: the standard's format, and those that options make.
export {
  MEDIA_TYPE_READ_REFUSAL,
  MEDIA_TYPE_WRITE_REFUSAL,
  STANDARD_MEDIA_TYPE_FORMAT,
  mediaTypeFormat,
  mediaTypeOptionViolations,
  type MediaTypeFormat,
  type MediaTypeFormatOptions,
  type MediaTypeOption,
  type MediaTypeOptionRule,
  type MediaTypeOptionViolation,
  type MediaTypeReadRefusal,
  type MediaTypeValue,
  type MediaTypeWriteRefusal,
  type ResolvedMediaTypeFormatOptions,
} from './mediaTypeFormat.js';

// Why and where a text was refused, and which option refused a text or a media type.
export {
  MediaTypeConstraintError,
  MediaTypeSyntaxError,
  isMediaTypeParserError,
  type MediaTypeConstraint,
  type MediaTypeLengthConstraint,
  type MediaTypeParserError,
  type MediaTypeValueConstraint,
} from './errors.js';
export { type MediaTypeSyntaxReason } from './mediaType.js';

// RFC 9110 section 5's field grammar, as functions over a text or a range of one.
export {
  FieldSyntaxError,
  isFieldName,
  isFieldValue,
  isOwsChar,
  isQuotedString,
  isTchar,
  isToken,
  listElementEnd,
  listElementStart,
  owsEnd,
  owsStart,
  parseFieldValue,
  parseQuotedString,
  tokenEnd,
  tokenOrQuotedString,
  tokenStart,
  tryParseFieldValue,
  tryParseQuotedString,
  type FieldSyntaxReason,
} from './fieldGrammar.js';

// The value of an Accept field: its media ranges, their weights, and the format that reads them.
export {
  acceptsEqual,
  acceptText,
  acceptWeight,
  mediaRangeMatches,
  mediaRangesEqual,
  mediaRangeText,
  type Accept,
  type MediaRange,
} from './accept.js';
export {
  ACCEPT_READ_REFUSAL,
  ACCEPT_WRITE_REFUSAL,
  STANDARD_ACCEPT_FORMAT,
  acceptFormat,
  type AcceptFormat,
  type AcceptFormatOptions,
  type AcceptReadRefusal,
  type AcceptWriteRefusal,
  type ResolvedAcceptFormatOptions,
} from './acceptFormat.js';
export {
  AcceptConstraintError,
  AcceptSyntaxError,
  isAcceptParserError,
  type AcceptConstraint,
  type AcceptParserError,
  type AcceptSyntaxReason,
} from './acceptErrors.js';
