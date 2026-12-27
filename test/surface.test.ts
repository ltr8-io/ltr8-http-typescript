import { describe, expect, it } from 'vitest';
import * as library from '../src/index.js';

/**
 * What the library publishes, exactly: a name that is not listed here is no promise to a caller.
 */
describe('the surface of the library', () => {
  it('is the names listed here and no other', () => {
    expect(Object.keys(library).sort()).toEqual(
      [
        // The value.
        'isMediaTypeName',
        'mediaTypeParameter',
        'mediaTypesEqual',
        'mediaTypeSuffix',
        'mediaTypeText',
        // Reading and writing.
        'MEDIA_TYPE_READ_REFUSAL',
        'MEDIA_TYPE_WRITE_REFUSAL',
        'STANDARD_MEDIA_TYPE_FORMAT',
        'mediaTypeFormat',
        'mediaTypeOptionViolations',
        // A refusal.
        'MediaTypeConstraintError',
        'MediaTypeSyntaxError',
        'isMediaTypeParserError',
      ].sort(),
    );
  });
});
