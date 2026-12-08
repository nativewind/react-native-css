import type { StyleFunctionResolver } from "../resolve";
import { readShadows, type ShadowGrammar } from "../shorthands/_shadow";

export const blur: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    blur: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const brightness: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    brightness: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const contrast: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    contrast: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const grayscale: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    grayscale: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const hueRotate: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    hueRotate: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const invert: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    invert: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const sepia: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    sepia: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const saturate: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    saturate: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

export const opacity: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);
  return {
    opacity: (Array.isArray(args) ? args[0] : args) as unknown,
  };
};

const dropShadowGrammar: ShadowGrammar = { maxLengths: 3, acceptsInset: false };

export const dropShadow: StyleFunctionResolver = (resolveValue, func) => {
  const shadows = readShadows(
    resolveValue(func[2]),
    dropShadowGrammar,
    resolveValue,
  );

  const [shadow] = shadows ?? [];

  // drop-shadow() takes one shadow, not a list
  if (shadows?.length !== 1 || shadow === undefined) {
    return;
  }

  return {
    dropShadow: {
      offsetX: shadow.offsetX,
      offsetY: shadow.offsetY,
      standardDeviation: shadow.blurRadius,
      color: shadow.color,
    },
  };
};

/** CSS variables may expand to multiple filters; native filter arrays must be flat. */
export const filter: StyleFunctionResolver = (resolveValue, descriptor) => {
  const value: unknown = resolveValue(descriptor[2]);
  if (Array.isArray(value)) {
    // resolveValue splices a var() in, so only a comma-separated list nests
    const filters: unknown[] = Array.isArray(value[0]) ? value.flat() : value;
    return filters.filter(
      (entry) => entry !== undefined && entry !== "initial",
    );
  }
  if (value === undefined || value === "initial") return;
  if (value === "none") return null;
  return typeof value === "string" ? value : [value];
};
