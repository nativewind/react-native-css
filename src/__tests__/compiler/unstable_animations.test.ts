import { compile } from "react-native-css/compiler";

test("test compiler", () => {
  const compiled = compile(
    `
    .test { 
      animation: slide-in 1s;
    }
      
    @keyframes slide-in {
      from {
        margin-left: 100%;
      }

      to {
        margin-left: 0%;
      }
    }
  `,
  );

  expect(compiled.stylesheet()).toStrictEqual({
    k: [
      [
        "slide-in",
        [
          [
            "from",
            [
              {
                marginLeft: "100%",
              },
            ],
          ],
          [
            "to",
            [
              {
                marginLeft: "0%",
              },
            ],
          ],
        ],
      ],
    ],
    s: [
      [
        "test",
        [
          {
            a: true,
            d: [
              [[[{}, "animationName", ["slide-in"], 1]], "animationName", 1],
              {
                animationDelay: [0],
                animationDirection: ["normal"],
                animationDuration: [1000],
                animationFillMode: ["none"],
                animationIterationCount: [1],
                animationPlayState: ["running"],
                animationTimingFunction: "ease",
              },
            ],
            dv: 1,
            s: [1, 1],
          },
        ],
      ],
    ],
  });
});

// The runtime only gives an element its inherited variables if a rule is marked as reading some
test.each([
  ["animation: grow 1s", 1],
  ["animation-name: grow", 1],
  ["animation-name: none, grow", 1],
  ["animation: none", undefined],
  ["animation-name: none", undefined],
  ["animation: 1s", undefined],
  ["animation-duration: 1s", undefined],
  ["transition: opacity 1s", undefined],
])(
  "only a rule with keyframes is marked as reading variables: %s",
  (css, dv) => {
    const rule = compile(`.a { ${css}; }`).stylesheet().s?.[0]?.[1][0];

    expect(rule?.d).toBeDefined();
    expect(rule?.dv).toBe(dv);
  },
);

test("a shorthand left to the runtime is marked as reading variables", () => {
  // lightningcss can't parse linear()
  const rule = compile(`.a { animation: grow 1s linear(0, 1); }`).stylesheet()
    .s?.[0]?.[1][0];

  expect(rule?.d).toStrictEqual([
    [[{}, "animation", expect.arrayContaining(["grow"])], "animation", 1],
  ]);
  expect(rule?.dv).toBe(1);
});
