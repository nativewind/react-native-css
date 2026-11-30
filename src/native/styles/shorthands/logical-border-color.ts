import type { StyleFunctionResolver } from "../resolve";

function isColor(value: unknown): boolean {
  return (
    typeof value === "string" ||
    (typeof value === "object" && value !== null && !Array.isArray(value))
  );
}

// css-logical-1 §4.5.3: an axis colour takes one or two colours, the second defaulting to the first
function axisColorEdge(edge: 0 | 1): StyleFunctionResolver {
  return (resolve, descriptor) => {
    const resolved = resolve(descriptor[2]);
    const values: readonly unknown[] = Array.isArray(resolved)
      ? resolved
      : [resolved];
    if (values.length < 1 || values.length > 2 || !values.every(isColor)) {
      return;
    }
    return values[edge] ?? values[0];
  };
}

export const axisColorStart = axisColorEdge(0);
export const axisColorEnd = axisColorEdge(1);
