import { renderCurrentTest } from "./_tailwind";

/**
 * TODO: Add tests for full coverage of https://tailwindcss.com/docs/box-shadow
 */

// The runtime's color-mix() writes rgba() where the compiler writes hex
const routes = [
  { variables: "inlined", options: {}, red500: "#fb2c36" },
  {
    variables: "resolved at runtime",
    options: { inlineVariables: false },
    red500: "rgba(251, 44, 54, 1)",
  },
] as const;

describe.each(routes)(
  "Effects - Box Shadow, variables $variables",
  ({ options }) => {
    test("shadow-sm", async () => {
      expect(await renderCurrentTest(options)).toStrictEqual({
        props: {
          style: {
            boxShadow: [
              {
                blurRadius: 3,
                color: "#0000001a",
                offsetX: 0,
                offsetY: 1,
                spreadDistance: 0,
              },
              {
                blurRadius: 2,
                color: "#0000001a",
                offsetX: 0,
                offsetY: 1,
                spreadDistance: -1,
              },
            ],
          },
        },
      });
    });

    test("shadow", async () => {
      expect(await renderCurrentTest(options)).toStrictEqual({
        props: {
          style: {
            boxShadow: [
              {
                blurRadius: 3,
                color: "#0000001a",
                offsetX: 0,
                offsetY: 1,
                spreadDistance: 0,
              },
              {
                blurRadius: 2,
                color: "#0000001a",
                offsetX: 0,
                offsetY: 1,
                spreadDistance: -1,
              },
            ],
          },
        },
      });
    });
    test("shadow-none", async () => {
      expect(await renderCurrentTest(options)).toStrictEqual({
        props: {
          style: {
            boxShadow: [],
          },
        },
      });
    });
    test("inset-shadow-sm", async () => {
      expect(await renderCurrentTest(options)).toStrictEqual({
        props: {
          style: {
            boxShadow: [
              {
                blurRadius: 4,
                color: "#0000000d",
                inset: true,
                offsetX: 0,
                offsetY: 2,
                spreadDistance: 0,
              },
            ],
          },
        },
      });
    });
  },
);

describe.each(routes)(
  "Effects - Text Shadow, variables $variables",
  ({ options, red500 }) => {
    test("text-shadow-md", async () => {
      expect(await renderCurrentTest(options)).toStrictEqual({
        props: {
          style: {
            textShadowColor: "#0000001a",
            textShadowOffset: { height: 1, width: 0 },
            textShadowRadius: 1,
          },
        },
      });
    });
    test("text-shadow-md with a text-shadow color", async () => {
      expect(
        await renderCurrentTest({
          ...options,
          sourceInline: ["text-shadow-md", "text-shadow-red-500"],
        }),
      ).toStrictEqual({
        props: {
          style: {
            textShadowColor: red500,
            textShadowOffset: { height: 1, width: 0 },
            textShadowRadius: 1,
          },
        },
      });
    });
  },
);

describe.skip("Effects - Box Shadow Color", () => {
  // TODO
});

describe("Effects - Opacity", () => {
  test("opacity-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { opacity: 0 } },
    });
  });
  test("opacity-100", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { opacity: 1 } },
    });
  });
});

describe("Effects - Mix Blend Mode", () => {
  test("mix-blend-normal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "normal" } },
    });
  });
  test("mix-blend-multiply", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "multiply" } },
    });
  });
  test("mix-blend-screen", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "screen" } },
    });
  });
  test("mix-blend-overlay", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "overlay" } },
    });
  });
  test("mix-blend-darken", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "darken" } },
    });
  });
  test("mix-blend-lighten", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "lighten" } },
    });
  });
  test("mix-blend-color-dodge", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "color-dodge" } },
    });
  });
  test("mix-blend-color-burn", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "color-burn" } },
    });
  });
  test("mix-blend-hard-light", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "hard-light" } },
    });
  });
  test("mix-blend-soft-light", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "soft-light" } },
    });
  });
  test("mix-blend-difference", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "difference" } },
    });
  });
  test("mix-blend-exclusion", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "exclusion" } },
    });
  });
  test("mix-blend-hue", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "hue" } },
    });
  });
  test("mix-blend-saturation", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "saturation" } },
    });
  });
  test("mix-blend-color", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "color" } },
    });
  });
  test("mix-blend-luminosity", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "luminosity" } },
    });
  });
  test("mix-blend-plus-lighter", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { mixBlendMode: "plus-lighter" } },
    });
  });
  test("mix-blend-plus-darker", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "mix-blend-mode": "plus-darker" } },
    });
  });
});

describe("Effects - Background Blend Mode", () => {
  test("bg-blend-normal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-multiply", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-screen", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-overlay", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-darken", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-lighten", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-color-dodge", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-color-burn", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-hard-light", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-soft-light", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-difference", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-exclusion", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-hue", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-saturation", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-color", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
  test("bg-blend-luminosity", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["background-blend-mode"] },
    });
  });
});
