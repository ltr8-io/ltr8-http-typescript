# @ltr8/http — the values an HTTP field carries

A TypeScript library that reads the values an HTTP field carries, each to its RFC: the media
type of RFC 6838, with the parameters of RFC 9110 and the structured suffix of RFC 6839,
the value of an `Accept` field, and RFC 9110 section 5's field grammar.
Its runtime dependencies are of the ltr8 family alone: it may depend on another ltr8 library, and
on nothing outside the family. It has one, `@ltr8/unicode-units`, which counts a text in code
points and quotes an option's entry that no format can be made with, and
`scripts/smoke.sh` checks that the archive installs nothing but itself and that.

`README.md` is the account a consumer reads.

This repository is the TypeScript port of the ltr8-http project, one library in several
languages, managed from its hub, `../ltr8-http`
([ltr8-io/ltr8-http](https://github.com/ltr8-io/ltr8-http)). The hub holds what every port
shares:

- the issues, for every port: this repository takes none and keeps no list of outstanding work;
- `conformance/` — the suite that says the ports agree;
- `docs/surface.md` — each question's name in each language;
- `docs/differences.md` — the differences that are deliberate;
- `docs/releasing.md` — the rules every release keeps.

Five rules are the project's:

- **No port is the reference.** Where two ports differ is settled by the RFC that defines the
  value, and never by what another port answers.
- **The value's type is the host's, where it has one.** Each value the library reads is answered
  with the platform's own type for it, preferably an immutable one, and no new type is defined
  beside it: the library parses strictly itself, answers with the platform's type, and adds what
  the type lacks as functions over it. Where the platform has no such type, or its type cannot hold
  the standard's value exactly, the library defines its own. The ports agree in their answers, not
  in their types.
- **A parser refuses with a typed syntax exception** that carries a stable reason code and an
  index, and nothing returns null. The reason and the index are the contract between ports; the
  message is this port's own. A check that answers a boolean, with no exception, may stand beside a
  parser.
- **A change starts from an issue at the hub**, which a commit and a pull request name as
  `Refs ltr8-io/ltr8-http#N` and never close: an issue that names ports is closed at the hub, when
  its fix is released in every port it names. No issue is opened here, and no pull request is
  taken from outside the project (`CONTRIBUTING.md`): a change is made in every port at once.
- **The ports agree on `MAJOR.MINOR`, and the patch is this port's own.** Every port at one
  `MAJOR.MINOR` has the same surface and gives the same answers, but for the differences
  `docs/differences.md` lists. A minor or major version changes what a caller sees, and is released
  in every port together, on the owner's word; a port with nothing to change still releases the
  number. A patch is this port's alone: a fix to a defect against the suite, to the cost or to the
  build, or what npm alone needs for the packaging, that breaks no dependent. It changes no surface
  and no answer the suite asks for, and moves no other port's number. A prerelease is this port's
  own, `1.0.1-rc.0`, and claims no alignment.

The library was written in the TSON implementation for TypeScript,
`litterat/ltr8-io-tson-typescript`, and imported here with its tests; the commit that brought it
names its source in an `Imported-from:` trailer.

## Build

**This list is the CI job, in order** (`.github/workflows/ci.yml`).

```bash
./scripts/fetch-references.sh    # the hub's suite, at its pinned commit
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build            # tsup, ESM + CJS + dts
npm run check:package    # publint + are-the-types-wrong
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

CI runs the job on Node 24, the oldest `package.json` admits, and on the newest released line.

`test/hub/` asks the library every case of the hub's conformance suite but those of octets, which it
skips, through every entry point it gives the case's format. `test/hub/suite.ts` is the reader: it
reads a suite to the contract in its `README.md`, at version 3 of the case format, and judges each
case. It holds nothing of this library, so that another TypeScript port whose hub is at version 3
copies it unchanged, with its own tests `test/hub/suite.test.ts` and `test/hub/engine.test.ts`; its
header says what a library's adapter gives. `test/hub/engine.test.ts` proves, by a small made-up
library, each part of the contract this library's suite does not reach, each by a wrong answer it
fails. `test/hub/http.ts` is this library's adapter: its eighteen formats, their entry points, its
refusals, the caller's refusals each read and write of a media type and of `Accept` is asked through
as well, and the figures a run comes to (`COUNTS`). The field grammar's functions, `isMediaTypeName`
and `acceptWeight` are asked as a format the adapter makes of those functions, which takes no
caller's refusal, each entry naming the export it calls; `accept-text` is asked of `acceptFormat`'s
reads with `acceptText`, of its write of the text as given, `writeString` and `isWritableString`,
as `accept` is, and of the same reads followed by its `write` and `isWritable` (`also`);
the adapter gives `isTchar` and `isOwsChar` the input's code point, has the reader map the index of
a run as it maps a refusal's, to code points from the range's start, writes a weight as its digits,
and walks `list-elements` by `listElementStart` and `listElementEnd`. `test/hub/http.test.ts` runs
the suite through it, and proves by planted wrong answers each comparison over this library's cases
and each conversion the adapter makes. Each case's judge tells a tally every entry point it asks,
and is faulted for one the case's shape requires and it did not ask, and for one it asked that the
shape does not require; the totals over the suite are held to exact figures, which change with the
pin. Every function of the package the adapter calls, beside the members of a format the reader
calls, goes through the reader's `recorded`, each named in the `moreRequired` of the cases that ask
it, and so does every function a format of functions answers through; the reader holds the package's
exports both ways to what it asks and what the adapter sets aside by name (`EXPORTS`). It finds the
hub where `LTR8_HUB_HTTP` names a checkout, or in the directory `LTR8_HUBS` names, or in
`.references/hubs/`, or beside this repository. **A hub that is not found reads green**: its cases
skip unless `LTR8_REQUIRE_HUB_VECTORS` is set, as CI and the release set it. The commit is pinned in
`scripts/fetch-references.sh`, which writes it to `PIN` beside the cases, and in the adapter's
`PIN`, to which the reader holds the checkout; moving it is a change like any other, of both.

Packing builds first (`prepack`), so an archive made by `npm pack` or any publish holds the source
at hand, never a `dist/` left from an earlier build.

## A change

All work goes through a pull request: a branch off `main`, a pull request against `main`, and
nothing committed to `main` directly. A commit to a branch waits for nothing.

A pull request of code is assessed by an agent that did not write it, one given this repository
and the pull request and nothing else, and its assessment is a comment on the pull request. Code
is everything but prose: sources, tests, the build, the workflows and the scripts. A pull request
of documentation alone, the Markdown files, needs no assessment. The hub's manager merges, as a
merge commit, when the assessment is clean and CI is green for the head commit. A finding goes
back to the writer, and the pull request is assessed again.

Whoever writes a change does not assess it and does not merge it.

### Before a pull request

Run these and report the results; fix what fails.

1. **The CI job, every step and in its order** (Build): `npm ci` and never a fresh resolve,
   typecheck, lint, format, the tests, the build, `check:package`, the smoke test. Count the tests
   that ran from the test run's summary, and say which Node ran them: CI runs the Nodes this
   machine lacks.
2. **A fix's test fails without the fix.** Undo the source change in the working tree, rerun the
   new test, watch it fail, restore. Say in the report that you did. A test that passes either
   way guards nothing.
3. **Comments in every edited file say why, never what**: the ones the edit made untrue or
   unnecessary are deleted, and none was added to describe the change (Conventions).
4. **`README.md` says what the library now does.** A change a caller can see changes the README
   in the same pull request.
5. **This file's invariants are updated only if an invariant changed**, and each still names the
   test that holds it.
6. **A change to the surface is a change for its consumers.** `test/surface.test.ts` and
   `scripts/smoke.sh` list the exports exactly, and the hub's `docs/surface.md` names each. Until
   a version is published the names are free to change.
7. **Check the hub's open issues**, which are the outstanding work
   (`gh issue list -R ltr8-io/ltr8-http`). Ask of each "does this branch settle it, or make it
   false?", not only the issue the work started from, and name each one that it does in the
   report, for the manager. Closing an issue is the hub's.

### The pull request

1. The issue at the hub that the work starts from (`gh issue view <n> -R ltr8-io/ltr8-http`): the
   defect or the goal, with the reproduction, and the durable record of _why_. It exists before
   the work does. No issue is opened in this repository; where the work has none at the hub, say
   so and wait for it.
2. One commit, or the cadence the manager set; the message ends `Refs ltr8-io/ltr8-http#N`, then
   the co-author line. Never a closing keyword (`Closes`, `Fixes`, `Resolves`) against a hub
   issue, in the commit or in the pull request: it would close the issue at the merge, and an
   issue that names ports is closed when its fix is released in every port it names.
3. `git push -u origin <branch>`, then `gh pr create --base main`.
4. CI, matched to the head commit: `gh pr checks --watch` can return at once with the _previous_
   commit's finished run.

   ```
   SHA=$(git rev-parse HEAD)
   gh run list --commit "$SHA" --json databaseId,status,conclusion
   gh run watch <id> --exit-status        # never piped: a pipe reports the last command's status
   ```

   Report the pull request's link and the conclusion for that SHA, with each Node of the matrix.
   Then stop: the assessment and the merge are not the writer's.

A tag is no part of a change: pushing `v<version>` starts a release.

## Releasing

A release waits for the owner's word for that version, and it is the one thing here that does. It
goes to npm, and once published a version is permanent. No npm token is stored anywhere.
`.github/workflows/release.yml` stages a version and nothing more, and staging publishes nothing.

A minor or major version is the project's: every port releases it together, each by its own steps,
under the rules of the hub's `docs/releasing.md`. A patch is this port's own, and is released here
alone.

1. A pull request, the release change, sets the version to the release, in `package.json` and
   `package-lock.json` alike (`npm version <version> --no-git-tag-version`). It heads the
   changelog's `## Unreleased` section with the version and the day, `## <version> - <day>`, and
   gives the README its install line, `npm install @ltr8/http`, in place of "Nothing is released
   yet". The hub pin in `scripts/fetch-references.sh` is already the hub commit tagged
   `vMAJOR.MINOR.0`.
2. CI is green for the release change's merge commit on `main`, matched by its SHA, and that
   commit, and no other, is tagged `v<version>`, on the owner's word.
3. Pushing the tag runs the release workflow. It refuses a tag that is not `v` and the version
   `package.json` states, or whose commit is not on `main`, and an npm that cannot stage, runs the
   steps of the CI job, and ends with `npm stage publish --provenance`, under the tag `latest`, or
   `next` for a prerelease. npm holds the version and shows it to nobody.
4. The owner looks at what is held (`npm stage list @ltr8/http`,
   `npm stage download <stage-id>`) and publishes it with `npm stage approve <stage-id>`, or on
   npmjs.com; either asks for the owner's second factor. Nothing else publishes it. Where the day
   npm gives the version differs from the changelog's, a pull request corrects the changelog.

The `npm stage` commands need npm 11.15.0 or later, the version they are new in. The workflow
stages with the npm its Node brings and installs none, so it states the same number (`needed`, in
the step that refuses) and stops before it builds anything where that npm is older.

The workflow is the package's trusted publisher only once the owner makes it so, and a package
that does not exist yet has none: a workflow with no trusted publisher fails its last step with
E401, and stages nothing. So the first version takes the owner, signed in, before the tag is pushed:

1. The package is made by a version the owner stages and approves by hand. That is the release
   itself, staged from a checkout of the tagged commit after the steps of the CI job, with no
   provenance, since `--provenance` needs CI; or a version that is no release, as
   `@ltr8/unicode-units` has `0.0.0-stage` before its 1.0.0, so that the release is staged by the
   workflow, with its provenance. The owner chooses.
2. The workflow is made its trusted publisher:

   ```bash
   npm trust github @ltr8/http --file release.yml \
     --repo ltr8-io/ltr8-http-typescript --allow-stage-publish
   ```

After it, every version goes by the steps above.

## Conventions

- Runtime dependencies of the ltr8 family alone: `@ltr8/unicode-units`. Node 24 or later and
  current browsers: no Node built-in and no DOM API in `src/`, which `tsconfig.json`'s empty
  `types` enforces.
- Functions over plain data.
- **A comment says why, never what.** Present tense, current contract: no dates, no "used to", no
  "no longer". An edit deletes the comments it makes untrue.
- `src/index.ts` is the whole surface, an explicit list. Its comment, and that of each exported
  declaration, says what: what a caller may pass and what comes back.
- A behaviour is pinned by a test that asserts results exactly, and a fix's test is shown to fail
  without the fix.
- No literal control, BOM, NEL, LS or PS character and no lone surrogate in source or tests:
  `\uXXXX` escapes.
- `noUncheckedIndexedAccess` is on and non-null assertions are not used: an indexed read is
  written `?? 0` where the index is in bounds by construction.
- Dev dependencies are pinned exactly, so that a tool's release breaks no build. A change moves a
  pin.

## Invariants

Each is easy to break silently; the test that holds it is named.

- The runtime exports are exactly those `surface.test.ts` lists, in the ES module and in the
  CommonJS build alike (`surface.test.ts`, `scripts/smoke.sh`).
- **Two media types are the same exactly when their texts are**: names folded by ASCII alone, the
  parameters in the order of their names, `charset`'s value in lower case and every other as it is
  written (`media-type.test.ts`).
- **The text written reads back to an equal media type**, whatever a value holds
  (`media-type.test.ts`).
- **The rules are judged in one order**: the `/`, a media range, the type, the subtype, then the
  parameters from the left (`syntax-reason.test.ts`).
- **A text of a length the options refuse is refused before it is read**, as a constraint and
  with no media type. A length counts code points, a lone surrogate one, so that every port refuses
  the same texts, and by default is at most 1,024 (`length.test.ts`).
- **A name's length counts code points and an index UTF-16 units**, and a refusal that names no
  position has no `index` field at all (`syntax-reason.test.ts`, `refusal.test.ts`).
- **A read's refusal is handed what the library's error states**, the very text the read was given
  and its range, and is called only where a read refuses, never by a quiet read or a check; a
  write's refusal is handed text and never a value (`refusal.test.ts`, `format.test.ts`).
- **A ranged read gives the whole read's answer**, every index into the text given counted from its
  start, and a range that is none is a `RangeError` of every read, quiet or not
  (`format.test.ts`, `test/hub/http.test.ts`). So does the library's own error of a `writeParts`
  of a range, where a caller's write refusal is handed the range's text, each index from its start
  (`format.test.ts`).
- **A write of a media type is refused as a read of its canonical text**, with the same reason and
  index into that text, which a caller's write refusal is handed (`format.test.ts`).
- **What a format writes its read reads back, and what its read refuses its write refuses**, with
  the same reason, index, constraint and figures, but for a bound on the length, which judges the
  text read (`format.test.ts`, `test/hub/http.test.ts`).
- **A format is frozen and holds its options in force**, the defaults stated and no refusal among
  them, and each function needs no `this` (`format.test.ts`, `tie.test.ts`).
- **A factory reads each option once**, into the frozen copy it judges, keeps and states, a list by
  index over one read of its `length`; and a refusal's methods once, each checked to be a
  function and held in a frozen record that calls it by `Reflect.apply` with the caller's object
  as `this`, in `refusalOption` alone (`options-once.test.ts`).
- **Every refusal of a read is a `MediaTypeParserError`**, a `MediaTypeSyntaxError` or a
  `MediaTypeConstraintError`, which `isMediaTypeParserError` tells from every other value, and a
  constraint of a length carries the `bound` it held the text to and the `count`, the figure a
  caller's refusal is handed, and any other neither
  (`parser-error.test.ts`). No refusal is a limit, the kind no option moves, and the hub's README
  lists none (`test/hub/http.test.ts`).
- **The field grammar and `Accept` are read by the media type's own scans**: a range's names and
  parameters by the media type's code, a parameter's value written by `tokenOrQuotedString`'s, and
  a field split by `listElementStart` and `listElementEnd`, so that a caller who splits a field
  and reads each element gets the field's answer (`accept.test.ts`, `field-grammar.test.ts`,
  `test/hub/http.test.ts`).
- **A check never throws for the value it is given, but what the caller's own code throws**:
  `isWritable`, `isWritableParts`, `isWritableString` and `Accept`'s `isWritable…` answer `false`
  for what is no value, no parts or no string, where the write throws `TypeError`; a text that is
  no string, octets, an array or a revoked proxy among them, is judged by `typeof` alone and never
  read; a range that is none is a `RangeError` of both, `null` as a bound among them. No source
  file has a `try`, which ESLint's `no-restricted-syntax` refuses over `src/` (`format.test.ts`,
  `accept.test.ts`, `value-check.test.ts`, `range-and-types.test.ts`).
