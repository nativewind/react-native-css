import { I18nManager, PixelRatio, Platform } from "react-native";

import type { MediaCondition } from "react-native-css/compiler";

import { colorScheme, reducedMotion, vh, vw, type Getter } from "../reactivity";
import {
  compareMediaFeature,
  evaluateCondition,
  testAspectRatio,
  testMediaFeatureInterval,
  type FeatureReader,
  type MeasuredFeatureValue,
  type MediaComparison,
  type MediaFeatureName,
  type MediaInterval,
} from "./compare";
import { matches } from "./kleene";

export function testMediaQuery(
  mediaQueries: MediaCondition[],
  get: Getter,
): boolean {
  for (const query of mediaQueries) {
    if (!matches(evaluateCondition(query, MEDIA_FEATURES, get))) {
      return false;
    }
  }
  return true;
}

function testComparison(
  mediaQuery: MediaComparison | MediaInterval,
  get: Getter,
): boolean | undefined {
  if (mediaQuery[1] === "aspect-ratio") {
    return testAspectRatio(mediaQuery, get(vw), get(vh), get);
  }

  // The runtime measures the window and not the screen
  if (mediaQuery[1] === "device-aspect-ratio") {
    return undefined;
  }

  if (mediaQuery[0] === "[]") {
    return testMediaFeatureInterval(
      mediaQuery,
      getMediaFeatureValue(mediaQuery[1], get),
      get,
    );
  }

  // Read by index, since Babel compiles a destructured tuple to a helper call that costs more than the comparison
  const operator = mediaQuery[0];
  const name = mediaQuery[1];
  const value = mediaQuery[2];

  switch (name) {
    // dir and platform are this library's conditions rather than media features, so neither has a boolean context
    case "dir":
      return compareMediaFeature(
        operator,
        I18nManager.isRTL ? "rtl" : "ltr",
        value,
        get,
      );
    case "platform":
    case "display-mode":
      return (
        value === "native" ||
        compareMediaFeature(operator, Platform.OS, value, get)
      );
    // Kept from main: every hover comparison holds, so Tailwind's hover: applies wherever a hover arrives, as in Nativewind v4; what hover should answer is undecided
    case "hover":
      return true;
    default:
      return compareMediaFeature(
        operator,
        getMediaFeatureValue(name, get),
        value,
        get,
      );
  }
}

function getMediaFeatureValue(
  name: MediaFeatureName,
  get: Getter,
): MeasuredFeatureValue {
  switch (name) {
    case "pointer":
    case "any-pointer":
      return PRIMARY_POINTER[primaryInput()];
    case "display-mode":
      return Platform.OS;
    case "prefers-color-scheme":
      return get(colorScheme) ?? undefined;
    case "prefers-reduced-motion":
      return get(reducedMotion);
    case "scripting":
      return "enabled";
    case "width":
      return get(vw);
    case "height":
      return get(vh);
    case "aspect-ratio":
      return get(vw) / get(vh);
    case "resolution":
      return PixelRatio.get();
    case "orientation":
      return get(vh) < get(vw) ? "landscape" : "portrait";
    // Windows' high contrast mode forces colors, which react-native-windows reports through its own AppTheme rather than React Native's APIs; no other platform has a forced colors mode (MQ5 §12.4)
    case "forced-colors":
      return Platform.OS === "windows" ? undefined : "none";
    default:
      return undefined;
  }
}

const MEDIA_FEATURES: FeatureReader<Getter> = {
  read: getMediaFeatureValue,
  compare: testComparison,
};

type PrimaryInput = "touchscreen" | "mouse" | "remote";

// A TV's remote moves focus rather than a pointer, and Mac Catalyst runs an iOS app under a mouse
function primaryInput(): PrimaryInput {
  if (Platform.isTV) {
    return "remote";
  }

  if (Platform.OS === "ios") {
    return Platform.isMacCatalyst === true ? "mouse" : "touchscreen";
  }

  return Platform.OS === "android" ? "touchscreen" : "mouse";
}

// MQ5 §7.1 answers for the primary input, as Safari and Chrome do on a phone or tablet; React Native reports no other input device, so any-pointer answers for the primary input too
const PRIMARY_POINTER = {
  touchscreen: "coarse",
  mouse: "fine",
  remote: "none",
} as const satisfies Readonly<Record<PrimaryInput, string>>;
