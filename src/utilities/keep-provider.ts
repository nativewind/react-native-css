export const KEEPS_PROVIDER = Symbol.for("react-native-css.keepsProvider");

/**
 * Marks a component's mapping so that, on native, it always renders the variable provider: adding one later remounts the
 * children, which loses a list's rows and scroll position.
 */
export function keepProvider<T extends object>(mapping: T): T {
  return Object.assign(mapping, { [KEEPS_PROVIDER]: true });
}
