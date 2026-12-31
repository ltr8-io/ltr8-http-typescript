# Changelog

What each version of `@ltr8/http` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## 1.1.0 - YYYY-MM-DD

The parsers are formats, which read and write under one set of options. This breaks every caller
of 1.0's reads; the README's "From 1.0" gives each name its replacement.

- `mediaTypeFormat(options)` and `STANDARD_MEDIA_TYPE_FORMAT`, the format of no option, in place of
  `mediaTypeParser`, `parseMediaType`, `tryParseMediaType` and `isValidMediaType`, which are gone.
  A format reads by `read`, `tryRead`, `readValue`, `tryReadValue`, `readString`, `tryReadString`
  and `isValid`, each of a whole text or of a range of one, every index into the text given; and
  writes by `write`, `writeParts` and `writeString`, with `isWritable`, `isWritableParts` and
  `isWritableString`. A range that is none is a `RangeError` of every read and every check. A
  check answers `false` for what is no media type, no parts or no string, where the write throws a
  `TypeError`.
- `readValue` hands a caller's value function the text, the range, and where the `/` and the end
  of the subtype stand; `writeParts` takes them back. A value function that answers `null` or
  `undefined` is a `TypeError`.
- A write refuses what the same format's read would refuse, for the same reason, index or
  constraint, and its read reads back what it writes. `write` judges the length of the canonical
  text, which may be shorter than `minLength` or longer than `maxLength` where the text read was
  not. A write takes only a value of a media type's shape and grammar, as a read makes one, and
  any other object is a `TypeError`; 1.0's `parser.violation` judged any object of the shape. It
  reads each field of the caller's object once, by index over one read of an array's `length`,
  and judges and spells the copy alone.
- A check never throws for the text or the value it is given, but for a range that is none and
  what the caller's own code throws, and catches nothing.
- An absent range bound is `undefined` alone: `null` is a `RangeError`, of every read and check
  that takes a range, and of the field grammar's functions.
- `readRefusal` and `writeRefusal`, options of a caller's own: what a format throws in place of
  what it refuses. `MEDIA_TYPE_READ_REFUSAL` and `MEDIA_TYPE_WRITE_REFUSAL` are the library's, which
  a caller spreads to keep some of them. A read's refusal is handed the text, the range, the format
  and why; of a constraint on the media type, where its `/` and its subtype's end stand. Its
  methods are read once, where the format is made, and called with the caller's object as `this`.
- Of a `writeParts` of a range of a larger text, the library's own `MediaTypeSyntaxError` counts
  its index from the larger text's start, as a read of the range does, and as the Java's does; a
  caller's write refusal is handed the range's text, with its index from that text's start.
- A format given the library's own refusal by name, as `MEDIA_TYPE_WRITE_REFUSAL`, is the format
  given none; before, it was held as a caller's, and a `writeParts` of a range given
  `MEDIA_TYPE_WRITE_REFUSAL` counted its error's index from the range's start. A copy of it is a
  caller's refusal.
- A factory reads each option once into the copy it judges and states, a list by index over one
  read of its `length`; 1.0 copied `types` and `suffixes` through the caller's iterator.
- `mediaTypeRefusal`, `parser.refusal` and `parser.violation` are gone, with the types
  `MediaTypeRefusal`, `MediaTypeSyntaxRefusal` and `MediaTypeConstraintRefusal`: a refusal is an
  error, or what a caller's refusal makes. `MediaTypeParser`, `MediaTypeParserOptions` and
  `ResolvedMediaTypeParserOptions` are `MediaTypeFormat`, `MediaTypeFormatOptions` and
  `ResolvedMediaTypeFormatOptions`.
- `format.options` states `minLength`, 0 where it is not given.
- `MediaTypeConstraintError` of a length carries `count`, the text's length in code points, the
  figure a caller's length refusal is handed after the constraint and before the bound; of a
  write, the length of the text it would have written. Its message states it. The types
  `MediaTypeLengthConstraint` and `MediaTypeValueConstraint` name the constraints of each kind.
