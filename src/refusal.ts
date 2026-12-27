/**
 * A refusal given in a format's options, checked when the format is made: an object whose every
 * method the interface declares is a function, or the library's own where none is given.
 */
export function refusalOption<R extends object>(
  option: string,
  given: unknown,
  methods: readonly string[],
  library: R,
): R {
  if (given === undefined) {
    return library;
  }
  if (typeof given !== 'object' || given === null) {
    throw new TypeError(`${option} must be an object of the methods ${methods.join(', ')}`);
  }
  for (const method of methods) {
    if (typeof (given as Readonly<Record<string, unknown>>)[method] !== 'function') {
      throw new TypeError(`${option}.${method} must be a function`);
    }
  }
  return given as R;
}
