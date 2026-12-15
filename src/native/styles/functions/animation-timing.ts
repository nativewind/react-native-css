import { commaListItems } from "react-native-css/utilities";

import type { StyleFunctionResolver } from "../resolve";
import {
  createCubicBezierEasing,
  createStepsEasing,
} from "./_animation-timing";

export const cubicBezier: StyleFunctionResolver = (resolveValue, value) => {
  const args = commaListItems(resolveValue(value[2]));

  if (!Array.isArray(args) || args.length !== 4) {
    return;
  }

  return createCubicBezierEasing(args[0], args[1], args[2], args[3]);
};

export const steps: StyleFunctionResolver = (resolveValue, value) => {
  const raw = commaListItems(resolveValue(value[2]));
  const args = Array.isArray(raw) ? raw : raw !== undefined ? [raw] : undefined;

  if (!args || args.length === 0 || args.length > 2) {
    return;
  }

  return createStepsEasing(args[0], args[1]);
};