- `refuseParameters`, `false` where unset, in place of `allowParameters`, which is gone with its
  constraint `ALLOW_PARAMETERS`. This breaks a caller that set `allowParameters` or matched
  `ALLOW_PARAMETERS`. Under `refuseParameters: true` a media type with a parameter is refused as
  syntax, a `MediaTypeSyntaxError` of the new reason `PARAMETER`, at the parameter's first
  character, after its `;` and the spaces and tabs that follow it, and before any fault of the
  parameter's own; an empty parameter is none, so `text/html;` is read. A write of a media type with
  a parameter is refused for `PARAMETER` too, after its length and before `types` and `suffixes`,
  as a read of its canonical text is, at the index of that text's first parameter; a caller's write
  refusal's `syntax` is handed the canonical text and that index.
  `MediaTypeValueConstraint` is `TYPES` and `SUFFIXES`, and `format.options` states
  `refuseParameters` in place of `allowParameters`. A caller that set `allowParameters: false` sets
  `refuseParameters: true`, and one that caught the constraint catches the `MediaTypeSyntaxError`
  and matches the reason `PARAMETER`. The media range and `Accept` take no such option.
- The old key is refused, and never honoured: `mediaTypeFormat` and `mediaTypeOptionViolations`
  given `allowParameters` as anything but `undefined` throw a `TypeError` that names
  `refuseParameters` and holds nothing else of the options, so that a JavaScript caller that still
  sets it is not read more widely with no sign. Every other unknown key is ignored, as before, and
  `acceptFormat` ignores `allowParameters`, which it never took.
- No answer of a read changes but under that option: every text is read or refused as 1.0 read or
  refused it, for the same reason, index and constraint.
- RFC 9110 section 5's field grammar, new: `isTchar`, `isOwsChar`, `isToken`, `isFieldName`,
  `tokenEnd`, `tokenStart`, `owsEnd`, `owsStart`, `listElementStart`, `listElementEnd`,
  `parseQuotedString`, `tryParseQuotedString`, `isQuotedString`, `tokenOrQuotedString`,
  `parseFieldValue`, `tryParseFieldValue` and `isFieldValue`, which refuse with a
  `FieldSyntaxError` of ten reasons.
- The value of an `Accept` field, new: `acceptFormat` and `STANDARD_ACCEPT_FORMAT` read a field and
  one media range of it, and write each; `Accept` and `MediaRange` are frozen plain data, with
  `acceptWeight`, `acceptText`, `acceptsEqual`, `mediaRangeMatches`, `mediaRangeText` and
  `mediaRangesEqual`. A refusal is an `AcceptSyntaxError` of fourteen reasons or an
  `AcceptConstraintError` of the `bound` and the `count`, the union `AcceptParserError`, which
  `isAcceptParserError` tells.

## 1.0.0 - 2026-12-17

The first release. It reads the media type of RFC 6838, with the parameters of RFC 9110 and the
structured syntax suffix of RFC 6839, and writes it as one canonical text.

- `MediaType`, frozen plain data: the type, the subtype and the parameters, with
  `mediaTypeParameter`, `mediaTypeSuffix`, `mediaTypesEqual` and `mediaTypeText`. It is read by
  `parseMediaType`, `tryParseMediaType` and `isValidMediaType`, and `mediaTypeRefusal` says why a
  text is none, as data. `isMediaTypeName` judges a name alone.
- `mediaTypeParser(options)`: the options `minLength`, `maxLength`, `allowParameters`, `types` and
  `suffixes`; `parser.options` as the parser holds them; `parser.violation`, which judges a media
  type by them. `mediaTypeOptionViolations` lists, as data, every way options make no parser.
- A text's length, which a parser bounds, counts its code points. A text is at most 1,024 code
  points unless `maxLength` is set, and 8,192 at most.
- The refusals: a `MediaTypeSyntaxError`, a `SyntaxError` with a reason and an index, and a
  `MediaTypeConstraintError`, a `RangeError` with the constraint and, for a length, its `bound`.
  `MediaTypeParserError` is their union, and `isMediaTypeParserError(e)` tells one from any other
  value. A minor version may add a kind of refusal, as it may a reason, so a caller that narrows
  over the kinds keeps a default arm. No refusal of this library is a limit, the kind no option
  moves.
- A refusal holds nothing of the input, and is safe to log: its message and its `detail` state the
  reason in words, the index and, of a name too long, its length. A caller that shows the text
  quotes it itself, with `@ltr8/unicode-units`' `quote`.
- It depends on `@ltr8/unicode-units`, which counts a text's length and quotes an option's entry
  that no parser can be made with.
