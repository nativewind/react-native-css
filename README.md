# react-native-css

A CSS polyfill for React Native

The goal of this library is to provide the most complete CSS support for React Native, within the limitations of Yoga and the core React Native package. This includes multiple advanced CSS features like media queries, container queries, CSS variables, and more.

## Installation

1. Create a CSS file in your project, e.g. `styles.css`.
2. Import the CSS file in your App entry point, or root layout component:
3. Setup the bundler using one of the methods below.

### Metro based projects

> [!TIP]
> Most React Native projects use Metro as the bundler.

You will need to add `withReactNativeCSS` to your Metro configuration.

#### Expo Projects

```ts
import { getDefaultConfig } from "expo/metro-config";
import { withReactNativeCSS } from "react-native-css/metro";

const defaultConfig = getDefaultConfig(__dirname);

export default withReactNativeCSS(defaultConfig);

// OR with the globalClassNamePolyfill enabled
export default withReactNativeCSS(defaultConfig, {
  globalClassNamePolyfill: true,
});
```

#### Non-Expo Projects

`react-native-css` relies on the bundler to process CSS files. Currently only Expo provides a CSS asset pipeline. Since the Expo SDK is modular, you can add this functionality by just using the `@expo/metro-config` package.

Follow the Expo instructions, but replace the `expo` package with `@expo/metro-config`.

```diff
- import { getDefaultConfig } from "expo/metro-config";
+ import { getDefaultConfig } from "@expo/metro-config";
```

### Vite based projects

Add the `reactNativeCSS` plugin to your Vite configuration:

```ts
import { defineConfig } from "vite";
import { reactNativeCSS } from "react-native-css/vite";

export default defineConfig({
  plugins: [reactNativeCSS()],
});
```

For Storybook's `react-native-web-vite` framework, add it in `viteFinal`:

```ts
import { mergeConfig } from "vite";
import { reactNativeCSS } from "react-native-css/vite";

const config = {
  framework: "@storybook/react-native-web-vite",
  viteFinal: (config) =>
    mergeConfig(config, { plugins: [reactNativeCSS()] }),
};

export default config;
```

Vite does not process CSS through the Metro transformer, so import your
Tailwind entry stylesheet directly (for example in `.storybook/preview.ts`)
and let Vite's PostCSS pipeline handle it.

