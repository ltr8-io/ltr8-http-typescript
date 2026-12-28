/**
 * A refusal given in a format's options, settled when the format is made: the library's own where
 * none is given or where the library's own is given by name, so that a format made with it is the
 * format made with none, else a frozen record of the caller's methods. A copy of the library's
 * own, as by a spread, is a caller's. Each method is read once from the
 * caller's object, checked to be a function, and called by `Reflect.apply` with the caller's object
 * as `this`, so that a getter of a method, or a method changed after the format is made, changes
 * nothing the format does. Only `undefined` is a refusal left out: `null` is a `TypeError`.
 */
export function refusalOption<R extends object>(
  option: string,
  given: unknown,
  methods: readonly string[],
  library: R,
): R {
  if (given === undefined || given === library) {
    return library;
  }
  if (typeof given !== 'object' || given === null) {
    throw new TypeError(`${option} must be an object of the methods ${methods.join(', ')}`);
  }
  const record: Record<string, (...args: readonly unknown[]) => unknown> = {};
  for (const method of methods) {
    const fn: unknown = Reflect.get(given, method);
    if (typeof fn !== 'function') {
      throw new TypeError(`${option}.${method} must be a function`);
    }
    record[method] = (...args: readonly unknown[]): unknown =>
      Reflect.apply(fn as (...args: readonly unknown[]) => unknown, given, args);
  }
  return Object.freeze(record) as R;
}
