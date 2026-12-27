import type { StyleDescriptor, VariableValue } from "react-native-css/compiler";
import { isDeepEqual } from "react-native-css/utilities";

import { withInitialMediaRem } from "../native/conditions/compare";
import { testMediaQuery } from "../native/conditions/media-query";
import { family, observable, type Observable } from "../native/reactivity";

const rootVariableFamily = () => {
  return family<string, Observable<StyleDescriptor, VariableValue[]>>(
    (name) => {
      const isRootFontSize = name === "__rn-css-rem" || name === "__rn-css-em";
      const obs = observable<StyleDescriptor, VariableValue[]>(
        (read, variableValue) => {
          if (!variableValue) return undefined;

          for (const [value, mediaQuery] of variableValue) {
            if (!mediaQuery) {
              return value;
            }

            const matches = isRootFontSize
              ? withInitialMediaRem(() => testMediaQuery(mediaQuery, read))
              : testMediaQuery(mediaQuery, read);

            if (matches) {
              return value;
            }
          }

          return undefined;
        },
      );

      return obs;
    },
  );
};

// Static, since the compiler records only the @property rules no condition wraps
const registeredInitialValueFamily = () => {
  return family<string, Observable<StyleDescriptor>>(() =>
    observable<StyleDescriptor>(undefined, isDeepEqual),
  );
};

const registeredInheritanceFamily = () => {
  return family<string, Observable<boolean>>(() => observable(true));
};

// Whether a registration's syntax is other than "*"
const registeredTypeFamily = () => {
  return family<string, Observable<boolean>>(() => observable(false));
};

interface RootVariableRegistries {
  root: ReturnType<typeof rootVariableFamily>;
  universal: ReturnType<typeof rootVariableFamily>;
}

declare global {
  var __react_native_css_root_variable_registries:
    | RootVariableRegistries
    | undefined;
  var __react_native_css_registered_initial_values:
    | ReturnType<typeof registeredInitialValueFamily>
    | undefined;
  var __react_native_css_registered_inheritance:
    | ReturnType<typeof registeredInheritanceFamily>
    | undefined;
  var __react_native_css_registered_types:
    | ReturnType<typeof registeredTypeFamily>
    | undefined;
}

// color's initial value, CanvasText, is concrete: Android paints no color from ?attr/textColorPrimary, and iOS resolves a border's, outline's or shadow's PlatformColor against the system appearance (react/react-native#57836)
export const INITIAL_COLOR: VariableValue[] = [
  ["#ffffff", [["=", "prefers-color-scheme", "dark"]]],
  ["#000000"],
];

function seedRootRegistry(root: ReturnType<typeof rootVariableFamily>) {
  root("__rn-css-rem").set([[14]]);
  root("__rn-css-color").set(INITIAL_COLOR);
}

// Seeded with the registries, so a copy that loads after the stylesheet inject keeps the project's rem
function createRootVariableRegistries(): RootVariableRegistries {
  const registries: RootVariableRegistries = {
    root: rootVariableFamily(),
    universal: rootVariableFamily(),
  };

  seedRootRegistry(registries.root);

  return registries;
}

// The exports map gives import and require different builds, and Metro resolves each per requesting module
globalThis.__react_native_css_root_variable_registries ??=
  createRootVariableRegistries();

export const rootVariables =
  globalThis.__react_native_css_root_variable_registries.root;
export const universalVariables =
  globalThis.__react_native_css_root_variable_registries.universal;

globalThis.__react_native_css_registered_initial_values ??=
  registeredInitialValueFamily();
globalThis.__react_native_css_registered_inheritance ??=
  registeredInheritanceFamily();
globalThis.__react_native_css_registered_types ??= registeredTypeFamily();

export const registeredInitialValues =
  globalThis.__react_native_css_registered_initial_values;

export const registeredInheritance =
  globalThis.__react_native_css_registered_inheritance;

export const registeredTypes = globalThis.__react_native_css_registered_types;

// Clearing suffices between tests, where nothing stays mounted to strand
export function resetVariableRegistries() {
  rootVariables.clear();
  universalVariables.clear();
  registeredInitialValues.clear();
  registeredInheritance.clear();
  registeredTypes.clear();

  seedRootRegistry(rootVariables);
}
