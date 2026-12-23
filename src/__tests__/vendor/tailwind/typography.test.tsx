import { renderCurrentTest, renderSimple } from "./_tailwind";

describe("Typography - Font Family", () => {
  // React Native takes one family, so each stack renders as its first
  test("font-sans", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontFamily: "ui-sans-serif" } },
    });
  });
  test("font-serif", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontFamily: "ui-serif" } },
    });
  });
  test("font-mono", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontFamily: "ui-monospace" } },
    });
  });
  test("font-[Inter]", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontFamily: "Inter" } },
    });
  });

  test("font-sans with an overridden --font-sans", async () => {
    // A second definition stops the compiler inlining the variable, so the stack reaches render
    expect(
      await renderSimple({
        className: "font-sans",
        sourceInline: ["font-sans"],
        extraCss: `.dark { --font-sans: Georgia, serif; }`,
      }),
    ).toStrictEqual({
      props: { style: { fontFamily: "ui-sans-serif" } },
    });
  });

  test.each([
    ["font-serif", "--font-serif", "ui-serif"],
    ["font-mono", "--font-mono", "ui-monospace"],
  ])("%s with an overridden %s", async (className, variable, family) => {
    // A second definition stops the compiler inlining the variable, so the stack reaches render
    expect(
      await renderSimple({
        className,
        sourceInline: [className],
        extraCss: `.dark { ${variable}: Georgia, serif; }`,
      }),
    ).toStrictEqual({
      props: { style: { fontFamily: family } },
    });
  });

  test("font-sans overridden at :root", async () => {
    expect(
      await renderSimple({
        className: "font-sans",
        sourceInline: ["font-sans"],
        extraCss: `:root { --font-sans: Georgia, serif; }`,
      }),
    ).toStrictEqual({
      props: { style: { fontFamily: "Georgia" } },
    });
  });
});

describe("Typography - Font Size", () => {
  test("text-xs", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontSize: 10.5, lineHeight: 14 } },
    });
  });
  test("text-base", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontSize: 14, lineHeight: 21 } },
    });
  });
});

describe("Typography - Font Smoothing", () => {
  test("antialiased", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: {
        properties: ["-webkit-font-smoothing", "-moz-osx-font-smoothing"],
      },
    });
  });
  test("subpixel-antialiased", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: {
        properties: ["-webkit-font-smoothing", "-moz-osx-font-smoothing"],
      },
    });
  });
});

describe("Typography - Font Style", () => {
  test("italic", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontStyle: "italic" } },
    });
  });
  test("not-italic", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontStyle: "normal" } },
    });
  });
});

describe("Typography - Font Weight", () => {
  test("font-thin", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontWeight: 100 } },
    });
  });
  test("font-normal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontWeight: 400 } },
    });
  });
  test("font-black", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { fontWeight: 900 } },
    });
  });
});

describe("Typography - Font Variant Numeric", () => {
  test("normal-nums", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("ordinal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("slashed-zero", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("lining-nums", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("oldstyle-nums", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("proportional-nums", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("tabular-nums", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("diagonal-fractions", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
  test("stacked-fractions", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["font-variant-numeric"] },
    });
  });
});

describe("Typography - Letter Spacing", () => {
  test("tracking-tighter", async () => {
    // 14 * -0.05
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { letterSpacing: -0.7 } },
    });
  });
  test("tracking-tight", async () => {
    // 14 * -0.025
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { letterSpacing: -0.35 } },
    });
  });
  test("tracking-normal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { letterSpacing: 0 } },
    });
  });
  test("tracking-wide", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      // 14 * 0.025
      props: { style: { letterSpacing: 0.35 } },
    });
  });
  test("tracking-wider", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { letterSpacing: 0.7 } },
    });
  });
  test("tracking-widest", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { letterSpacing: 1.4 } },
    });
  });
});

describe("Typography - Line Clamp", () => {
  test("line-clamp-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { numberOfLines: 1, style: { overflow: "hidden" } },
      warnings: {
        values: {
          display: "box",
        },
      },
    });
  });
  test("line-clamp-2", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { numberOfLines: 2, style: { overflow: "hidden" } },
      warnings: {
        values: {
          display: "box",
        },
      },
    });
  });
  test("line-clamp-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: { overflow: "visible" },
      },
      warnings: {
        values: {
          display: "block",
        },
      },
    });
  });
});

