import { compile } from "../../compiler/compiler";
import { getClassNameSelectors } from "../../compiler/selector-builder";

test("empty", () => {
  expect(getClassNameSelectors([])).toStrictEqual([]);
});

test(".my-class { &:is(:where(.my-parent, .my-second-parent):hover *) {} }", () => {
  const result = getClassNameSelectors([
    [
      {
        type: "class",
        name: "my-class",
      },
      {
        type: "nesting",
      },
      {
        type: "pseudo-class",
        kind: "is",
        selectors: [
          [
            {
              type: "pseudo-class",
              kind: "where",
              selectors: [
                [
                  {
                    type: "class",
                    name: "my-parent",
                  },
                ],

                [
                  {
                    type: "class",
                    name: "my-second-parent",
                  },
                ],
              ],
            },
            {
              type: "pseudo-class",
              kind: "hover",
            },
            {
              type: "combinator",
              value: "descendant",
            },
            {
              type: "universal",
            },
          ],
        ],
      },
    ],
  ]);

  expect(result).toStrictEqual([
    {
      className: "my-class",
      containerQuery: [
        {
          n: "g:my-parent",
          p: {
            h: 1,
          },
        },
      ],
      specificity: [0, 2],
      type: "className",
    },
    {
      className: "my-class",
      containerQuery: [
        {
          n: "g:my-second-parent",
          p: {
            h: 1,
          },
        },
      ],
      specificity: [0, 2],
      type: "className",
    },
  ]);
});

test(".group-[.test]:text-white { &:is(:where(.group):is(.test) *) {}", () => {
  const result = getClassNameSelectors([
    [
      {
        type: "class",
        name: "group-[.test]:text-white",
      },
      {
        type: "nesting",
      },
      {
        type: "pseudo-class",
        kind: "is",
        selectors: [
          [
            {
              type: "pseudo-class",
              kind: "where",
              selectors: [
                [
                  {
                    type: "class",
                    name: "group",
                  },
                ],
              ],
            },
            {
              type: "pseudo-class",
              kind: "is",
              selectors: [
                [
                  {
                    type: "class",
                    name: "test",
                  },
                ],
              ],
            },
            {
              type: "combinator",
              value: "descendant",
            },
            {
              type: "universal",
            },
          ],
        ],
      },
    ],
  ]);

  expect(result).toStrictEqual([
    {
      className: "group-[.test]:text-white",
      containerQuery: [
        {
          n: "g:group test",
        },
      ],
      specificity: [0, 3],
      type: "className",
    },
  ]);
});

const order = expect.any(Number) as number;

// The selectors Tailwind 4.3.5 writes for `group-*`, with the styled class inside `:is()`
test.each([
  [
    ":is(:where(.group):hover .x)",
    { s: [order, 2], cq: [{ n: "g:group", p: { h: 1 } }] },
  ],
  [
    String.raw`:is(:where(.group\/item):active .x)`,
    { s: [order, 2], cq: [{ n: "g:group/item", p: { a: 1 } }] },
  ],
  [
    ':is(:where(.group)[data-on="y"] .x)',
    { s: [order, 3], cq: [{ n: "g:group", a: [["d", "on", "=", "y"]] }] },
  ],
  [
    ":is(:where(.group):is(.open) .x)",
    { s: [order, 3], cq: [{ n: "g:group open" }] },
  ],
  [
    ":is(:where(.group):hover .x):active",
    { s: [order, 3], cq: [{ n: "g:group", p: { h: 1 } }], p: { a: 1 } },
  ],
  [
    String.raw`:is(:where(.group\/item):active :is(:where(.group):hover .x))`,
    {
      s: [order, 3],
      cq: [
        { n: "g:group", p: { h: 1 } },
        { n: "g:group/item", p: { a: 1 } },
      ],
    },
  ],
])("%s", (selector, expected) => {
  const rules = compile(`${selector} { text-decoration-line: underline; }`)
    .stylesheet()
    .s?.find(([name]) => name === "x")?.[1];

  expect(rules).toStrictEqual([
    { d: [{ textDecorationLine: "underline" }], ...expected },
  ]);
});

test.each([":is(.a > .b)", ":is(.a ~ .b)", ":is(.a > .b .c)"])(
  "%s matches nothing",
  (selector) => {
    expect(
      compile(`${selector} { color: red; }`).stylesheet().s,
    ).toBeUndefined();
  },
);
