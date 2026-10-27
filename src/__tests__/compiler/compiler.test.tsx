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
  ]);
  expect(result.k).toEqual([
    [
      "spin",
      [["to", [[[{}, "transform", [[{}, "rotate", "360deg"]]], "transform"]]]],
    ],
  ]);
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

const reduce = ["=", "prefers-reduced-motion", "reduce"];
const noPreference = ["=", "prefers-reduced-motion", "no-preference"];
const dark = ["=", "prefers-color-scheme", "dark"];

test.each([
  ["(prefers-reduced-motion: reduce)", reduce],
  ["(prefers-reduced-motion: no-preference)", noPreference],
  ["(prefers-reduced-motion)", ["!!", "prefers-reduced-motion"]],
  ["not (prefers-reduced-motion)", ["!", ["!!", "prefers-reduced-motion"]]],
  ["not (prefers-reduced-motion: reduce)", ["!", reduce]],
  ["not (prefers-reduced-motion: no-preference)", ["!", noPreference]],
  ["not all and (prefers-reduced-motion: reduce)", ["!", reduce]],
  ["(PREFERS-REDUCED-MOTION: reduce)", reduce],
  ["( prefers-reduced-motion : reduce )", reduce],
  ["(prefers-reduced-motion:/* a comment */reduce)", reduce],
  ["((prefers-reduced-motion: reduce))", reduce],
  ["screen and (prefers-reduced-motion: reduce)", reduce],
  ["only screen and (prefers-reduced-motion: reduce)", reduce],
  ["all and (prefers-reduced-motion: reduce)", reduce],
  ["not screen and (prefers-reduced-motion: reduce)", ["!", reduce]],
  ["(prefers-reduced-motion: reduce), print", reduce],
  [
    "(prefers-reduced-motion: reduce) and (min-width: 1px)",
    ["&", [reduce, [">=", "width", 1]]],
  ],
  [
    "(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)",
    ["&", [reduce, dark]],
  ],
  [
    "(prefers-reduced-motion: reduce) or (prefers-color-scheme: dark)",
    ["|", [reduce, dark]],
  ],
  [
    "not ((prefers-reduced-motion: reduce) and (prefers-color-scheme: dark))",
    ["!", ["&", [reduce, dark]]],
  ],
  [
    "(prefers-reduced-motion: reduce) and (not (prefers-color-scheme: dark))",
    ["&", [reduce, ["!", dark]]],
  ],
  [
    "(prefers-reduced-motion: no-preference) and (prefers-reduced-motion: reduce)",
    ["&", [noPreference, reduce]],
  ],
  [
    "(prefers-reduced-motion: reduce) and (unknown-feature)",
    ["&", [reduce, ["!!", "unknown-feature"]]],
  ],
  [
    "(prefers-reduced-motion: reduce) or (unknown-feature)",
    ["|", [reduce, ["!!", "unknown-feature"]]],
  ],
])("@media %s compiles to its condition", (query, condition) => {
  expect(
    compile(`@media ${query} { .my-class { opacity: 0 } }`).stylesheet(),
  ).toStrictEqual({
    s: [["my-class", [{ s: [2, 1], m: [condition], d: [{ opacity: 0 }] }]]],
  });
});

test("@media (prefers-reduced-motion: reduce), (prefers-color-scheme: dark) compiles a rule for each query", () => {
  expect(
    compile(
      `@media (prefers-reduced-motion: reduce), (prefers-color-scheme: dark) { .my-class { opacity: 0 } }`,
    ).stylesheet(),
  ).toStrictEqual({
    s: [
      [
        "my-class",
        [
          { s: [2, 1], m: [reduce], d: [{ opacity: 0 }] },
          { s: [4, 1], m: [dark], d: [{ opacity: 0 }] },
        ],
      ],
    ],
  });
});

test("@media print and (prefers-reduced-motion: reduce) compiles to no rule", () => {
  expect(
    compile(
      `@media print and (prefers-reduced-motion: reduce) { .my-class { opacity: 0 } }`,
    ).stylesheet(),
  ).toStrictEqual({});
});

test("@media not print and (prefers-reduced-motion: reduce) compiles to a rule with no condition", () => {
  expect(
    compile(
      `@media not print and (prefers-reduced-motion: reduce) { .my-class { opacity: 0 } }`,
    ).stylesheet(),
  ).toStrictEqual({
    s: [["my-class", [{ s: [2, 1], d: [{ opacity: 0 }] }]]],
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
