export const KEEPS_PROVIDER = Symbol.for("react-native-css.keepsProvider");

/**
 * Marks a component's mapping so that, on native, it always renders the variable provider. Adding one later remounts what's
 * inside, which loses a list's rows and scroll position, or an input's focus and text.
 */
export function keepProvider<T extends object>(mapping: T): T {
  return Object.assign(mapping, { [KEEPS_PROVIDER]: true });
}