describe("Typography - Line Height", () => {
  test("leading-3", async () => {
    expect(
      await renderCurrentTest({
        extraCss: `@utility leading-* {
          line-height: calc(var(--spacing) / 1rem * --value(integer));
        }`,
      }),
    ).toStrictEqual({
      props: { style: { lineHeight: 10.5 } },
    });
  });
  test("leading-4", async () => {
    expect(
      await renderCurrentTest({
        extraCss: `@utility leading-* {
          line-height: calc(var(--spacing) / 1rem * --value(integer));
        }`,
      }),
    ).toStrictEqual({
      props: { style: { lineHeight: 14 } },
    });
  });
});

describe("Typography - List Style Image", () => {
  test("list-image-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["list-style-image"] },
    });
  });
});

describe("Typography - List Style Position", () => {
  test("list-inside", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["list-style-position"] },
    });
  });
  test("list-outside", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["list-style-position"] },
    });
  });
});

describe("Typography - List Style Type", () => {
  test("list-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["list-style-type"] },
    });
  });
  test("list-disc", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["list-style-type"] },
    });
  });
  test("list-decimal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["list-style-type"] },
    });
  });
});

describe("Typography - Text Align", () => {
  test("text-left", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textAlign: "left" } },
    });
  });
  test("text-center", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textAlign: "center" } },
    });
  });
  test("text-right", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textAlign: "right" } },
    });
  });
  test("text-justify", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textAlign: "justify" } },
    });
  });
  test("text-start", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textAlign: "left" } },
    });
  });
  test("text-end", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textAlign: "right" } },
    });
  });
  test("text-start is RTL-safe and compiles identically to text-left", async () => {
    await expect(
      renderSimple({ className: "text-start" }),
    ).resolves.toStrictEqual(await renderSimple({ className: "text-left" }));
  });
  test("text-end is RTL-safe and compiles identically to text-right", async () => {
    await expect(
      renderSimple({ className: "text-end" }),
    ).resolves.toStrictEqual(await renderSimple({ className: "text-right" }));
  });
  test("unsupported text-align value drops with a warning (no over-match)", async () => {
    expect(
      await renderSimple({
        className: "text-match-parent",
        extraCss: ".text-match-parent { text-align: match-parent; }",
      }),
    ).toStrictEqual({
      props: {},
      warnings: { values: { "text-align": "match-parent" } },
    });
  });
});

describe("Typography - Text Color", () => {
  test("text-black", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { color: "#000" } },
    });
  });
  test("text-white", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { color: "#fff" } },
    });
  });
  test("text-transparent", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { color: "#0000" } },
    });
  });
  test("text-slate-50", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { color: "#f8fafc" } },
    });
  });
  test("text-white/50", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { color: "#ffffff80" } },
    });
  });
  test("text-current", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          // The root seed, concrete on every platform — light arm.
          color: "#000000",
        },
      },
    });
  });
  test("text-inherit", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { color: "inherit" } },
    });
  });
});

describe("Typography - Text Decoration", () => {
  test("underline", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationLine: "underline" } },
    });
  });
  test("line-through", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationLine: "line-through" } },
    });
  });
  test("no-underline", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationLine: "none" } },
    });
  });
  test("overline", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "text-decoration-line": "overline" } },
    });
  });
});

describe("Typography - Text Decoration Color", () => {
  test("decoration-black", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationColor: "#000" } },
    });
  });
  test("decoration-white", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationColor: "#fff" } },
    });
  });
  test("decoration-transparent", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationColor: "#0000" } },
    });
  });
  test("decoration-slate-50", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationColor: "#f8fafc" } },
    });
  });
  test("decoration-current", async () => {
    expect(
      await renderSimple({ className: "decoration-current text-red-500" }),
    ).toStrictEqual({
      props: {
        style: {
          color: "#fb2c36",
          textDecorationColor: "#fb2c36",
        },
      },
    });
  });
  test("decoration-inherit", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "text-decoration-color": "inherit" } },
    });
  });
});

describe("Typography - Text Decoration Style", () => {
  test("decoration-solid", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationStyle: "solid" } },
    });
  });
  test("decoration-double", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationStyle: "double" } },
    });
  });
  test("decoration-dotted", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationStyle: "dotted" } },
    });
  });
  test("decoration-dashed", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textDecorationStyle: "dashed" } },
    });
  });
  test("decoration-wavy", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "text-decoration-style": "wavy" } },
    });
  });
});

