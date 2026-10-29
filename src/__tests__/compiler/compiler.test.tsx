import { debug } from "debug";
import { compile } from "react-native-css/compiler";

test("hello world", () => {
  const compiled = compile(`
.my-class {
  color: red;
}`);

  expect(compiled.stylesheet()).toStrictEqual({
    s: [
      [
        "my-class",
        [
          {
            d: [
              {
                color: "#f00",
              },
            ],
            s: [1, 1],
            v: [["__rn-css-color", "#f00"]],
          },
        ],
      ],
    ],
  });
});

test("compiles bytes exactly as it compiles their text", () => {
  const css = `:root { font-size: 16px; } .my-class { padding: 1rem; }`;
  const fromText = compile(css).stylesheet();

  expect(compile(new TextEncoder().encode(css)).stylesheet()).toStrictEqual(
    fromText,
  );
  expect(compile(Buffer.from(css)).stylesheet()).toStrictEqual(fromText);
});

test("the debug log is handed the decoded text, not the byte values", () => {
  const css = `:root { font-size: 16px; }`;
  const written: string[] = [];
  const emit = debug.log;

  // `enable` flips the instance the compiler module already built, so no reload is needed.
  debug.enable("react-native-css:compiler");
  debug.log = (...args: unknown[]): void => {
    written.push(args.map(String).join(" "));
  };

  try {
    compile(new TextEncoder().encode(css));
  } finally {
    debug.log = emit;
    debug.disable();
  }

  const joined = written.join("\n");
  expect(joined).toContain("font-size: 16px");
  expect(joined).not.toContain("58,114");
});

test("reads global CSS variables", () => {
  const compiled = compile(
    `@layer theme {
      :root, :host {
        --color-red-500: oklch(63.7% 0.237 25.331);
      }
    }`,
    {
      inlineVariables: false,
    },
  );

  expect(compiled.stylesheet()).toStrictEqual({
    vr: [["color-red-500", [["#fb2c36"]]]],
  });
});

test.each([
  // Browsers read these back clipped in WPT css/css-color/canvas-srgb-gamut-mapping.html
  ["oklch(80% 0.35 30)", "#f00"],
  ["oklch(90% 0.35 0)", "#ff32d5"],
  // Folded by lightningcss to an oklch()/lch() color outside sRGB
  ["color-mix(in oklch, red, blue)", "#ba00c2"],
  ["color-mix(in lch, red, blue)", "#f50086"],
])("out-of-sRGB color %s is clipped, not gamut mapped", (value, expected) => {
  const compiled = compile(`:root { --c: ${value}; }`, {
    inlineVariables: false,
  });

  expect(compiled.stylesheet()).toStrictEqual({
    vr: [["c", [[expected]]]],
  });
});

test(":root CSS variables with media queries", () => {
  const compiled = compile(
    `:root {
        @media ios {
          & {
            --my-var: System;
          }
        }

        @media android {
          & {
            --my-var: SystemAndroid;
          }
        }
      }
    `,
    {
      inlineVariables: false,
    },
  );

  expect(compiled.stylesheet()).toStrictEqual({
    vr: [
      [
        "my-var",
        [
          ["SystemAndroid", [["=", "platform", "android"]]],
          ["System", [["=", "platform", "ios"]]],
        ],
      ],
    ],
  });
});

test("every read of a stylesheet lists each variable's most specific value first", () => {
  const compiled = compile(
    `:root { --tone: red; }
    @media (prefers-color-scheme: dark) { :root { --tone: blue; } }
    * { --gap: 1px; }
    @media (min-width: 100px) { * { --gap: 2px; } }`,
    { inlineVariables: false },
  );
  const expected = {
    vr: [
      ["tone", [["blue", [["=", "prefers-color-scheme", "dark"]]], ["red"]]],
    ],
    vu: [["gap", [[2, [[">=", "width", 100]]], [1]]]],
  };

  const first = compiled.stylesheet();
  expect({ vr: first.vr, vu: first.vu }).toStrictEqual(expected);

  const second = compiled.stylesheet();
  expect({ vr: second.vr, vu: second.vu }).toStrictEqual(expected);
  expect({ vr: first.vr, vu: first.vu }).toStrictEqual(expected);
});

