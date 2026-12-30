# @ltr8/http

`@ltr8/http` is a TypeScript library that reads the values an HTTP field carries, each to the RFC
that defines it: the media type of [RFC 6838](https://www.rfc-editor.org/rfc/rfc6838), with the
parameters of [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) and the structured syntax suffix
of [RFC 6839](https://www.rfc-editor.org/rfc/rfc6839), a top-level type and a subtype, as in
`text/html`, and parameters, as in `charset=utf-8`; the value of an `Accept` field, RFC 9110
§12.5.1's media ranges and their weights; and RFC 9110 section 5's field grammar, the tokens,
quoted strings, whitespace and lists those are made of.

It is the TypeScript port of the ltr8-http project, one library in several languages, whose hub
is [ltr8-io/ltr8-http](https://github.com/ltr8-io/ltr8-http). The documentation of the ltr8
libraries is published at https://ltr8.io.

The current release is 1.0.0, on npm:

```sh
npm install @ltr8/http
```

## Use

```ts
import {
  mediaTypeParameter,
  mediaTypesEqual,
  mediaTypeSuffix,
  mediaTypeText,
  STANDARD_MEDIA_TYPE_FORMAT as format,
} from '@ltr8/http';

const html = format.read('Text/HTML; Charset="UTF-8"'); // { type: 'text', subtype: 'html', parameters: [{ name: 'charset', value: 'utf-8' }] }
format.write(html); // 'text/html;charset=utf-8', as mediaTypeText(html)
mediaTypeParameter(html, 'CHARSET'); // 'utf-8'
mediaTypesEqual(html, format.read('text/html;charset=utf-8')); // true
mediaTypeSuffix(format.read('application/problem+json')); // 'json'

format.tryRead('text'); // undefined
format.isValid('*/*'); // false: a media range is not a media type
format.readString('Text/HTML'); // 'Text/HTML', the text as given, where it is a media type
format.read('Content-Type: text/html', 14); // a range of a larger text, from 14 to its end
```

A media type is frozen plain data, read from any spelling to one value. The type, the subtype and
each parameter's name are in lower case; a value keeps its case, but for that of `charset`, which
is compared without it; and the parameters are in the order of their names, so that two media types
are the same exactly when their texts are. Nothing here knows a registry: any type, subtype and
parameter of the grammar is read.

A format reads and writes under one set of options, and `STANDARD_MEDIA_TYPE_FORMAT` is the format
of none. `mediaTypeFormat` makes one that admits only some media types:

```ts
import { mediaTypeFormat } from '@ltr8/http';

const json = mediaTypeFormat({
  types: ['application'],
  suffixes: ['json'],
  refuseParameters: true,
});
json.isValid('application/problem+json'); // true
json.read('text/html'); // throws MediaTypeConstraintError, constraint 'TYPES'
json.read('application/json; charset=utf-8'); // throws MediaTypeSyntaxError, reason 'PARAMETER', index 18
json.options; // { minLength: 0, maxLength: 1024, refuseParameters: true, types: […], suffixes: […] }
```

A suffix admits the subtype that is the suffix and one that ends with `+` and it: `json` admits
`application/json` and `application/problem+json`. `refuseParameters`, `false` where unset, the
standard's reading, changes what the grammar reads: a media type with a parameter is refused as
syntax, for `PARAMETER`, at the parameter's first character, after its `;` and the spaces and tabs
that follow it, before any fault of the parameter's own. An empty parameter is none, so `text/html;`
and `text/html; ;` are read. A write of a media type with a parameter is refused for `PARAMETER`
too, as a read of its canonical text is, at that text's first parameter. The length is judged first,
then the text's syntax, the parameters with it, then the type, then the suffix. A format is frozen,
and each of its functions needs no `this`: `const read = json.read` is a read.

### The reads and the writes

| Function                                                                | Answers                                                                                                          |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `read(text, from?, to?)`                                                | the media type the text or its range spells, or throws the read's refusal                                        |
| `tryRead(text, from?, to?)`                                             | the same, or `undefined` where it is refused; it calls no refusal                                                |
| `readValue(text, value, from?, to?)`                                    | what `value(text, from, to, slash, subtypeEnd)` makes of the media type, called once and only of a text admitted |
| `tryReadValue(text, value, from?, to?)`                                 | the same, or `undefined`                                                                                         |
| `readString(text, from?, to?)`                                          | the text as given, where `read` reads it                                                                         |
| `tryReadString(text, from?, to?)`                                       | the same, or `undefined`                                                                                         |
| `isValid(text, from?, to?)`                                             | whether `read` reads it                                                                                          |
| `write(mediaType)`                                                      | the canonical text, `mediaTypeText`'s, where the format's read would read it                                     |
| `writeParts(text, from, to, slash, subtypeEnd)`                         | the media type over `[from, to)`, as given, whose parts are where a read finds them                              |
| `writeString(text)`                                                     | the text as given, where `readString` reads it                                                                   |
| `isWritable(mediaType)`, `isWritableParts(…)`, `isWritableString(text)` | whether the write would write it                                                                                 |

A range is in UTF-16 units, and every index a read hands or throws is into the text given, counted
from its start. A range that is no range of the text is a `RangeError`, of every read, quiet or not,
and an absent bound is `undefined` alone: `null` is no integer, and so no range. No read takes
octets: a text that is no string, a `Uint8Array`, an array or a revoked proxy among them, is a
`TypeError` of a read that throws, and `undefined` or `false` of one that does not, and nothing of
it is read.

What a format writes, its read reads back to the same media type. What its read refuses, its write
refuses, for the same reason, index or constraint. The one exception is the bound on the length,
which judges the text read: the canonical text may be shorter than `minLength`, or longer than
`maxLength`, where the text read was not, and `write` refuses it for that.

`write` and `isWritable` take any object of a media type's shape and grammar, as a read makes one:
a `type` and a `subtype` that are RFC 6838 names in lower case, and `parameters` whose names are
tokens in lower case, each after the one before it, and whose values hold no character a quoted
string cannot, `charset`'s in lower case. A copy of a read's value, from another build of the
package, another realm or `structuredClone`, is written as the value; any other object is a
`TypeError`. Each field of the caller's object is read once, the `parameters` by index over one
read of their `length`, a hole being no parameter and no iterator of the caller's being called, and
the copy alone is judged and spelt. So a getter that answers otherwise on a second read, a proxy or
an array with an iterator of its own cannot make a write judge one value and spell another: what
the check takes, the write writes as a text that reads back to an equal value.

### A refusal of the caller's own

A format throws what its refusal answers. A caller that words its own message, or throws its own
error, gives a `readRefusal` or a `writeRefusal`, an object of three methods; one that keeps some of
the library's spreads `MEDIA_TYPE_READ_REFUSAL` or `MEDIA_TYPE_WRITE_REFUSAL`:

```ts
import { MEDIA_TYPE_READ_REFUSAL, mediaTypeFormat } from '@ltr8/http';

const format = mediaTypeFormat({
  types: ['text'],
  readRefusal: {
    ...MEDIA_TYPE_READ_REFUSAL,
    constraint: (text, from, to, format, constraint, slash, subtypeEnd) =>
      new TypeError(`${constraint}: the type ends at ${slash - from}`),
  },
});
```

A read's refusal is handed the very text the read was given, the range, the format, and why: the
reason and the index (`undefined` for `NO_SLASH`), the constraint with the text's length in code
points and the bound, or the constraint with where the `/` and the subtype's end stand. A media
type's write refusal is handed text and never a value, with the range of it written, its `syntax`
and `constraint` as a read's are: the caller's text of a `writeString`, all of it; the very text of
a `writeParts` and its range; or the canonical text of a media type, spelt only for the refusal,
all of it. Every index counts from the start of the text handed, and is the index the library's
own error carries, as a read of that text or that range would refuse it. Of a length, it is handed
no text, but the count and the bound. A format given the library's own refusal by name,
`MEDIA_TYPE_WRITE_REFUSAL` or `MEDIA_TYPE_READ_REFUSAL`, and an `Accept` format given
`ACCEPT_READ_REFUSAL` or `ACCEPT_WRITE_REFUSAL`, is the format given none, and a copy of one, as
`{ ...MEDIA_TYPE_WRITE_REFUSAL }`, refuses as it does. A refusal is called only where a read or a
write refuses, and never by a quiet read or a check.

A format reads each option once, where it is made, into a frozen copy that it judges, keeps and
states as `format.options`: `types` and `suffixes` are read by index over one read of their
`length`, and no iterator of the caller's is called. A refusal's methods are read once too, each
checked to be a function, and called with the caller's object as `this`, so that a refusal written
as a class works, and a method changed after the format is made changes nothing. A refusal that is
`null`, or no object of the three functions, is a `TypeError`.

### How long a text may be

| What is read | Default | At most | Counted in                                                       |
| ------------ | ------- | ------- | ---------------------------------------------------------------- |
| A media type | 1,024   | 8,192   | code points of the text as it is written, its whitespace with it |

The bounds are this library's and no standard's. A format takes a longer text:

```ts
import { mediaTypeFormat, STANDARD_MEDIA_TYPE_FORMAT } from '@ltr8/http';

const long = `multipart/mixed;boundary=${'a'.repeat(2000)}`;
STANDARD_MEDIA_TYPE_FORMAT.isValid(long); // false: MAX_LENGTH, its bound 1024
mediaTypeFormat({ maxLength: 4096 }).read(long).type; // 'multipart'
```

A text longer than the greatest bound is for a reader of one's own.

A text past the bound is refused before it is read, so it may be a media type or not. It is
refused for the constraint `MAX_LENGTH`: a `MediaTypeConstraintError` whose message says
`the text is longer than maxLength, 1024 code points: it is 1025`, whose `bound` is 1024 and whose
`count` is the text's length in code points, 1025, the figure a caller's refusal is handed.
`minLength`, 0 where it is not given, refuses a shorter text as `MIN_LENGTH`. A read of a range
holds the range's length, and a write the length of the text it would have written.

Only a text that is read is bounded: `isMediaTypeName` and `mediaTypeText` take no bound, a name
being at most 127 characters by its RFC.

## What it refuses

A type and a subtype are names of RFC 6838 §4.2, 1 to 127 characters, counted in code points. A
parameter is a token name, `=` at once, and a token or a quoted string, as RFC 9110 §5.6.6 writes
it; spaces and tabs stand only about the `;`; and a parameter given twice is refused, since RFC 6838
§4.3 makes it an error and no reader could know which to believe.

A text refused is a `MediaTypeSyntaxError`, a `SyntaxError`, with one of fifteen reasons and, but
for `NO_SLASH`, an `index` in UTF-16 units, as `String.prototype.at` takes it, counted from the
start of the text, whatever range of it was read or written; of a write of a media type, an index
into the canonical text it would have written. `PARAMETER` is the reason of `refuseParameters`
alone. A media type that a format's `types` or `suffixes` refuses, or a text of a length the options
refuse, is a `MediaTypeConstraintError`, a `RangeError`, with the `constraint` and, of a length, the
`bound` it held the text to, the `minLength` or `maxLength`, and the `count`, the text's length in
code points; both are absent for every other constraint. A minor version may add a reason or a
constraint; a caller that matches every reason or every constraint keeps a default case.

The quiet reads and the checks never throw for the text or the value they are given, but for a
range that is none and what the caller's own code throws, a getter or a proxy of theirs:
`isWritable`, `isWritableParts` and `isWritableString` answer `false` for what is no media type,
no parts or no string, where the write throws a `TypeError`. A check catches nothing.

Either error is a `MediaTypeParserError`, the type `MediaTypeSyntaxError |
MediaTypeConstraintError`, and `isMediaTypeParserError(e)` tells one from any other value: what
catching every refusal of a read, and no other error, asks. `instanceof` narrows the union to each
kind. No refusal of this library is a limit, the kind no option moves: a `maxLength` may be raised
to 8,192, and a text past even that is refused as `MAX_LENGTH`, its `bound` the figure. A minor
version may add a kind of refusal, as it may a reason, so a caller that narrows over the kinds keeps
a default arm.

A refusal holds nothing of the text, and is safe to log: its message, its fields and its `detail`
state the reason, the index and, of a name too long, its length, or the option, its bound and the
text's length, and no character of the text, quoted or otherwise; and it has no `cause`. A caller
that shows the text quotes it itself, with `@ltr8/unicode-units`' `quote`:

```ts
import { quote } from '@ltr8/unicode-units';
import { MediaTypeSyntaxError, STANDARD_MEDIA_TYPE_FORMAT } from '@ltr8/http';

try {
  STANDARD_MEDIA_TYPE_FORMAT.read(header);
} catch (e) {
  if (e instanceof MediaTypeSyntaxError) log(`Content-Type ${quote(header)} ${e.detail}`);
}
```

### From 1.0

The parsers are formats, and no name of 1.0's reads is kept:

| 1.0                                                                           | Now                                                                           |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `parseMediaType(text)`                                                        | `STANDARD_MEDIA_TYPE_FORMAT.read(text)`                                       |
| `tryParseMediaType(text)`                                                     | `STANDARD_MEDIA_TYPE_FORMAT.tryRead(text)`                                    |
| `isValidMediaType(text)`                                                      | `STANDARD_MEDIA_TYPE_FORMAT.isValid(text)`                                    |
| `mediaTypeRefusal(text)`                                                      | the error a read throws, or a `readRefusal` of the caller's own               |
| `mediaTypeParser(options)`                                                    | `mediaTypeFormat(options)`                                                    |
| `parser.parse`, `parser.tryParse`, `parser.isValid`                           | `format.read`, `format.tryRead`, `format.isValid`                             |
| `parser.refusal(text)`                                                        | the error `format.read` throws, or a `readRefusal` of the caller's own        |
| `parser.violation(mediaType)`                                                 | `format.isWritable(mediaType)`, and the constraint `format.write` refuses for |
| `MediaTypeParser`, `MediaTypeParserOptions`, `ResolvedMediaTypeParserOptions` | `MediaTypeFormat`, `MediaTypeFormatOptions`, `ResolvedMediaTypeFormatOptions` |
| `MediaTypeRefusal`, `MediaTypeSyntaxRefusal`, `MediaTypeConstraintRefusal`    | none: a refusal is an error, or what the caller's refusal makes               |
| `allowParameters: false`                                                      | `refuseParameters: true`                                                      |
| `allowParameters`, any value                                                  | a `TypeError` of `mediaTypeFormat`, which names `refuseParameters`            |
| the constraint `ALLOW_PARAMETERS`, a `MediaTypeConstraintError`               | the reason `PARAMETER`, a `MediaTypeSyntaxError`, with an `index` of a read   |

`mediaTypeText` is the canonical text still, which `write` writes. `format.options` states
`minLength`, 0 where it was not given, and `refuseParameters`, `false` where it was not given, in
place of `allowParameters`. A caller that set `allowParameters: false` sets
`refuseParameters: true`, and one that caught the constraint `ALLOW_PARAMETERS` catches the
`MediaTypeSyntaxError` and matches the reason `PARAMETER`. The old key is refused, and never
honoured: `mediaTypeFormat` and `mediaTypeOptionViolations` given `allowParameters` as anything but
`undefined` throw a `TypeError`, `allowParameters is removed: refuseParameters takes its place`, so
that a JavaScript caller that still sets it is not read more widely than before. Every other key
the options do not name is ignored, as it was. A write also judges the length of the canonical
text, which `parser.violation` did not.

## The field grammar

RFC 9110 section 5's grammar of a field, as functions over a text or a range `[from, to)` of one,
every index into the text given in UTF-16 units. None takes options, and none bounds the length:
each reads its text once, and the reader of a field bounds the field.

```ts
import {
  isToken,
  listElementEnd,
  listElementStart,
  parseFieldValue,
  parseQuotedString,
  tokenEnd,
  tokenOrQuotedString,
} from '@ltr8/http';

isToken('gzip'); // true: one or more tchar, RFC 9110 §5.6.2
tokenEnd('gzip;q=1'); // 4
parseQuotedString('"a\\"b"'); // 'a"b'
tokenOrQuotedString('a b'); // '"a b"', and 'utf-8' as itself
parseFieldValue('text/html, */*'); // the text itself, where it is a field value

// RFC 9110 §5.6.1's list, as a recipient reads one: empty elements and the whitespace beside a
// comma are the list's, a comma in a quoted string separates nothing.
const field = 'a, b;x="1,2" ,, c';
for (let at = listElementStart(field); at < field.length;) {
  const end = listElementEnd(field, at);
  console.log(field.slice(at, end)); // 'a', 'b;x="1,2"', 'c'
  at = listElementStart(field, end);
}
```

| Function                                                      | Answers                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `isTchar(c)`, `isOwsChar(c)`                                  | whether the code point is a `tchar`, or a space or a tab                                          |
| `isToken`, `isFieldName`                                      | whether the text is one or more `tchar`                                                           |
| `tokenEnd`, `tokenStart`, `owsEnd`, `owsStart`                | where a run of `tchar`, or of spaces and tabs, that begins the range ends, or that ends it begins |
| `listElementStart`, `listElementEnd`                          | where the next element of a list begins, and where the element that begins there ends             |
| `parseQuotedString`, `tryParseQuotedString`, `isQuotedString` | the text a quoted string quotes, each `\` read as the character after it                          |
| `tokenOrQuotedString(value)`                                  | the value as a token where it is one, and otherwise quoted, as a parameter's value is written     |
| `parseFieldValue`, `tryParseFieldValue`, `isFieldValue`       | the text itself, where it is a field value                                                        |

A text refused is a `FieldSyntaxError`, a `SyntaxError`, with one of ten reasons and an `index`. A
character beyond ASCII is refused in a quoted string and a field value: RFC 9110's `obs-text` is
octets, and a text cannot tell an octet read as one character from one decoded as UTF-8. The list
rule is RFC 9110's and not RFC 9651's, for a field whose elements are tokens, parameters and quoted
strings; it must not be used on one whose element may hold a `"` or a `\` that is no quoted
string's, as an entity-tag may.

## Accept

`STANDARD_ACCEPT_FORMAT` and `acceptFormat({ minLength, maxLength })` read the value of an
`Accept` field, RFC 9110 §12.5.1, by the list rule, each element a media range and its weight:

```ts
import {
  acceptText,
  acceptWeight,
  STANDARD_ACCEPT_FORMAT as accept,
  STANDARD_MEDIA_TYPE_FORMAT as mediaType,
} from '@ltr8/http';

const field = accept.read('text/html, application/xml;q=0.9, */*;q=0.8');
field.ranges[1]; // { type: 'application', subtype: 'xml', parameters: [], weight: 900 }
acceptWeight(field, mediaType.read('image/png')); // 800, of */*
acceptText(field); // 'text/html, application/xml;q=0.9, */*;q=0.8'
accept.readMediaRange('text/*;q=0.5'); // one element alone, read as the field reads it
```

A media range is a media type's type and subtype, either `*` where the range admits it, its
parameters as a media type's, and its weight, in thousandths from 0 to 1,000, 1,000 where it has no
`q`. A `q` in any case and in any place is the weight and no parameter. `acceptWeight` answers the
weight of the most specific range that matches, the first of two as specific, and 0 where none
does; a field of no range, the empty text among them, gives every media type 0.

The format reads by `read`, `tryRead`, `readMediaRange`, `tryReadMediaRange`, `readString`,
`tryReadString`, `isValid` and `isValidMediaRange`, and writes by `write`, `writeMediaRange` and
`writeString`, each with its `isWritable…` check. A value's write is refused for its length alone,
counted and not made. A text refused is an `AcceptSyntaxError` with one of fourteen reasons, a
media type's and `WEIGHT`, and an `index` into the whole field; a length refused is an
`AcceptConstraintError` with its `bound` and its `count`, in code points. Either is an
`AcceptParserError`, which `isAcceptParserError` tells, and neither is a `MediaTypeParserError`.
`readRefusal` and `writeRefusal` are a caller's own, as a media type format's are, with
`ACCEPT_READ_REFUSAL` and `ACCEPT_WRITE_REFUSAL` the library's. Its writes take any object of an
`Accept`'s or a media range's shape and grammar, read once as a media type format's are: a range's
type `*` only before a subtype `*`, no parameter named `q`, and a weight an integer from 0 to
1,000; the `ranges` by index, a hole being no range.

## Figures

Every figure the library takes or answers is a `number`, since none can pass
`Number.MAX_SAFE_INTEGER`, 2^53 - 1: an index, a range's `from` and `to`, a slash's and a subtype's
end, `minLength` and `maxLength`, a length error's `bound` and `count`, the count handed to a
refusal, and a media range's `weight`. None is a `bigint`. An index a refusal has not, of a media
type's `NO_SLASH`, is `undefined`, where the Java's is -1.

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in and no DOM API.
- One dependency, `@ltr8/unicode-units`, of the same family, which counts a text in code points
  and quotes an option's entry that no format can be made with. Nothing outside
  the family.
- ESM and CommonJS builds, with type declarations for each.

## Building

```
./scripts/fetch-references.sh    # the conformance suite the tests read, from the hub
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build            # tsup: ESM, CommonJS and declarations into dist/
npm run check:package    # publint and are-the-types-wrong over the packed archive
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

## Issues and contributions

Every port of the project answers the same questions. The ports agree on `MAJOR.MINOR`, and the
patch is each port's own: every port at one `MAJOR.MINOR` has the same surface and gives the same
answers, but for the
[differences the hub lists](https://github.com/ltr8-io/ltr8-http/blob/main/docs/differences.md).

A problem with this library, or with the project, is reported at the hub's
[issues](https://github.com/ltr8-io/ltr8-http/issues), whichever port it concerns. Pull requests
are not accepted here: the ports must answer alike, so a change is made by the project across
every port at once, from an issue at the hub, which a pull request to one port cannot do. The
hub's [CONTRIBUTING.md](https://github.com/ltr8-io/ltr8-http/blob/main/CONTRIBUTING.md) gives the
policy in full.

## Origin

`@ltr8/http` is written for [TSON](https://tson.io) (Typed Schema Object Notation), whose values
include media types. It knows nothing of TSON and is useful without it.

## Licence

Copyright (c) 2026, [Litterat Pty Ltd](https://litterat.io).

Apache License 2.0; see [LICENSE](LICENSE).