describe("Typography - Text Decoration Thickness", () => {
  test("decoration-auto", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-decoration-thickness"] },
    });
  });
  test("decoration-from-font", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-decoration-thickness"] },
    });
  });
  test("decoration-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-decoration-thickness"] },
    });
  });
  test("decoration-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-decoration-thickness"] },
    });
  });
});

describe("Typography - Text Underline Offset", () => {
  test("underline-offset-auto", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-underline-offset"] },
    });
  });
  test("underline-offset-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-underline-offset"] },
    });
  });
});

describe("Typography - Text Transform", () => {
  test("uppercase", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textTransform: "uppercase" } },
    });
  });
  test("lowercase", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textTransform: "lowercase" } },
    });
  });
  test("capitalize", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textTransform: "capitalize" } },
    });
  });
  test("normal-case", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { textTransform: "none" } },
    });
  });
});

describe("Typography - Text Overflow", () => {
  test("text-ellipsis", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-overflow"] },
    });
  });
  test("text-clip", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-overflow"] },
    });
  });
});

describe("Typography - Text Indent", () => {
  test("indent-px", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-indent"] },
    });
  });
  test("indent-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-indent"] },
    });
  });
  test("indent-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["text-indent"] },
    });
  });
});

describe("Typography - Vertical Align", () => {
  test("align-baseline", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "vertical-align": "baseline" } },
    });
  });
  test("align-top", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { verticalAlign: "top" } },
    });
  });
  test("align-middle", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { verticalAlign: "middle" } },
    });
  });
  test("align-bottom", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { style: { verticalAlign: "bottom" } },
    });
  });
  test("align-text-top", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "vertical-align": "text-top" } },
    });
  });
  test("align-text-bottom", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "vertical-align": "text-bottom" } },
    });
  });
  test("align-sub", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "vertical-align": "sub" } },
    });
  });
  test("align-super", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { values: { "vertical-align": "super" } },
    });
  });
});

describe("Typography - Whitespace", () => {
  test("whitespace-normal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["white-space"] },
    });
  });
  test("whitespace-nowrap", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["white-space"] },
    });
  });
  test("whitespace-pre", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["white-space"] },
    });
  });
  test("whitespace-pre-line", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["white-space"] },
    });
  });
  test("whitespace-pre-wrap", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["white-space"] },
    });
  });
});

describe("Typography - Word Break", () => {
  test("break-normal", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: {
        properties: ["overflow-wrap", "word-break"],
      },
    });
  });
  test("break-words", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["overflow-wrap"] },
    });
  });
  test("break-all", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["word-break"] },
    });
  });
});

describe("Typography - Hyphens", () => {
  test("hyphens-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["hyphens"] },
    });
  });
  test("hyphens-manual", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["hyphens"] },
    });
  });
  test("hyphens-auto", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["hyphens"] },
    });
  });
});

describe("Typography - Content", () => {
  test("content-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {},
      warnings: { properties: ["content"] },
    });
  });
});

// Tailwind keeps line-height in a var() once a utility that sets the font size also reads --tw-leading
describe.each([undefined, false] as const)(
  "Typography - Line Height with a unit, inlineVariables: %s",
  (inlineVariables) => {
    const extraCss = `@theme {
      --text-body: 17px;
      --text-body--line-height: 22px;
      --text-prose: 17px;
      --text-prose--line-height: 1.5rem;
      --text-ratio: 17px;
      --text-ratio--line-height: 1.3;
    }`;

    test.each([
      ["text-base leading-6 md:text-lg", 15.75, 21],
      ["text-base leading-[22px] md:text-lg", 15.75, 22],
      ["text-body", 17, 22],
      ["text-prose", 17, 21],
      ["text-ratio", 17, 22.1],
      ["text-lg", 15.75, 24.5],
      ["text-lg leading-6", 15.75, 21],
      ["text-lg/6", 15.75, 21],
      ["text-base md:text-lg", 15.75, 24.5],
      ["text-base leading-tight md:text-lg", 15.75, 19.69],
      ["text-base/6 md:text-lg/7", 15.75, 24.5],
    ])("%s", async (className, fontSize, lineHeight) => {
      expect(
        await renderSimple({
          className,
          sourceInline: className.split(" "),
          inlineVariables,
          extraCss,
        }),
      ).toStrictEqual({ props: { style: { fontSize, lineHeight } } });
    });
  },
);
