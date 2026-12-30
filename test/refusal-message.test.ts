import { describe, expect, it } from 'vitest';
import {
  MediaTypeConstraintError,
  mediaTypeFormat,
  MediaTypeSyntaxError,
  STANDARD_MEDIA_TYPE_FORMAT,
} from '../src/index.js';
import { REFUSED } from './corpus.js';

/**
 * What a refusal says for a person. The words may change; these pin that each reason has its
 * sentence, that the message is that sentence after a name for the text, with the index, and that
 * it holds nothing of the text, whatever the text.
 */
function refusal(text: string): MediaTypeSyntaxError {
  try {
    STANDARD_MEDIA_TYPE_FORMAT.read(text);
  } catch (e) {
    if (e instanceof MediaTypeSyntaxError) {
      return e;
    }
    throw e;
  }
  throw new Error(`${text} was accepted`);
}

const LETTERS = 'letters, digits and ! # $ & - ^ _ . + (RFC 6838 §4.2)';

describe('the detail of a refusal', () => {
  const details: readonly (readonly [string, string])[] = [
    ['texthtml', "has no '/', and a media type is a type and a subtype"],
    ['text/*', "is a media range, Accept's pattern over media types, with a wildcard at index 5"],
    ['*/html', "is a media range, Accept's pattern over media types, with a wildcard at index 0"],
    ['/html', 'has a type of 0 characters at index 0, and a type is 1 to 127 (RFC 6838 §4.2)'],
    [
      `${'x'.repeat(128)}/html`,
      'has a type of 128 characters at index 0, and a type is 1 to 127 (RFC 6838 §4.2)',
    ],
    // A length is stated in code points: 127 letters and a character of two units are 128.
    [
      `${'x'.repeat(127)}\u{1F600}/html`,
      'has a type of 128 characters at index 0, and a type is 1 to 127 (RFC 6838 §4.2)',
    ],
    [
      `text/${'\u{1F600}'.repeat(130)}`,
      'has a subtype of 130 characters at index 5, and a subtype is 1 to 127 (RFC 6838 §4.2)',
    ],
    [
      '-text/html',
      'has a type beginning at index 0 with a character other than a letter or digit, and a type begins with one (RFC 6838 §4.2)',
    ],
    ['te xt/html', `has a character at index 2 in its type, and a type is ${LETTERS}`],
    [
      'text/',
      'has a subtype of 0 characters at index 5, and a subtype is 1 to 127 (RFC 6838 §4.2)',
    ],
    [
      `text/${'x'.repeat(200)};a=b`,
      'has a subtype of 200 characters at index 5, and a subtype is 1 to 127 (RFC 6838 §4.2)',
    ],
    [
      'text/.html',
      'has a subtype beginning at index 5 with a character other than a letter or digit, and a subtype begins with one (RFC 6838 §4.2)',
    ],
    ['text/hétml', `has a character at index 6 in its subtype, and a subtype is ${LETTERS}`],
    ['text/a/b', `has a character at index 6 in its subtype, and a subtype is ${LETTERS}`],
    ['text/html ', 'ends in whitespace from index 9'],
    ['text/ht ml', "has a character at index 8 where ';' or the end belongs"],
    ['text/html;a="b"\'', "has a character at index 15 where ';' or the end belongs"],
    [
      'text/html;charset',
      "has a parameter that is not a token name, '=', and a value, its name ending at index 17",
    ],
    ['text/html;title="open', 'has a quoted parameter value opened at index 16 and never closed'],
    ['text/html;a="x\\', 'has a backslash at index 14 escaping nothing it may escape'],
    [
      'text/html;a="\u0001"',
      'has a character at index 13 in a quoted parameter value, where it may not stand',
    ],
    ['text/html;charset=', 'has a parameter with no value at index 18'],
    ['text/html;a=1;CharSet=;b', 'has a parameter with no value at index 22'],
    [
      'text/plain;a=1;A=2',
      'has a parameter at index 15 whose name an earlier one has, and parameters are a map',
    ],
    [
      'text/plain;Ab=1;c=2;aB="3"',
      'has a parameter at index 20 whose name an earlier one has, and parameters are a map',
    ],
  ];

  it.each(details)('of %j is %j', (text, detail) => {
    expect(refusal(text).detail).toBe(detail);
  });

  const beyond: readonly (readonly [string, string])[] = [
    // A character outside printable ASCII is neither written, nor escaped, nor named: its index,
    // in UTF-16 units, says where it is.
    [
      'étext/html',
      'has a type beginning at index 0 with a character other than a letter or digit, and a type begins with one (RFC 6838 §4.2)',
    ],
    [
      'text/‮html',
      'has a subtype beginning at index 5 with a character other than a letter or digit, and a subtype begins with one (RFC 6838 §4.2)',
    ],
    ['text/html é', "has a character at index 10 where ';' or the end belongs"],
    ['text/html;a=b\n', "has a character at index 13 where ';' or the end belongs"],
    ['text/html;a=b\u007f', "has a character at index 13 where ';' or the end belongs"],
    ['te😀xt/html', `has a character at index 2 in its type, and a type is ${LETTERS}`],
    [
      'text/html;a="😀"',
      'has a character at index 13 in a quoted parameter value, where it may not stand',
    ],
    ['text/html;a=b 😀', "has a character at index 14 where ';' or the end belongs"],
    [
      '\ud83dtext/html',
      'has a type beginning at index 0 with a character other than a letter or digit, and a type begins with one (RFC 6838 §4.2)',
    ],
    [
      'text/html;a="\ude00"',
      'has a character at index 13 in a quoted parameter value, where it may not stand',
    ],
  ];

  it.each(beyond)('of %j names no character outside printable ASCII: %j', (text, detail) => {
    expect(refusal(text).detail).toBe(detail);
  });

  it('is printable ASCII and a section sign for any text of the table', () => {
    for (const [text] of [...REFUSED, ...beyond]) {
      expect(refusal(text).detail, text).toMatch(/^[\x20-\x7e§]*$/);
    }
  });
});