test("removes unused CSS variables while preserving the resolved value", () => {
  const result = compile(
    `.test { --blue: blue; --green: green; --red: red; color: var(--red, var(--blue)); }`,
  ).stylesheet();
  const rule = result.s?.[0]?.[1][0];
  expect(rule?.d).toContainEqual({ color: "#f00" });
  expect(
    rule?.v?.filter(([name]) => ["red", "blue", "green"].includes(name)) ?? [],
  ).toEqual([]);
});

test("preserves excluded CSS variables using the public compiler option", () => {
  const result = compile(
    `.test { --green: green; --red: red; color: var(--red); }`,
    { inlineVariables: { exclude: ["--green"] } },
  ).stylesheet();
  const rule = result.s?.[0]?.[1][0];
  expect(rule?.v).toContainEqual(["green", "green"]);
  expect(rule?.d).toContainEqual({ color: "#f00" });
  expect(rule?.v?.some(([name]) => name === "red")).toBe(false);
});

test("preserves excluded CSS variables when passed a frozen readonly exclude array", () => {
  const preserved = Object.freeze(["--brand"] as const);
  const result = compile(
    `.test { --brand: green; --red: red; color: var(--red); background-color: var(--brand); }`,
    { inlineVariables: { exclude: preserved } },
  ).stylesheet();
  const rule = result.s?.[0]?.[1][0];
  expect(rule?.v).toContainEqual(["brand", "green"]);
  expect(rule?.d).toContainEqual({ color: "#f00" });
  expect(rule?.d).toContainEqual([
    [{}, "var", "brand", 1],
    "backgroundColor",
    1,
  ]);
  expect(rule?.v?.some(([name]) => name === "red")).toBe(false);
});

test("multiple rules with same selector", () => {
  const compiled = compile(`
.redOrGreen:hover { 
  color: green; 
} 
  
.redOrGreen { 
  color: red; 
}
`);

  expect(compiled.stylesheet()).toStrictEqual({
    s: [
      [
        "redOrGreen",
        [
          {
            d: [
              {
                color: "#f00",
              },
            ],
            s: [2, 1],
            v: [["__rn-css-color", "#f00"]],
          },
          {
            d: [
              {
                color: "#008000",
              },
            ],
            p: {
              h: 1,
            },
            s: [1, 2],
            v: [["__rn-css-color", "#008000"]],
          },
        ],
      ],
    ],
  });
});

test("transitions retain duration, property, timing, and the animated rule marker", () => {
  const rule = compile(
    `.test { color: red; transition: color 1s linear; }`,
  ).stylesheet().s?.[0]?.[1][0];
  expect(rule?.a).toBe(true);
  expect(rule?.d).toContainEqual({
    color: "#f00",
    transitionProperty: ["color"],
    transitionDuration: [1000],
    transitionDelay: [0],
    transitionTimingFunction: "linear",
  });
});

test("animations preserve named keyframes and their timing contract", () => {
  const result = compile(
    `.test { animation: spin 1s linear infinite; } @keyframes spin { to { transform: rotate(360deg); } }`,
  ).stylesheet();
  const rule = result.s?.[0]?.[1][0];
  expect(rule?.a).toBe(true);
  expect(rule?.d).toContainEqual(
    expect.objectContaining({
      animationDuration: [1000],
      animationIterationCount: ["infinite"],
      animationTimingFunction: "linear",
    }),
  );
  expect(rule?.d).toContainEqual([
    [[{}, "animationName", ["spin"], 1]],
    "animationName",
    1,
  ]);
  expect(result.k).toEqual([
    [
      "spin",
      [["to", [[[{}, "transform", [[{}, "rotate", "360deg"]]], "transform"]]]],
    ],
  ]);
});

