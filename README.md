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

The repository holds the build and no implementation yet, and nothing is released. The library is
being prepared within the TSON implementations for Java and TypeScript, which write and confirm it
first, and it moves here once they have confirmed it.

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in and no DOM API.
- No dependencies.
- ESM and CommonJS builds, with type declarations for each.

## Building

```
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

Every port of the project answers the same questions, and the same version number means the same
answers in each, but for the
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
