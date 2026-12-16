import {
  compile,
  type ReactNativeCssStyleSheet,
  type StyleRule,
} from "react-native-css/compiler";

import { StylesheetBuilder } from "../../compiler/stylesheet";

function firstRule(
  sheet: ReactNativeCssStyleSheet,
  className: string,
): StyleRule | undefined {
  return sheet.s?.find(([name]) => name === className)?.[1][0];
}

describe("list descriptors containing style functions or variables", () => {
  test.each([
    ["transition-duration: var(--x), 2s", "transitionDuration", true],
    ["transition-delay: var(--x), 2s", "transitionDelay", true],
    [
      "transition-timing-function: var(--x), ease-in",
      "transitionTimingFunction",
      true,
    ],
    ["transition-property: var(--x), height", "transitionProperty", true],
    ["animation-duration: var(--x), 2s", "animationDuration", true],
    ["animation-delay: var(--x), 2s", "animationDelay", true],
    ["animation-direction: var(--x), reverse", "animationDirection", true],
    ["animation-fill-mode: var(--x), forwards", "animationFillMode", true],
    ["animation-iteration-count: var(--x), 2", "animationIterationCount", true],
    ["animation-play-state: var(--x), paused", "animationPlayState", true],
    [
      "animation-timing-function: var(--x), ease-in",
      "animationTimingFunction",
      true,
    ],
    ["margin: var(--x) 2px", "margin", undefined],
    ["padding: var(--x) 2px", "padding", undefined],
    ["border-width: var(--x) 2px", "borderWidth", undefined],
    ["font-family: var(--x), sans-serif", "fontFamily", undefined],
    [
      "background-image: linear-gradient(var(--x), red), linear-gradient(blue, green)",
      "experimental_backgroundImage",
      undefined,
    ],
    ["margin: calc(var(--x) + 10px) 2px", "margin", undefined],
    ["filter: drop-shadow(1px 2px 3px currentcolor)", "filter", undefined],
  ] as const)(
    "%s sets dv=1, emits a delayed tuple for %s, and sets a=%s",
    (declaration, prop, expectedAnimated) => {
      const sheet = compile(`.child { ${declaration}; }`, {
        inlineVariables: false,
      }).stylesheet();
      const rule = firstRule(sheet, "child");

      expect(rule?.dv).toBe(1);
      expect(rule?.a).toBe(expectedAnimated);
      expect(rule?.d).toHaveLength(1);
      const tuple = rule?.d?.[0];
      expect(Array.isArray(tuple)).toBe(true);
      expect(tuple).toHaveLength(3);
      expect(Array.isArray((tuple as unknown[])[0])).toBe(true);
      expect((tuple as unknown[])[1]).toBe(prop);
      expect((tuple as unknown[])[2]).toBe(1);

      // Survives JSON serialization (Metro native injection)
      expect(JSON.parse(JSON.stringify(sheet))).toStrictEqual(sheet);
    },
  );

  test.each([
    "transition-duration: var(--x)",
    "transition-delay: var(--x)",
    "transition-timing-function: var(--x)",
    "transition-property: var(--x)",
    "transition: var(--x)",
    "animation-duration: var(--x)",
    "animation-delay: var(--x)",
    "animation-direction: var(--x)",
    "animation-fill-mode: var(--x)",
    "animation-iteration-count: var(--x)",
    "animation-play-state: var(--x)",
    "animation-timing-function: var(--x)",
  ])("%s marks the rule animated (a=true) alongside dv=1", (declaration) => {
    const sheet = compile(`.child { ${declaration}; }`, {
      inlineVariables: false,
    }).stylesheet();
    const rule = firstRule(sheet, "child");

    expect(rule?.a).toBe(true);
    expect(rule?.dv).toBe(1);
    expect(rule?.d?.[0]).toHaveLength(3);
  });

  test("static lists without style functions stay in the static declaration record", () => {
    const sheet = compile(
      `.child { transition-duration: 1s, 2s; animation-duration: 500ms, 1s; }`,
    ).stylesheet();
    const rule = firstRule(sheet, "child");

    expect(rule?.dv).toBeUndefined();
    expect(rule?.a).toBe(true);
    expect(rule?.d).toStrictEqual([
      {
        transitionDuration: [1000, 2000],
        animationDuration: [500, 1000],
      },
    ]);
  });

  test("deeply nested arrays containing a style function are detected and empty nested arrays are not misclassified", () => {
    const builder = new StylesheetBuilder({});
    builder.newRule();
    builder.addDescriptor("custom-deep", [[[[{}, "var", "x", 1]]]]);
    builder.addDescriptor("custom-empty", [[]]);
    builder.applyRuleToSelectors([[{ type: "class", name: "nested" }]]);

    const rule = firstRule(builder.getNativeStyleSheet(), "nested");
    expect(rule?.dv).toBe(1);
    expect(rule?.d).toStrictEqual([
      [[[[[{}, "var", "x", 1]]]], "customDeep", 1],
      { customEmpty: [[]] },
    ]);
  });
});
