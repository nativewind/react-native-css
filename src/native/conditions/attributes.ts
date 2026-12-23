import type { AttributeQuery } from "react-native-css/compiler";

import type { RenderGuard } from "./guards";

export function testAttributes(
  queries: AttributeQuery[],
  props: Record<string, unknown> | undefined | null,
  guards: RenderGuard[],
) {
  return queries.every((query) => testAttribute(query, props, guards));
}

/**
 * Record guards for attribute queries even when an earlier condition (e.g. a
 * media query or pseudo-class) short-circuits testRule, so prop changes on
 * guarded attributes still invalidate state before that condition later matches.
 */
export function guardAttributes(
  queries: AttributeQuery[],
  props: Record<string, unknown> | undefined | null,
  guards: RenderGuard[],
) {
  for (const query of queries) {
    guards.push([query[0], query[1], readAttribute(query, props)]);
  }
}

export function readAttribute(
  query: AttributeQuery,
  props: Record<string, unknown> | undefined | null,
): unknown {
  return query[0] === "a"
    ? props?.[query[1]]
    : (props?.dataSet as Record<string, unknown> | undefined)?.[query[1]];
}

function testAttribute(
  query: AttributeQuery,
  props: Record<string, unknown> | undefined | null,
  guards: RenderGuard[],
) {
  const operator = query[2];
  let testValue = query[3];
  const value = readAttribute(query, props);

  guards.push([query[0], query[1], value]);

  if (!operator) {
    return value !== undefined && value !== null && value !== false;
  }

  if (operator === "!") return !value;
  if (value === undefined || value === null || testValue === undefined)
    return false;

  if (
    typeof value !== "string" &&
    typeof value !== "number" &&
    typeof value !== "boolean"
  )
    return false;
  let actual = String(value);
  if (query[4] === "i") {
    // CSS attribute flags fold ASCII letters only, not Unicode characters.
    actual = actual.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
    testValue = testValue.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  }

  switch (operator) {
    case "=":
      return actual === testValue;
    case "~=":
      return (
        testValue !== "" && actual.split(/[\t\n\f\r ]+/).includes(testValue)
      );
    case "|=":
      return actual === testValue || actual.startsWith(testValue + "-");
    case "^=":
      return testValue !== "" && actual.startsWith(testValue);
    case "$=":
      return testValue !== "" && actual.endsWith(testValue);
    case "*=":
      return testValue !== "" && actual.includes(testValue);
    default:
      operator satisfies never;
      return false;
  }
}
