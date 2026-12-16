import { cubicBezier } from "react-native-reanimated";

import { renderCurrentTest } from "./_tailwind";

// Observe the engine's transition contract before Reanimated consumes it.
jest.mock("../../../native/reanimated", () => ({
  animatedComponentFamily: (component: unknown) => component,
}));

const defaultTiming = cubicBezier(0.4, 0, 0.2, 1);

describe("Transitions - transition-property", () => {
  test("transition-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transitionProperty: ["none"],
        },
      },
    });
  });

  test("transition-all", async () => {
    expect(await renderCurrentTest()).toEqual({
      props: {
        style: {
          transitionProperty: ["all"],
          transitionDuration: 150,
          transitionTimingFunction: defaultTiming,
        },
      },
    });
  });

  test("transition-transform", async () => {
    expect(await renderCurrentTest()).toEqual({
      props: {
        style: {
          // transform, translate, scale, rotate: Reanimated keeps the last
          transitionProperty: [
            "transform",
            "transform",
            "transform",
            "transform",
          ],
          transitionDuration: 150,
          transitionTimingFunction: defaultTiming,
        },
      },
    });
  });

  test.each([
    "transition-[scale]",
    "transition-[translate]",
    "transition-[rotate]",
  ])("%s", async (className) => {
    expect(await renderCurrentTest({ sourceInline: [className] })).toEqual({
      props: {
        style: {
          transitionProperty: ["transform"],
          transitionDuration: 150,
          transitionTimingFunction: defaultTiming,
        },
      },
    });
  });

  test("transition-[margin]", async () => {
    const result = await renderCurrentTest();
    expect(result.props.style.transitionProperty).toEqual(
      expect.arrayContaining([
        "margin",
        "marginTop",
        "marginBottom",
        "marginLeft",
        "marginRight",
        "marginInline",
        "marginBlock",
      ]),
    );
  });

  test("transition-[padding]", async () => {
    const result = await renderCurrentTest();
    expect(result.props.style.transitionProperty).toEqual(
      expect.arrayContaining([
        "padding",
        "paddingTop",
        "paddingBottom",
        "paddingLeft",
        "paddingRight",
        "paddingHorizontal",
        "paddingVertical",
      ]),
    );
  });

  test("transition-[inset]", async () => {
    const result = await renderCurrentTest();
    expect(result.props.style.transitionProperty).toEqual(
      expect.arrayContaining([
        "inset",
        "top",
        "bottom",
        "left",
        "right",
        "insetInline",
        "insetBlock",
      ]),
    );
  });

  test("transition-colors", async () => {
    const result = await renderCurrentTest();
    expect(result.props.style.transitionProperty).toEqual([
      "color",
      "backgroundColor",
      "borderColor",
      "outlineColor",
      "textDecorationColor",
      "fill",
      "stroke",
      "borderTopColor",
      "borderBottomColor",
      "borderLeftColor",
      "borderRightColor",
      "borderStartColor",
      "borderEndColor",
      "borderBlockStartColor",
      "borderBlockEndColor",
    ]);
  });

  test("transition", async () => {
    const result = await renderCurrentTest();
    const props = result.props.style.transitionProperty as string[];
    expect(props.filter((p) => p === "transform")).toEqual([
      "transform",
      "transform",
      "transform",
      "transform",
    ]);
    expect(props).not.toContain("scale");
    expect(props).not.toContain("translate");
    expect(props).not.toContain("rotate");
    expect(props).toEqual(
      expect.arrayContaining([
        "color",
        "backgroundColor",
        "borderColor",
        "borderTopColor",
        "borderStartColor",
        "opacity",
        "boxShadow",
        "transform",
        "filter",
      ]),
    );
  });
});
