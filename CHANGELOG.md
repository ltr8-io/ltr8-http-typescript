# Changelog

What each version of `@ltr8/http` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## Unreleased

A refusal holds nothing of the input, and is safe to log (ltr8-io/ltr8-http#31). What breaks:

- `MediaTypeConstraintError.mediaType` and `MediaTypeConstraintRefusal.mediaType` are removed: a
  refusal by an option is its `constraint` alone. A caller that admits the media type after all
  reads it with a parser of fewer options, and asks `parser.violation` of it.
- `MediaTypeConstraintError`'s constructor is `(constraint, bound?)` for a length and
  `(constraint)` for any other option: it takes neither the text nor the media type.
- A message no longer quotes the text, and a `detail` no longer quotes a character or a
  parameter's name of it nor names one `U+XXXX`: each states the reason in words and the index,
  and a name's length where it is too long. `"text/ht ml" has "m" where ';' or the end belongs`
  is `not a media type: the text has a character at index 8 where ';' or the end belongs`, and
  `"text/plain" has the type "text", which is not admitted` is
  `media type refused: the media type has a type that is not admitted`. A caller that shows the
  text quotes it itself, with `@ltr8/unicode-units`' `quote`, and may end its own message with
  the `detail`.

The reasons, the indexes and the constraints are unchanged.

Every refusal of a read is a `MediaTypeParserError`, the type
`MediaTypeSyntaxError | MediaTypeConstraintError`, and `isMediaTypeParserError(e)` tells one from
any other value (ltr8-io/ltr8-http#42). Each kind keeps its host superclass, `SyntaxError` and
`RangeError`, and `instanceof` narrows the union. A `MediaTypeConstraintError` of `MIN_LENGTH` or
`MAX_LENGTH`, and its `MediaTypeConstraintRefusal`, carry `bound`, the `minLength` or `maxLength`
the text was held to; it is absent for every other constraint. No refusal of this library is a
limit, the kind no option moves. A minor version may add a kind of refusal, as it may a reason, so
a caller that narrows over the kinds keeps a default arm.

The first release. It reads the media type of RFC 6838, with the parameters of RFC 9110 and the
structured syntax suffix of RFC 6839. It depends on `@ltr8/unicode-units`, which counts a text's
length and quotes an option's entry that no parser can be made with. A text's length, which a
parser bounds, counts its code points.