test.each([
  "animation: var(--v)",
  "animation-delay: var(--v)",
  "animation-direction: var(--v)",
  "animation-duration: var(--v)",
  "animation-fill-mode: var(--v)",
  "animation-iteration-count: var(--v)",
  "animation-name: var(--v)",
  "animation-play-state: var(--v)",
  "animation-timing-function: var(--v)",
  "animation-timing-function: cubic-bezier(0.25, 0.5, 0.75, 1)",
  "animation-timing-function: steps(4)",
  "transition: var(--v)",
  "transition-delay: var(--v)",
  "transition-duration: var(--v)",
  "transition-duration: var(--v) !important",
  "transition-property: var(--v)",
  "transition-timing-function: var(--v)",
  "transition-timing-function: cubic-bezier(0.25, 0.5, 0.75, 1)",
  "transition-timing-function: steps(4)",
  "transition-behavior: allow-discrete",
  "transition-behavior: var(--v)",
])("a rule writing %s carries the animated rule marker", (declaration) => {
  const rule = compile(`.test { ${declaration}; }`).stylesheet().s?.[0]?.[1][0];
  expect(rule?.a).toBe(true);
});

test("a rule writing no animation or transition carries no animated rule marker", () => {
  const { s } = compile(`.test { width: var(--v); }`).stylesheet();
  expect(s?.[0]?.[1][0]?.a).toBeUndefined();
});

// css-variables-1 §2.1: a custom property's value is its tokens, its commas among them
test.each([
  ["blue, green", [["blue"], ["green"]]],
  ["blue ,green", [["blue"], ["green"]]],
  ["blue/**/, green", [["blue"], ["green"]]],
  ["blue green", ["blue", "green"]],
  [
    "1px 2px #000, 3px 4px #fff",
    [
      [1, 2, "#000"],
      [3, 4, "#fff"],
    ],
  ],
  ["1px 2px #000 3px 4px #fff", [1, 2, "#000", 3, 4, "#fff"]],
])("--test: %s keeps its separator", (value, expected) => {
  const compiled = compile(`:root { --test: ${value}; }`, {
    inlineVariables: false,
  });

  expect(compiled.stylesheet()).toStrictEqual({
    vr: [["test", [[expected]]]],
  });
});

test.each([
  ["var(--a), var(--b)", [[[{}, "var", "a", 1]], [[{}, "var", "b", 1]]]],
  [
    "var(--a) var(--b)",
    [
      [{}, "var", "a", 1],
      [{}, "var", "b", 1],
    ],
  ],
])("box-shadow: %s keeps its separator", (value, expected) => {
  const compiled = compile(`.my-class { box-shadow: ${value}; }`);

  expect(compiled.stylesheet().s?.[0]?.[1][0]?.d).toStrictEqual([
    [[{}, "boxShadow", expected, 1], "boxShadow", 1],
  ]);
});

test("light-dark()", () => {
  const compiled = compile(`
.my-class {
  background-color: light-dark(#333b3c, #efefec);
}`);

  expect(compiled.stylesheet()).toStrictEqual({
    s: [
      [
        "my-class",
        [
          {
            d: [
              {
                backgroundColor: "#333b3c",
              },
            ],
            s: [1, 1],
          },
          {
            d: [
              {
                backgroundColor: "#efefec",
              },
            ],
            m: [["=", "prefers-color-scheme", "dark"]],
            s: [1, 1],
          },
        ],
      ],
    ],
  });
});

