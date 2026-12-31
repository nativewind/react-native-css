import { Appearance, Dimensions } from "react-native";

import { inspect } from "node:util";

import { compile, type CompilerOptions } from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native";
import { resetVariableRegistries } from "react-native-css/native-internal";

import { pressGuesses } from "../native/react/useNativeCss";
import { colorScheme, dimensions } from "../native/reactivity";

declare global {
  /* eslint-disable @typescript-eslint/no-namespace */
  namespace jest {
    interface Matchers<R> {
      toHaveAnimatedStyle(style?: unknown): R;
    }
  }
}

export const testID = "react-native-css";

beforeEach(() => {
  StyleCollection.styles.clear();
  StyleCollection.pressableContainers.clear();
  pressGuesses.clear();
  resetVariableRegistries();
  dimensions.set(Dimensions.get("window"));
  Appearance.setColorScheme(
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- react-native 0.81's default types have no "unspecified"
    "unspecified" as Parameters<typeof Appearance.setColorScheme>[0],
  );
  colorScheme.set(null);
});

const debugDefault = Boolean(
  process.env.REACT_NATIVE_CSS_TEST_DEBUG &&
    typeof process.env.NODE_OPTIONS === "string" &&
    process.env.NODE_OPTIONS.includes("--inspect"),
);

export function registerCSS(
  css: string,
  options: CompilerOptions & { debug?: boolean | "verbose" | undefined } = {},
) {
  const { debug = debugDefault } = options;
  const compiled = compileWithAutoDebug(css, options);

  if (debug) {
    console.log(
      `Compiled:\n---\n${inspect(
        {
          stylesheet: compiled.stylesheet(),
          warnings: compiled.warnings(),
        },
        { depth: null, colors: true, compact: false },
      )}`,
    );
  }

  StyleCollection.inject(compiled.stylesheet());

  return compiled;
}

export function compileWithAutoDebug(
  css: string,
  {
    debug = debugDefault,
    ...options
  }: CompilerOptions & { debug?: boolean | "verbose" | undefined } = {},
) {
  const logger =
    options.logger ??
    (debug
      ? (text: string) => {
          // Just log the rules
          if (text.startsWith("[") && debug === "verbose") {
            console.log(`Rules:\n---\n${text}`);
          }
        }
      : undefined);

  return compile(css, { ...options, logger });
}
