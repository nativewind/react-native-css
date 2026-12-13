/**
 * Compile-time assertions that every function both planes export takes the same arguments.
 * TypeScript resolves the root entry to the web plane, so its signatures are the ones every
 * consumer type-checks a native call against.
 */
type NativeApi = typeof import("react-native-css/native");
type WebApi = typeof import("react-native-css/web");

type Equal<X, Y> = [X] extends [Y] ? ([Y] extends [X] ? true : false) : false;
type Expect<T extends true> = T;
type IsAny<T> = 0 extends 1 & T ? true : false;

type SharedExport = Extract<keyof WebApi, keyof NativeApi>;

type SharedFunction = {
  [Name in SharedExport]: WebApi[Name] extends (...parameters: never) => unknown
    ? NativeApi[Name] extends (...parameters: never) => unknown
      ? Name
      : never
    : never;
}[SharedExport];

type DivergentParameters = {
  [Name in SharedFunction as Equal<
    Parameters<WebApi[Name]>,
    Parameters<NativeApi[Name]>
  > extends true
    ? never
    : Name]: [
    web: Parameters<WebApi[Name]>,
    native: Parameters<NativeApi[Name]>,
  ];
};

export type Parity = [
  Expect<Equal<[SharedFunction] extends [never] ? false : true, true>>,
  Expect<Equal<keyof DivergentParameters, never>>,
  // The variable hooks return any on both planes, as in v4: the value is used
  // directly as a style prop, and through the root entry a caller reads it
  // with web's return type. Equal can't tell any from unknown, so test for any
  Expect<IsAny<ReturnType<WebApi["useNativeVariable"]>>>,
  Expect<IsAny<ReturnType<WebApi["useUnstableNativeVariable"]>>>,
  Expect<IsAny<ReturnType<NativeApi["useNativeVariable"]>>>,
  Expect<IsAny<ReturnType<NativeApi["useUnstableNativeVariable"]>>>,
];