test("media query nested in rules", () => {
  const compiled = compile(`
.my-class {
  color: red;
  @media (min-width: 600px) {
    color: blue;

    @media (min-width: 400px) {
      background-color: green;
    }
  }

  @media (min-width: 100px) {
    background-color: yellow;

  }
}`);

  expect(compiled.stylesheet()).toStrictEqual({
    s: [
      [
        "my-class",
        [
          {
            d: [{ color: "#f00" }],
            s: [1, 1],
            v: [["__rn-css-color", "#f00"]],
          },
          {
            d: [
              {
                color: "#00f",
              },
            ],
            m: [[">=", "width", 600]],
            s: [2, 1],
            v: [["__rn-css-color", "#00f"]],
          },
          {
            d: [{ backgroundColor: "#008000" }],
            m: [
              [">=", "width", 600],
              [">=", "width", 400],
            ],
            s: [3, 1],
          },
          {
            d: [{ backgroundColor: "#ff0" }],
            m: [[">=", "width", 100]],
            s: [4, 1],
          },
        ],
      ],
    ],
  });
});

test.each([
  ["@media", "@media (min-width: 0px) { color: blue; }"],
  ["@container", "@container (min-width: 0px) { color: blue; }"],
  ["&:hover", "&:hover { color: blue; }"],
])(
  "a %s rule nested in a descendant selector applies to that selector's subject",
  (_kind, nested) => {
    const stylesheet = compile(
      `.group .x { color: red; ${nested} }`,
    ).stylesheet();
    const rules = (name: string) =>
      stylesheet.s?.find(([className]) => className === name)?.[1] ?? [];

    expect(rules("x").map((rule) => rule.d)).toStrictEqual([
      [{ color: "#f00" }],
      [{ color: "#00f" }],
    ]);
    for (const rule of rules("x")) {
      expect(rule.cq).toContainEqual({ n: "g:group" });
    }
    expect(rules("x").flatMap((rule) => rule.c ?? [])).toStrictEqual([]);
    expect(rules("group").flatMap((rule) => rule.d ?? [])).toStrictEqual([]);
  },
);

test("container queries", () => {
  const compiled = compile(`
  @container (width > 400px) {
    .child {
      color: blue;
    }
  }`);

  expect(compiled.stylesheet()).toStrictEqual({
    s: [
      [
        "child",
        [
          {
            cq: [{ m: [">", "width", 400] }],
            d: [{ color: "#00f" }],
            s: [2, 1],
            v: [["__rn-css-color", "#00f"]],
          },
        ],
      ],
    ],
  });
});

test("warnings", () => {
  const compiled = compile(`
.my-class {
    invalid-property: red;
    z-index: auto; 
    color: random();
}`);

  expect(compiled.stylesheet()).toStrictEqual({});

  expect(compiled.warnings()).toStrictEqual({
    properties: ["invalid-property"],
    values: {
      "z-index": ["auto"],
      "color": ["random()"],
    },
  });
});

test("a transform value the compiler cannot convert is ignored, with a warning", () => {
  const compiled = compile(`
.my-class {
    transform: translate(10px, 1cap);
    rotate: 1grad;
    scale: 2;
}
.alone {
    translate: calc(1em + 5px) 5px;
}`);

  expect(compiled.stylesheet()).toStrictEqual({
    s: [
      [
        "my-class",
        [
          {
            d: [
              [
                [
                  [{}, "scaleX", 2],
                  [{}, "scaleY", 2],
                ],
                "scale",
              ],
            ],
            s: [1, 1],
          },
        ],
      ],
    ],
  });

  expect(compiled.warnings()).toStrictEqual({
    values: {
      transform: ["1cap"],
      translate: ["calc()"],
      rotate: ["1 grad"],
    },
  });
});

test("simplifies rem", () => {
  const compiled = compile(`.test {
    border-width: calc(10rem + 2px);
  }`);

  expect(compiled.stylesheet()).toStrictEqual({
    s: [
      [
        "test",
        [
          {
            d: [
              {
                borderWidth: 142,
              },
            ],
            s: [1, 1],
          },
        ],
      ],
    ],
  });
});
