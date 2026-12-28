#!/usr/bin/env bash
# Packs the library, installs the archive into a throwaway project, and loads it as an ES module
# and as CommonJS. The tests run against src/, so nothing else finds an exports map wired wrong or
# a file the archive leaves out.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cd "$ROOT"
# Packing builds first, and what the build prints shares stdout with the name npm prints, so the
# archive is found in the directory and not read from the output.
npm pack --silent --pack-destination "$WORK" >/dev/null

cd "$WORK"
npm init --yes >/dev/null
npm install --silent --no-audit --no-fund ./*.tgz

echo "==> the family alone"
# The archive installs itself and @ltr8/unicode-units, its one dependency, and nothing else.
test "$(ls node_modules | grep -v '^\.' | tr '\n' ' ')" = "@ltr8 " &&
  test "$(ls node_modules/@ltr8 | tr '\n' ' ')" = "http unicode-units " || {
  echo "smoke: the archive installed more than itself and @ltr8/unicode-units" >&2
  ls -R node_modules | head -20 >&2
  exit 1
}

cat > check.mjs <<'EOF'
import * as esm from '@ltr8/http';
import { createRequire } from 'node:module';

// The surface is what test/surface.test.ts lists, in both forms of the package.
const expected = [
  'ACCEPT_READ_REFUSAL',
  'ACCEPT_WRITE_REFUSAL',
  'AcceptConstraintError',
  'AcceptSyntaxError',
  'FieldSyntaxError',
  'MEDIA_TYPE_READ_REFUSAL',
  'MEDIA_TYPE_WRITE_REFUSAL',
  'MediaTypeConstraintError',
  'MediaTypeSyntaxError',
  'STANDARD_ACCEPT_FORMAT',
  'STANDARD_MEDIA_TYPE_FORMAT',
  'acceptFormat',
  'acceptText',
  'acceptWeight',
  'acceptsEqual',
  'isAcceptParserError',
  'isFieldName',
  'isFieldValue',
  'isMediaTypeName',
  'isMediaTypeParserError',
  'isOwsChar',
  'isQuotedString',
  'isTchar',
  'isToken',
  'listElementEnd',
  'listElementStart',
  'mediaRangeMatches',
  'mediaRangeText',
  'mediaRangesEqual',
  'mediaTypeFormat',
  'mediaTypeOptionViolations',
  'mediaTypeParameter',
  'mediaTypeSuffix',
  'mediaTypeText',
  'mediaTypesEqual',
  'owsEnd',
  'owsStart',
  'parseFieldValue',
  'parseQuotedString',
  'tokenEnd',
  'tokenOrQuotedString',
  'tokenStart',
  'tryParseFieldValue',
  'tryParseQuotedString',
]
  .sort()
  .join();
if (Object.keys(esm).sort().join() !== expected) {
  throw new Error(`ESM: exports ${Object.keys(esm).join()}`);
}

const cjs = createRequire(import.meta.url)('@ltr8/http');
if (Object.keys(cjs).sort().join() !== expected) {
  throw new Error(`CommonJS: exports ${Object.keys(cjs).join()}`);
}
// A value one build reads, the other writes: the check is of the value, not of who made it.
const read = esm.STANDARD_MEDIA_TYPE_FORMAT.read('Text/HTML; Charset=UTF-8');
if (cjs.STANDARD_MEDIA_TYPE_FORMAT.write(read) !== 'text/html;charset=utf-8') {
  throw new Error('CommonJS: the write of an ES module read');
}
const field = cjs.STANDARD_ACCEPT_FORMAT.read('a/b;q=0.50, */*');
if (esm.STANDARD_ACCEPT_FORMAT.write(field) !== 'a/b;q=0.5, */*') {
  throw new Error('ES module: the write of a CommonJS read');
}
EOF
echo "==> loads as an ES module and as CommonJS"
node check.mjs

echo "==> carries its licence and notice"
test -f node_modules/@ltr8/http/LICENSE
test -f node_modules/@ltr8/http/NOTICE

echo "smoke: OK"
