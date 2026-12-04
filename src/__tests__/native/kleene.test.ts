import { and, matches, negate, or } from "../../native/conditions/kleene";

test.each([
  [true, false],
  [false, true],
  [undefined, undefined],
] as const)("not %s is %s", (value, expected) => {
  expect(negate(value)).toBe(expected);
});

test.each([
  [true, true],
  [false, false],
  [undefined, false],
] as const)("a rule applies on %s: %s", (value, expected) => {
  expect(matches(value)).toBe(expected);
});

test.each([
  [true, true, true, true],
  [true, false, false, true],
  [true, undefined, undefined, true],
  [false, false, false, false],
  [false, undefined, false, undefined],
  [undefined, undefined, undefined, undefined],
] as const)(
  "%s with %s: and is %s, or is %s",
  (left, right, conjunction, disjunction) => {
    expect(and(left, right)).toBe(conjunction);
    expect(and(right, left)).toBe(conjunction);
    expect(or(left, right)).toBe(disjunction);
    expect(or(right, left)).toBe(disjunction);
  },
);
