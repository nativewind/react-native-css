import { type Context } from "react";

import type {
  Animation,
  ReactNativeCssStyleSheet,
  StyleRuleSet,
} from "react-native-css/compiler";
import { isDeepEqual } from "react-native-css/utilities";

import { DEFAULT_CONTAINER_NAME } from "../native/conditions/container-query";
import {
  batch,
  family,
  observable,
  type Observable,
  type VariableContextValue,
} from "../native/reactivity";
import {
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
  styles: ReturnType<typeof family<string, Observable<StyleRuleSet>>>;
  keyframes: ReturnType<typeof family<string, Observable<Animation[1]>>>;
  inject: (options: ReactNativeCssStyleSheet) => void;
  /** Incremented whenever any stylesheet class entry is updated or cleared */
  version: number;
  /** Incremented whenever StyleCollection.styles.clear() or delete() removes entries */
  clearVersion: number;
}

declare global {
  var __react_native_css_style_collection: StyleCollectionType | undefined;
  var __react_native_css_variable_context:
    | Context<VariableContextValue>
    | undefined;
}

function createStyleCollection(): StyleCollectionType {
  const styles = family<string, Observable<StyleRuleSet>>(() => {
    const obs = observable<StyleRuleSet>([], isDeepEqual);
    const baseSet = obs.set;
    obs.set = (arg) => {
      collection.version++;
      baseSet(arg);
    };
    return obs;
  });

  const baseDelete = styles.delete.bind(styles);
  styles.delete = (key) => {
    const removed = baseDelete(key);
    if (removed) {
      collection.version++;
      collection.clearVersion++;
    }
    return removed;
  };

  const baseDeleteIf = styles.deleteIf.bind(styles);
  styles.deleteIf = (key, value) => {
    const removed = baseDeleteIf(key, value);
    if (removed) {
      collection.version++;
      collection.clearVersion++;
    }
    return removed;
  };

  const baseClear = styles.clear.bind(styles);
  styles.clear = () => {
    collection.version++;
    collection.clearVersion++;
    baseClear();
  };

  const collection: StyleCollectionType = {
    styles,
    keyframes: family<string, Observable<Animation[1]>>(() => {
      return observable([], isDeepEqual);
    }),
    version: 0,
    clearVersion: 0,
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
              h: 1,
            },
          },
        ]);

        if (options.s) {
          for (const style of options.s) {
            StyleCollection.styles(style[0]).set(style[1]);
          }
        }

        if (options.k) {
          for (const keyframes of options.k) {
            StyleCollection.keyframes(keyframes[0]).set(keyframes[1]);
          }
        }

        if (options.vr) {
          for (const entry of options.vr) {
            rootVariables(entry[0]).set(entry[1]);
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
