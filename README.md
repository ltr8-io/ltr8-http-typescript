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
  isValidMediaType,
  mediaTypeParameter,
  mediaTypeRefusal,
  mediaTypesEqual,
  mediaTypeSuffix,
  mediaTypeText,
  parseMediaType,
  tryParseMediaType,
} from '@ltr8/http';

const html = parseMediaType('Text/HTML; Charset="UTF-8"'); // { type: 'text', subtype: 'html', parameters: [{ name: 'charset', value: 'utf-8' }] }
mediaTypeText(html); // 'text/html;charset=utf-8'
mediaTypeParameter(html, 'CHARSET'); // 'utf-8'
mediaTypesEqual(html, parseMediaType('text/html;charset=utf-8')); // true
mediaTypeSuffix(parseMediaType('application/problem+json')); // 'json'

tryParseMediaType('text'); // undefined
isValidMediaType('*/*'); // false: a media range is not a media type
mediaTypeRefusal('text/html; charset'); // { reason: 'PARAMETER_NAME', index: 18, detail: … }
```

A media type is frozen plain data, read from any spelling to one value. The type, the subtype and
each parameter's name are in lower case; a value keeps its case, but for that of `charset`, which
is compared without it; and the parameters are in the order of their names, so that two media types
are the same exactly when their texts are. Nothing here knows a registry: any type, subtype and
parameter of the grammar is read.

A parser admits only some media types:

```ts
import { mediaTypeParser } from '@ltr8/http';

const json = mediaTypeParser({
  types: ['application'],
  suffixes: ['json'],
  allowParameters: false,
});
json.isValid('application/problem+json'); // true
json.refusal('text/html'); // { constraint: 'TYPES' }
```

A suffix admits the subtype that is the suffix and one that ends with `+` and it: `json` admits
`application/json` and `application/problem+json`. The options are judged parameters, type, suffix.

### How long a text may be

| What is read | Default | At most | Counted in                                                       |
| ------------ | ------- | ------- | ---------------------------------------------------------------- |
| A media type | 1,024   | 8,192   | code points of the text as it is written, its whitespace with it |

The bounds are this library's and no standard's. A parser takes a longer text:

```ts
import { mediaTypeParser, mediaTypeRefusal } from '@ltr8/http';

const long = `multipart/mixed;boundary=${'a'.repeat(2000)}`;
mediaTypeRefusal(long); // { constraint: 'MAX_LENGTH', bound: 1024 }
const parser = mediaTypeParser({ maxLength: 4096 });
parser.parse(long).type; // 'multipart'
```

A text longer than the greatest bound is for a reader of one's own.

A text past the bound is refused before it is parsed, so it may be a media type or not. It is
refused for the constraint `MAX_LENGTH`: a `MediaTypeConstraintError` whose message says
`the text is longer than maxLength, 1024 code points`, and whose `bound` is 1024. A refusal tells it
from a malformed text: `'constraint' in refusal`. `minLength` is optional, and refuses a shorter
text as `MIN_LENGTH`.

Only a text that is read is bounded: `isMediaTypeName` and `mediaTypeText` take no bound, a name
being at most 127 characters by its RFC.

## What it refuses

A type and a subtype are names of RFC 6838 §4.2, 1 to 127 characters, counted in code points. A parameter is a token
name, `=` at once, and a token or a quoted string, as RFC 9110 §5.6.6 writes it; spaces and tabs
stand only about the `;`; and a parameter given twice is refused, since RFC 6838 §4.3 makes it an
error and no reader could know which to believe.

A text refused is a `MediaTypeSyntaxError`, a `SyntaxError`, with one of fourteen reasons and, but
for `NO_SLASH`, an `index` in UTF-16 units, as `String.prototype.at` takes it. A media type that a
parser's options refuse, or a text of a length they refuse, is a `MediaTypeConstraintError`, a
`RangeError`, with the `constraint` and, of a length, the `bound` it held the text to, the
`minLength` or `maxLength`; `bound` is absent for every other constraint. A minor version may add a
reason or a constraint; a caller that matches every reason or every constraint keeps a default
case. `mediaTypeRefusal`, and a parser's `refusal`, answer the same as frozen data and make no
error; `tryParseMediaType` and `isValidMediaType` throw nothing, whatever they are given.

Either error is a `MediaTypeParserError`, the type `MediaTypeSyntaxError |
MediaTypeConstraintError`, and `isMediaTypeParserError(e)` tells one from any other value: what
catching every refusal of a read, and no other error, asks. `instanceof` narrows the union to each
kind. No refusal of this library is a limit, the kind no option moves: a `maxLength` may be raised
to 8,192, and a text past even that is refused as `MAX_LENGTH`, its `bound` the figure. A minor
version may add a kind of refusal, as it may a reason, so a caller that narrows over the kinds keeps
a default arm.

A refusal holds nothing of the text, and is safe to log: its message, its fields and its `detail`
state the reason, the index and, of a name too long, its length, or the option and its bound, and
no character of the text, quoted or otherwise; and it has no `cause`. A caller that shows the text
quotes it itself, with `@ltr8/unicode-units`' `quote`:

```ts
import { quote } from '@ltr8/unicode-units';
import { MediaTypeSyntaxError, parseMediaType } from '@ltr8/http';

try {
  parseMediaType(header);
} catch (e) {
  if (e instanceof MediaTypeSyntaxError) log(`Content-Type ${quote(header)} ${e.detail}`);
}
```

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
