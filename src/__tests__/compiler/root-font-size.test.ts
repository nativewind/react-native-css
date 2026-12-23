import { compile, type CompilerOptions } from "react-native-css/compiler";

function staticProp(
  css: string,
  className: string,
  property: string,
  options?: CompilerOptions,
) {
  const sheet = compile(css, options).stylesheet();
  const rules = sheet.s?.find(([name]) => name === className)?.[1] ?? [];
  for (const rule of rules) {
    for (const decl of rule.d ?? []) {
      if (!Array.isArray(decl) && property in decl) {
        return decl[property];
      }
    }
  }
  return undefined;
}

describe("issue #536: static :root font-size parsing", () => {
  test.each([
    ["16px", 16],
    ["12pt", 16],
    ["12PT", 16],
    ["1pc", 16],
    ["0.25in", 24],
    ["1in", 96],
    ["2.54cm", 96],
    ["10mm", 37.7953],
    ["4Q", 3.7795],
    ["16q", 15.1181],
  ] as const)(
    ":root { font-size: %s } inlines 1rem to %d",
    (size, expected) => {
      const css = `:root { font-size: ${size}; } .a { font-size: 1rem; padding: 1rem; }`;
      expect(staticProp(css, "a", "fontSize")).toBe(expected);
      expect(staticProp(css, "a", "padding")).toBe(expected);
    },
  );

  test("preserves precision across multiples of fractional absolute units", () => {
    // 10pt = 13.3333...px, so 3rem = 40px exactly
    const css = `:root { font-size: 10pt; } .a { width: 3rem; }`;
    expect(staticProp(css, "a", "width")).toBe(40);
  });

  test("supports :root, :host and @layer blocks emitted by Tailwind v4", () => {
    const css = `
      @layer theme {
        :root, :host {
          font-size: 12pt;
          --text-base: 1rem;
        }
      }
      .text-base { font-size: var(--text-base); }
    `;
    expect(staticProp(css, "text-base", "fontSize")).toBe(16);
  });

  test("ignores CSS comments and strings that resemble :root rules", () => {
    const commented = `
      /* :root { font-size: 99px; } */
      :root { font-size: 12pt; }
      .a { width: 1rem; }
    `;
    expect(staticProp(commented, "a", "width")).toBe(16);

    const onlyComment = `
      /* :root { font-size: 99px; } */
      .a { width: 1rem; }
    `;
    expect(staticProp(onlyComment, "a", "width")).toBe(14);
  });

  test("follows CSS cascade across multiple :root rules, declarations, and !important", () => {
    expect(
      staticProp(
        `:root { font-size: 12pt; } :root { font-size: 20px; } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(20);

    expect(
      staticProp(
        `:root { font-size: 20px; font-size: 12pt; } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(16);

    expect(
      staticProp(
        `:root { font-size: 12pt !important; } :root { font-size: 20px; } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(16);
  });

  test("supports font shorthand, nested &, and compile-time calc() on :root", () => {
    expect(
      staticProp(
        `:root { font: 12pt sans-serif; } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(16);

    expect(
      staticProp(
        `:root { & { font-size: 12pt; } } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(16);

    expect(
      staticProp(
        `:root { font-size: calc(12pt + 4px); } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(20);
  });

  test("simplifies calc() with rem using parsed :root font-size", () => {
    expect(
      staticProp(
        `:root { font-size: 12pt; } .a { border-width: calc(10rem + 2px); }`,
        "a",
        "borderWidth",
      ),
    ).toBe(162);
  });

  test("ignores non-matching @media print and unsupported keywords", () => {
    expect(
      staticProp(
        `@media print { :root { font-size: 10pt; } } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(14);

    expect(
      staticProp(
        `:root { font-size: 12pt; } :root { font-size: medium; } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(16);

    expect(
      staticProp(
        `:root { font-size: 100%; } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(14);
  });

  test("handles unconditional @media screen and @media not print statically", () => {
    expect(
      staticProp(
        `@media screen { :root { font-size: 12pt; } } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(16);

    expect(
      staticProp(
        `@media not print { :root { font-size: 12pt; } } .a { width: 1rem; }`,
        "a",
        "width",
      ),
    ).toBe(16);
  });

  test("respects explicit inlineRem option and does not mutate caller options", () => {
    const opts: CompilerOptions = {};
    expect(
      staticProp(
        `:root { font-size: 12pt; } .a { width: 1rem; }`,
        "a",
        "width",
        opts,
      ),
    ).toBe(16);
    expect(opts.inlineRem).toBeUndefined();

    expect(
      staticProp(
        `:root { font-size: 20px; } .a { width: 1rem; }`,
        "a",
        "width",
        opts,
      ),
    ).toBe(20);

    expect(
      staticProp(
        `:root { font-size: 12pt; } .a { width: 1rem; }`,
        "a",
        "width",
        { inlineRem: 10 },
      ),
    ).toBe(10);

    const sheet = compile(`:root { font-size: 12pt; } .a { width: 1rem; }`, {
      inlineRem: false,
    }).stylesheet();
    const rule = sheet.s?.find(([name]) => name === "a")?.[1]?.[0];
    expect(rule?.d).toStrictEqual([[[{}, "rem", 1], "width", 1]]);
    expect(rule?.dv).toBe(1);
  });

  test("uses resolved :root font-size for universal @property initial-value", () => {
    const sheet = compile(`
      @property --gap { syntax: "*"; inherits: false; initial-value: 1rem; }
      :root { font-size: 12pt; }
      .a { width: var(--gap); }
    `).stylesheet();
    expect(sheet.vp).toStrictEqual([["gap", false, "16px"]]);
  });
});

describe("issue #524: dynamic :root font-size via var() and @media", () => {
  test("folds static :root var() into compile-time rem when inlineVariables is enabled", () => {
    expect(
      staticProp(
        `:root { --size: 16px; font-size: var(--size); } .a { font-size: 1rem; }`,
        "a",
        "fontSize",
      ),
    ).toBe(16);

    expect(
      staticProp(
        `:root { --size: 12pt; font-size: var(--size); } .a { font-size: 1rem; }`,
        "a",
        "fontSize",
      ),
    ).toBe(16);
  });

  test("defers rem to runtime when :root font-size uses var() with inlineVariables: false", () => {
    const sheet = compile(
      `:root { --size: 16px; font-size: var(--size); } .a { padding: 1rem; }`,
      { inlineVariables: false },
    ).stylesheet();

    expect(sheet.vr).toEqual(
      expect.arrayContaining([
        ["size", [["16px"]]],
        ["__rn-css-em", [[[{}, "var", "size", 1]]]],
        ["__rn-css-rem", [[[{}, "var", "size", 1]]]],
      ]),
    );

    const rule = sheet.s?.find(([name]) => name === "a")?.[1]?.[0];
    expect(rule?.d).toStrictEqual([[[{}, "rem", 1], "padding", 1]]);
    expect(rule?.dv).toBe(1);
  });

  test("defers rem to runtime when :root font-size var is excluded or undeclared", () => {
    const excluded = compile(
      `:root { --size: 16px; font-size: var(--size); } .a { padding: 1rem; }`,
      { inlineVariables: { exclude: ["--size"] } },
    ).stylesheet();
    expect(excluded.s?.[0]?.[1]?.[0]?.d).toStrictEqual([
      [[{}, "rem", 1], "padding", 1],
    ]);
    expect(excluded.s?.[0]?.[1]?.[0]?.dv).toBe(1);

    const undeclared = compile(
      `:root { font-size: var(--size, 16px); } .a { padding: 1rem; }`,
    ).stylesheet();
    expect(undeclared.s?.[0]?.[1]?.[0]?.d).toStrictEqual([
      [[{}, "rem", 1], "padding", 1],
    ]);
  });

  test("defers rem to runtime when :root font-size is set conditionally in @media", () => {
    const topLevel = compile(
      `
      :root { font-size: 16px; }
      @media (min-width: 768px) { :root { font-size: 20px; } }
      .a { padding: 1rem; }
    `,
    ).stylesheet();
    expect(topLevel.s?.[0]?.[1]?.[0]?.d).toStrictEqual([
      [[{}, "rem", 1], "padding", 1],
    ]);
    expect(topLevel.vr).toEqual(
      expect.arrayContaining([
        ["__rn-css-rem", [[20, [[">=", "width", 768]]], [16]]],
      ]),
    );

    const nested = compile(
      `
      :root {
        font-size: 16px;
        @media (min-width: 768px) {
          font-size: 20px;
        }
      }
      .a { padding: 1rem; }
    `,
    ).stylesheet();
    expect(nested.s?.[0]?.[1]?.[0]?.d).toStrictEqual([
      [[{}, "rem", 1], "padding", 1],
    ]);
  });

  test("later unconditional :root overrides earlier conditional @media :root", () => {
    expect(
      staticProp(
        `
        @media (min-width: 768px) { :root { font-size: 20px; } }
        :root { font-size: 16px; }
        .a { width: 1rem; }
      `,
        "a",
        "width",
      ),
    ).toBe(16);
  });
});