describe('the message of a refusal', () => {
  it.each(REFUSED)('of %j is a name for the text and then the detail', (text) => {
    const error = refusal(text);
    expect(error.message).toBe(`not a media type: the text ${error.detail}`);
  });

  const messages: readonly (readonly [string, string])[] = [
    ['texthtml', "not a media type: the text has no '/', and a media type is a type and a subtype"],
    ['', "not a media type: the text has no '/', and a media type is a type and a subtype"],
    ['text/html ', 'not a media type: the text ends in whitespace from index 9'],
    // A line break and what follows it are none of the message.
    [
      'text\n[INFO] forged',
      "not a media type: the text has no '/', and a media type is a type and a subtype",
    ],
    [
      'text/html\n[INFO] forged',
      `not a media type: the text has a character at index 9 in its subtype, and a subtype is ${LETTERS}`,
    ],
    [
      'x'.repeat(1024),
      "not a media type: the text has no '/', and a media type is a type and a subtype",
    ],
  ];

  it.each(messages)('of %j is %j', (text, message) => {
    expect(refusal(text).message).toBe(message);
  });

  it('holds no control, format or separator character whatever the text', () => {
    const hostile = [
      '\u0000',
      '\r\n',
      '\u001b[31m',
      ' ',
      ' ',
      '\u0085',
      '﻿',
      '‮',
      '‏',
      '\ud83d',
      '\ude00',
      '😀',
    ];
    for (const c of hostile) {
      for (const text of [
        c,
        `${c}/html`,
        `text/${c}`,
        `text/html${c}`,
        `text/html;${c}=1`,
        `text/html;a=${c}`,
        `text/html;a="${c}"`,
        `text/html;a="\\${c}"`,
        `text/html;a=1 ${c}`,
        `text/html;a${c}=;a${c}=`,
      ]) {
        const error = refusal(text);
        expect(error.message).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u);
        expect(error.detail).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u);
      }
    }
  });

  it('names no parameter of the text', () => {
    const name = 'N'.repeat(400);
    expect(refusal(`text/html;${name}=`).detail).toBe('has a parameter with no value at index 411');
    expect(refusal(`text/html;${name}=1;${name}=2`).detail).toBe(
      'has a parameter at index 413 whose name an earlier one has, and parameters are a map',
    );
  });

  it('carries the reason and the index beside it', () => {
    const error = refusal('text/plain;a=1;A=2');
    expect(error).toBeInstanceOf(SyntaxError);
    expect(error.name).toBe('MediaTypeSyntaxError');
    expect(error.reason).toBe('DUPLICATE_PARAMETER');
    expect(error.index).toBe(15);
    expect(error.message).toBe(
      'not a media type: the text has a parameter at index 15 whose name an earlier one has, and parameters are a map',
    );
  });

  it('is the same for an error a caller makes of a reason, an index and a text', () => {
    const made = new MediaTypeSyntaxError('SEPARATOR', 8, 'text/ht ml');
    const thrown = refusal('text/ht ml');
    expect([made.reason, made.index, made.detail, made.message]).toEqual([
      thrown.reason,
      thrown.index,
      thrown.detail,
      thrown.message,
    ]);
  });

  it('is made with no index for the reason that names none', () => {
    const made = new MediaTypeSyntaxError('NO_SLASH', undefined, 'texthtml');
    const thrown = refusal('texthtml');
    expect('index' in made).toBe(false);
    expect('index' in thrown).toBe(false);
    expect([made.reason, made.detail, made.message]).toEqual([
      thrown.reason,
      thrown.detail,
      thrown.message,
    ]);
  });
});

describe('the message of a refusal by an option', () => {
  const parser = mediaTypeFormat({
    refuseParameters: true,
    types: ['application'],
    suffixes: ['json', 'xml'],
  });

  function message(text: string, options = parser): string {
    try {
      options.read(text);
    } catch (e) {
      if (e instanceof MediaTypeConstraintError || e instanceof MediaTypeSyntaxError) {
        return e.message;
      }
      throw e;
    }
    return 'accepted';
  }

  it('says which option refused the media type, and nothing of it', () => {
    expect(message('Application/LD+YAML')).toBe(
      'media type refused: the media type has a subtype that neither is nor ends with an admitted suffix',
    );
    expect(message('text/plain; A=b')).toBe(
      'media type refused: the media type has a parameter at index 12, and the format refuses parameters',
    );
    expect(message('Text/Plain')).toBe(
      'media type refused: the media type has a type that is not admitted',
    );
  });

  it('is the same whatever the media type', () => {
    const name = 'n'.repeat(127);
    expect(message(`${name}/json`)).toBe(message('text/json'));
    expect(message(`application/${name}`)).toBe(message('application/yaml'));
    expect(message('text/plain;a="b\tc"')).toBe(message('text/plain;a=b'));
    expect(message(`text/plain;a=${'x'.repeat(100)}`)).toBe(message('text/plain;a=b'));
    expect(message('text/plain;"\u00e9')).toBe(message('text/plain;a=b'));
  });
});
