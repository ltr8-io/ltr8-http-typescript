# Changelog

What each version of `@ltr8/http` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## Unreleased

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