- **A write reads the caller's value once**, into a frozen copy that alone is judged, counted and
  spelt: each field once, an array by index over one read of its `length`, a hole as `undefined`,
  no iterator of the caller's called (`value-check.test.ts`).
- **A write takes only a value of its type's shape and grammar**, judged by its fields and never
  by who made it, so that a value from the other build (ESM or CommonJS), another installed copy,
  another realm or `structuredClone` writes as the value; any other object is a `TypeError`. Every
  value the check admits writes a text that reads back to an equal value (`value-check.test.ts`,
  `format.test.ts`, `accept.test.ts`, and the hub's adapter, which writes each case's stated value
  as plain data).
- **A weight is an integer of thousandths**, 0 to 1,000, so that no binary fraction stands for one
  (`accept.test.ts`).
- **A parameter given twice is found without reading the earlier ones again**, so many parameters
  cost no square (`grammar.test.ts`).
- **`refuseParameters` is judged with the text's syntax, and every other option after the text:
  type, then suffix.** Under `refuseParameters` a parameter is refused for `PARAMETER` at its first
  character, before any fault of its own, and an empty parameter is none; a write is judged by its
  length, then a parameter, then the type and the suffix (`options.test.ts`, `format.test.ts`).
- **An empty list makes no format**, every violation of the options is reported, and a refusal
  that is no object of functions is a `TypeError` when the format is made (`options.test.ts`).
- **A refusal holds nothing of the input**, and is safe to log: no message, `detail`, field or
  cause holds a character of the text, quoted, escaped or named, nor the media type it spells.
  It states the reason and the index, or the constraint, and a length or a bound; an error has no
  `cause`. A caller that shows the text quotes it with ltr8-unicode-units' `quote`. An option's
  entry, the caller's own argument, is quoted by that quotation in a violation's message
  (`no-input.test.ts`, `refusal-message.test.ts`).
- **Every case of the hub's suite runs and passes, but those of octets that are no UTF-8**, which
  are skipped (`test/hub/http.test.ts`). Every read takes a `string`, so the port declares that it
  lacks the capability `octets`, and no other. The test asserts how many cases run and how many are
  skipped. A failing case is a defect of the library or of the case, and either is an issue at the
  hub: neither the reader nor the case is bent to pass.