The plugin only swaps the components, so `react-native` still has to resolve to `react-native-web` (Storybook's framework and `vite-plugin-rnw` do this; a plain Vite app needs `resolve.alias`).

Import Tailwind's utilities outside a cascade layer. React Native Web's own styles are unlayered, so they override anything in `@layer utilities`, and `@import "tailwindcss"` leaves only properties React Native Web doesn't reset (such as width and height):

```css
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/preflight.css" layer(base);
@import "tailwindcss/utilities.css";
```

### Other bundlers

`react-native-css` supports Metro and Vite, and we welcome community contributions to support other bundlers like Webpack or Turbopack.

More documentation coming soon.

## Usage

You can use the library by importing the React Native components directly from `react-native-css/components`:

```ts
import { View } from 'react-native-css/components';

import "./styles.css";

export default function App() {
  return (
    <View className="container">
      <View className="box" />
    </View>
  );
}
```

### With `globalClassNamePolyfill`

Enabling the `globalClassNamePolyfill` allows you to use the classNames prop on any React Native component, similar to how you would use it in a web application.

```ts
import { View } from 'react-native';

import "./styles.css";

export default function App() {
  return (
    <View className="container">
      <View className="box" />
    </View>
  );
}
```

To enable the `globalClassNamePolyfill`, you need to enable it in your Metro configuration:

```ts
import { withReactNativeCSS } from "react-native-css/metro";

module.exports = withReactNativeCSS(
  {
    // Your existing Metro configuration
  },
  {
    globalClassNamePolyfill: true,
  },
);
```

### Via `styled`

You can also use the `styled` function to get styled components.

```ts
import { View } from 'react-native';
import { styled } from 'react-native-css';

import "./styles.css";

const MyView = styled(View)

export default function App() {
  return (
    <MyView className="container">
      <MyView className="box" />
    </MyView>
  );
}
```

### Via hooks

You can also use the `useCssElement` hook.

```ts
import { View } from 'react-native';
import { useCssElement } from 'react-native-css';

export default function App() {
  const Container = useCssElement(View, {
    className: "container",
  });

  const Box = useCssElement(View, {
    className: "box",
  });

  return (
    <Container>
      <Box />
    </Container>
  );
}
```

> [!IMPORTANT]
> The hook returns a React Element, not a style object.

#### `useNativeCssStyle`

If you just require the style object, you can use the `useNativeCssStyle` hook

```ts
import { View as RNView } from 'react-native';
import { useNativeCssStyle } from 'react-native-css';

import "./styles.css";

export default function App() {
  return (
    <View style={useNativeCssStyle("container")}>
      <Text style={useNativeCssStyle("my-text")}>
        Hello, world!
      </Text>
    </View>
  )
}
```

> [!IMPORTANT]
> This hook may will only work on native platforms. It will return an empty object on web.
> This hook may not support all features of the library.
> This hooks does not support container queries or inheritance for children elements.

#### `useNativeVariable`

If you just require a CSS variable value, you can use the `useNativeVariable` hook:

```ts
import { useNativeVariable } from 'react-native-css';

export default function App() {
  const myColor = useNativeVariable("--my-color");

  return (
    <View style={{ backgroundColor: myColor }}>
      <Text style={{ color: myColor }}>
        Hello, world!
      </Text>
    </View>
  )
}
```

> [!IMPORTANT]
> This hook may will only work on native platforms. It will return `undefined` on web.
> This hook may not support all features of the library.

## CSS variables

It is preferable that all CSS variables are set via CSS. If you need values to change dynamically, we recommend using a class to change the values.

```css
.theme-red {
  --brand-color: red;
}

.theme-blue {
  --brand-color: blue;
}
```

As a last resort, you can use `VariableContextProvider` to dynamically set CSS variables in JavaScript

```ts
import { VariableContextProvider } from 'react-native-css';

export default function App() {
  return (
    <VariableContextProvider value={{ "--my-color": "red" }}>
      <Text className="my-color-text">
        Hello, world!
      </Text>
    </VariableContextProvider>
  )
}
```

A custom property holds a token stream on web and a structured value on native, so this API accepts the values both platforms honour: a string, a number, or an array of those (the `CustomPropertyValue` type).

An array is a comma-separated CSS list — a `font-family` stack, a `transition-property` list. A value whose parts are separated by spaces, such as a `box-shadow`, is a single string. `undefined` leaves the property unset, so an ancestor's value inherits. Anything beyond that needs a helper CSS class.

> [!IMPORTANT]
> By using `VariableContextProvider` you may need to disable the `inlineVariable` optimization

## Compiler warnings

Not every CSS declaration has a React Native equivalent. When the compiler cannot translate one it drops that declaration, and Metro prints a summary for the stylesheet it came from:

```
react-native-css: src/global.css - 3 declarations dropped, no React Native equivalent
  properties: columns, float
  values: z-index: auto
```

The block also counts the syntax warnings lightningcss gives for CSS it cannot parse, such as an unknown at-rule, and lists their messages under `syntax:`. Those are fixed in the stylesheet itself.

A block is printed the first time a file is compiled, and after that only when the file's set of warnings changes — an incremental rebuild that changes nothing about them stays quiet. Warnings are advisory and never fail a build.

Use the `warnings` option to change how much is printed:

```tsx
export default withReactNativeCSS(defaultConfig, {
  warnings: "verbose", // "summary" (the default) | "verbose" | "none"
});
```

`summary` lists the first ten entries of each channel, `verbose` lists every entry, and `none` prints nothing. A web bundle never runs the compiler, so this only affects native builds.

## Pseudo-elements

React Native has no pseudo-elements. It has two props that stand in for one declaration each, and `::selection` / `::placeholder` compile to those props:

| CSS                                | React Native prop      | On a        |
| ---------------------------------- | ---------------------- | ----------- |
| `::selection { background-color }` | `selectionColor`       | `TextInput` |
| `::placeholder { color }`          | `placeholderTextColor` | `TextInput` |

`::selection { background-color }`, not `::selection { color }`. In CSS `color` inside `::selection` is the colour of the selected text and `background-color` is the band painted behind it; React Native's `selectionColor` is that band.

Every other declaration inside a pseudo-element is dropped:

```css
.input::selection {
  background-color: red; /* → selectionColor */
  color: white; /* dropped */
  width: 10px; /* dropped */
}
```

The compiler records each drop, but nothing in the Metro pipeline reads that record — an `expo start` build prints nothing, and the only thing you observe is that the declaration has no effect on native. Two places do read it: `compile()`, and a jest test through `registerCSS(css, { debug: true })`.

```js
compile(css).warnings();
// { values: { "::selection": ["color", "width"] } }
```

They are dropped rather than applied because a pseudo-element's declarations belong to the pseudo-element. Applying them to the host would paint the element itself — a `::selection { color }` would set the element's text colour, and through `currentColor` its whole subtree.

A custom property is dropped the same way, and for the same reason: it would land on the host as a variable and every descendant would read it.

```css
.input::selection {
  --brand: blue; /* dropped, reported as "--brand" */
}
```

With `inlineVariables` left on, a custom property declared once is substituted into its uses and its declaration removed before the pseudo-element is scoped at all — nothing reaches the pseudo-element, so nothing is dropped and nothing is reported. `inlineVariables: false`, the setting the `VariableContext` section above asks for, keeps every declaration, and that is where this drop costs the most.

> [!IMPORTANT]
> This is native only. On web the CSS file is served to the browser unchanged, so `::selection` and `::placeholder` behave exactly as CSS specifies and no declaration is dropped. A rule that is meaningful on both platforms should say so in `background-color` for `::selection` and `color` for `::placeholder`; anything else styles the browser and nothing else.

With Tailwind, the native prop comes from `selection:bg-*`. `selection:text-*` is `color` and is dropped on native, though it still works in a browser.

## Optimizations

CSS is a dynamic styling language that use highly optimized engines that are not available in React Native. Instead, we optimize the styles to improve performance

These optimizations are only applied in native environments and are enabled by default.

### Inline REM units

All `rem` units are converted to `dp` units at build time. On native, the default dp is 14. You can change the default `rem` by passing a `inlineRem` option to the `withReactNativeCSS` function.

```tsx
export default withReactNativeCSS(defaultConfig, {
  inlineRem: 16, // change to 16dp,
});
```

### Inline CSS Custom Properties (variables)

Custom properties (sometimes referred to as CSS variables or cascading variables) are a way to store values that can be reused throughout a CSS document. They are defined using a property name that starts with `--`, and their values can be accessed using the `var()` function.

To improve performance, Custom properties that are only set **once** in the CSS file are inlined at build time.

For example

```css
:root {
  --my-var: red;
  --var-with-two-possible-values: blue;
}

.my-class {
  --var-with-two-possible-values: green;
  color: var(--my-var);
  background-color: var(--var-with-two-possible-values);
}
```

Is converted to:

```css
:root {
  --var-with-two-possible-values: blue;
}

.my-class {
  color: red; /* This was inlined and the variable was removed */

  /* These are preserved as there are multiple possible values */
  --var-with-two-possible-values: green;
  background-color: var(--var-with-two-possible-values);
}
```

Using `VariableContext` with `inlineVariables` may have unexpected results, as rules may have been rewritten not to use a variable. You can disable this behavior by setting `inlineVariables: false`

```tsx
export default withReactNativeCSS(defaultConfig, {
  inlineVariables: false,
});
```

### Registered Custom Properties (`@property`)

A custom property registered with `inherits: false` is inlined only when its single declaration is on a universal selector (`*`) outside a media or container query. A custom property whose value refers to one registered with `inherits: false` is never inlined.

An `@property` rule inside `@media` is ignored on native, even when the media query matches.

## Contributing

See the [contributing guide](CONTRIBUTING.md) to learn how to contribute to the repository and the development workflow.

To quickly get started with the project, you can run:

```sh
yarn init -2     # We require Yarn 4
yarn clean       # Install dependencies, rebuild the project and example app
yarn example ios # Or yarn example android
```

Once the example app is built, you can use

```sh
yarn example start       # Start Expo CLI
yarn example start:build # Rebuild the project and start Expo CLI
yarn example start:debug # Rebuild the project and start Expo CLI with debug logging
```

> [!TIP]
> `start:build` and `start:debug` will clear the cache before starting the Expo CLI. If you are experiencing issue with `yarn example start` not reflecting your changes, try running `yarn example start:build` or `yarn example start:debug`.

## License

MIT

See the [license](LICENSE) file for more details.

---

Made with [create-react-native-library](https://github.com/callstack/react-native-builder-bob)
