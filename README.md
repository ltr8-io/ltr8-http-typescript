# @ltr8/http

`@ltr8/http` is a TypeScript library that reads the values an HTTP field carries, each to the RFC
that defines it. The first is the media type of
[RFC 6838](https://www.rfc-editor.org/rfc/rfc6838), with the parameters of
[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) and the structured syntax suffix of
[RFC 6839](https://www.rfc-editor.org/rfc/rfc6839): a top-level type and a subtype, as in
`text/html`, and parameters, as in `charset=utf-8`.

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
  allowParameters: false,
});
json.isValid('application/problem+json'); // true
json.read('text/html'); // throws MediaTypeConstraintError, constraint 'TYPES'
json.options; // { minLength: 0, maxLength: 1024, allowParameters: false, types: […], suffixes: […] }
```

A suffix admits the subtype that is the suffix and one that ends with `+` and it: `json` admits
`application/json` and `application/problem+json`. The options are judged parameters, type, suffix.
A format is frozen, and each of its functions needs no `this`: `const read = json.read` is a read.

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
from its start. A range that is no range of the text is a `RangeError`, of every read, quiet or not;
a text that is no string is a `TypeError` of a read that throws, and `undefined` or `false` of one
that does not.

What a format writes, its read reads back to the same media type. What its read refuses, its write
refuses, for the same reason, index or constraint. The one exception is the bound on the length,
which judges the text read: the canonical text may be shorter than `minLength`, or longer than
`maxLength`, where the text read was not, and `write` refuses it for that.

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
points and the bound, or the constraint with where the `/` and the subtype's end stand. A write's
refusal is handed text and never a value: the caller's text, the range's text of a `writeParts`, or
the canonical text of a media type, spelt only for the refusal, every index from its start; and of
a length, no text, but the count and the bound. A refusal is called only where a read or a write
refuses, and never by a quiet read or a check.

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
`the text is longer than maxLength, 1024 code points`, whose `bound` is 1024 and whose `count` is
the text's length. `minLength`, 0 where it is not given, refuses a shorter text as `MIN_LENGTH`. A
read of a range holds the range's length.

Only a text that is read is bounded: `isMediaTypeName` and `mediaTypeText` take no bound, a name
being at most 127 characters by its RFC.

## What it refuses

A type and a subtype are names of RFC 6838 §4.2, 1 to 127 characters, counted in code points. A
parameter is a token name, `=` at once, and a token or a quoted string, as RFC 9110 §5.6.6 writes
it; spaces and tabs stand only about the `;`; and a parameter given twice is refused, since RFC 6838
§4.3 makes it an error and no reader could know which to believe.

A text refused is a `MediaTypeSyntaxError`, a `SyntaxError`, with one of fourteen reasons and, but
for `NO_SLASH`, an `index` in UTF-16 units, as `String.prototype.at` takes it. A media type that a
format's options refuse, or a text of a length they refuse, is a `MediaTypeConstraintError`, a
`RangeError`, with the `constraint` and, of a length, the `bound` it held the text to, the
`minLength` or `maxLength`, and the `count`, the text's length; both are absent for every other
constraint. A minor version may add a reason or a constraint; a caller that matches every reason or
every constraint keeps a default case. The quiet reads and the checks throw nothing for a text,
whatever they are given, but a range that is none.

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

`mediaTypeText` is the canonical text still, which `write` writes. `format.options` states
`minLength`, 0 where it was not given. A write also judges the length of the canonical text, which
`parser.violation` did not.

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in and no DOM API.
- One dependency, `@ltr8/unicode-units`, of the same family, which counts a text in code points
  and quotes an option's entry that no parser can be made with. Nothing outside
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
