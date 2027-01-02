import { type Context } from "react";
import { Platform } from "react-native";

import type {
  Animation,
  MediaCondition,
  ReactNativeCssStyleSheet,
  StyleRuleSet,
} from "react-native-css/compiler";
import { isDeepEqual } from "react-native-css/utilities";

import { DEFAULT_CONTAINER_NAME } from "../native/conditions/container-query";
import {
  batch,
  createStaticObservable,
  family,
  type Observable,
  type VariableContextValue,
} from "../native/reactivity";
import {
  INITIAL_COLOR,
  registeredInheritance,
  registeredInitialValues,
  rootVariables,
  universalVariables,
} from "./root";

export {
  registeredInheritance,
  registeredInitialValues,
  rootVariables,
  universalVariables,
};

interface StyleCollectionType {
  /** Set by stylesheets built with `globalClassNamePolyfill`, where React Native's own components render ours */
  classNamePolyfill?: boolean | undefined;
  styles: ReturnType<typeof family<string, Observable<StyleRuleSet>>>;
  keyframes: ReturnType<typeof family<string, Observable<Animation[1]>>>;
  inject: (options: ReactNativeCssStyleSheet) => void;
  /** Incremented whenever any stylesheet class entry is updated or cleared */
  version: number;
  /** Whether some rule asks a container of this name for a state a View doesn't report by itself. Observable, as CSS can load after it mounts */
  pressableContainers: ReturnType<typeof family<string, Observable<boolean>>>;
}

declare global {
  var __react_native_css_style_collection: StyleCollectionType | undefined;
  var __react_native_css_variable_context:
    | Context<VariableContextValue>
    | undefined;
}

/** Whether a condition is `@media ios` or such, for a platform other than this one, and so never matches */
function isForAnotherPlatform([operator, name, value]: MediaCondition) {
  return (
    operator === "=" &&
    name === "platform" &&
    value !== "native" &&
    value !== Platform.OS
  );
}

function createStyleCollection(): StyleCollectionType {
  const bumpVersion = () => {
    collection.version++;
  };

  const styles = family<string, Observable<StyleRuleSet>>(() => {
    return createStaticObservable<StyleRuleSet>([], isDeepEqual, bumpVersion);
  });

  const baseDelete = styles.delete.bind(styles);
  styles.delete = (key) => {
    const removed = baseDelete(key);
    if (removed) {
      collection.version++;
    }
    return removed;
  };

  const baseDeleteIf = styles.deleteIf.bind(styles);
  styles.deleteIf = (key, value) => {
    const removed = baseDeleteIf(key, value);
    if (removed) {
      collection.version++;
    }
    return removed;
  };

  const baseClear = styles.clear.bind(styles);
  styles.clear = () => {
    collection.version++;
    baseClear();
  };

  const collection: StyleCollectionType = {
    styles,
    keyframes: family<string, Observable<Animation[1]>>(() => {
      return createStaticObservable<Animation[1]>([], isDeepEqual);
    }),
    version: 0,
    pressableContainers: family<string, Observable<boolean>>(() => {
      return createStaticObservable<boolean>(false);
    }),
    inject: function (options: ReactNativeCssStyleSheet) {
      batch(() => {
        StyleCollection.styles("will-change-variable").set([
          {
            s: [0],
            v: [],
          },
        ]);

        StyleCollection.styles("will-change-container").set([
          {
            s: [0],
            c: [DEFAULT_CONTAINER_NAME],
          },
        ]);

        StyleCollection.styles("will-change-animation").set([
          {
            s: [0],
            a: true,
          },
        ]);

        StyleCollection.styles("will-change-pressable").set([
          {
            s: [0],
            p: {
              a: 1,
            },
          },
        ]);

        if (options.s) {
          // Only a Pressable takes focus on a TV or a desktop, and only on a desktop does it report hover
          const isDesktop = Platform.OS !== "ios" && Platform.OS !== "android";
          const takesFocus = isDesktop || Platform.isTV;

          for (const style of options.s) {
            StyleCollection.styles(style[0]).set(style[1]);

            for (const rule of style[1]) {
              if (!rule.cq || rule.m?.some(isForAnotherPlatform)) continue;
              for (const { n, p } of rule.cq) {
                if (p?.a || (isDesktop && p?.h) || (takesFocus && p?.f)) {
                  StyleCollection.pressableContainers(
                    n ?? DEFAULT_CONTAINER_NAME,
                  ).set(true);
                }
              }
            }
          }
        }

        if (options.k) {
          for (const keyframes of options.k) {
            StyleCollection.keyframes(keyframes[0]).set(keyframes[1]);
          }
        }

        if (options.vr) {
          for (const [name, values] of options.vr) {
            rootVariables(name).set(
              // A :root color can be set only under a media query, and the initial color applies when that doesn't match
              name === "__rn-css-color"
                ? [...values, ...INITIAL_COLOR]
                : values,
            );
          }
        }

        if (options.vu) {
          for (const entry of options.vu) {
            universalVariables(entry[0]).set(entry[1]);
          }
        }

        // Added by name like vr and vu, since Metro injects each CSS file apart and a registration holds across them
        for (const [name, inherits, initialValue] of options.vp ?? []) {
          registeredInheritance(name).set(inherits);
          registeredInitialValues(name).set(initialValue);
        }
      });
    },
  };

  return collection;
}

globalThis.__react_native_css_style_collection ??= createStyleCollection();

export const StyleCollection = globalThis.__react_native_css_style_collection;
