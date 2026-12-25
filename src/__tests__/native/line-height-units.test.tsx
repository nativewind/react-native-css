import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { vars } from "react-native-css/runtime";

function styleFor(element = <View testID={testID} className="subject" />) {
  render(element);
  return screen.getByTestId(testID).props.style as Record<string, unknown>;
}

describe.each([undefined, false] as const)(
  "line-height from a variable, inlineVariables: %s",
  (inlineVariables) => {
    function lineHeightFor(css: string) {
      registerCSS(css, { inlineVariables });
      return styleFor().lineHeight;
    }

    test.each([
      ["a px length", `.subject { --a: 20px; line-height: var(--a) }`, 20],
      ["a rem length", `.subject { --a: 1.5rem; line-height: var(--a) }`, 21],
      ["an em length", `.subject { --a: 2em; line-height: var(--a) }`, 28],
      ["a vh length", `.subject { --a: 10vh; line-height: var(--a) }`, 133.4],
      ["a pt length", `.subject { --a: 15pt; line-height: var(--a) }`, 20],
      [
        "a length in :root",
        `:root { --a: 20px } .subject { line-height: var(--a) }`,
        20,
      ],
      [
        "a length in *",
        `* { --a: 20px } .subject { line-height: var(--a) }`,
        20,
      ],
      [
        "a length from a media query",
        `:root { --a: 1 } @media (width >= 1px) { :root { --a: 20px } } .subject { line-height: var(--a) }`,
        20,
      ],
      [
        "a length behind another variable",
        `:root { --a: var(--b); --b: 20px } .subject { line-height: var(--a) }`,
        20,
      ],
      ["a length fallback", `.subject { line-height: var(--a, 20px) }`, 20],
      [
        "a length fallback of a variable",
        `.subject { --a: var(--b, 20px); line-height: var(--a) }`,
        20,
      ],
      [
        "a length initial value",
        `@property --a { syntax: "<length>"; inherits: true; initial-value: 20px } .subject { line-height: var(--a) }`,
        20,
      ],
      [
        "a length times a number",
        `.subject { --a: 4px; line-height: calc(var(--a) * 5) }`,
        20,
      ],
      [
        "the larger of two lengths",
        `.subject { --a: 20px; line-height: max(var(--a), 1rem) }`,
        20,
      ],
      ["a number", `.subject { --a: 2; line-height: var(--a) }`, 28],
      [
        "a ratio of numbers",
        `.subject { --a: calc(3 / 2); line-height: var(--a) }`,
        21,
      ],
      [
        "a ratio of lengths",
        `.subject { --a: 21px; --b: 14px; line-height: calc(var(--a) / var(--b)) }`,
        21,
      ],
      [
        "a ratio of lengths in max()",
        `.subject { --a: 21px; --b: 14px; line-height: max(calc(var(--a) / var(--b)), 1) }`,
        21,
      ],
      [
        "a ratio of lengths in clamp()",
        `.subject { --a: 28px; --b: 14px; line-height: clamp(1, calc(var(--a) / var(--b)), 3) }`,
        28,
      ],
      [
        "a length plus a zero length",
        `.subject { --a: 20px; --b: 0px; line-height: calc(var(--a) + var(--b)) }`,
        20,
      ],
      [
        "a length plus a zero initial value",
        `@property --b { syntax: "<length>"; inherits: true; initial-value: 0px } .subject { --a: 20px; line-height: calc(var(--a) + var(--b)) }`,
        20,
      ],
      [
        "a length with decimals",
        `.subject { --a: 20.125px; line-height: var(--a) }`,
        20.125,
      ],
    ])("%s", (_name, css, expected) => {
      expect(lineHeightFor(css)).toBe(expected);
    });

    // The variable is first computed while the line height reads it, and its media query's rem has to stay a number
    test("a length behind a media query in rem, with a root font size that changes", () => {
      registerCSS(
        `:root { font-size: 16px; --a: 1 }
         @media (width >= 500px) { :root { font-size: 18px } }
         @media (width >= 20rem) { :root { --a: 20px } }
         .subject { line-height: var(--a); width: var(--a) }`,
        { inlineVariables },
      );

      expect(styleFor()).toStrictEqual({ lineHeight: 20, width: 20 });
    });

    test("a length another property read first", () => {
      registerCSS(
        `:root { --a: 20px } .subject { height: var(--a); width: var(--a); line-height: var(--a) }`,
        { inlineVariables },
      );

      expect(styleFor()).toStrictEqual({
        height: 20,
        width: 20,
        lineHeight: 20,
      });
    });

    test.each([
      ["20px", 20],
      // A number set from JavaScript stays a multiplier
      [2, 28],
    ])("vars() with %p", (value, expected) => {
      registerCSS(`.subject { line-height: var(--a) }`, { inlineVariables });

      expect(
        styleFor(
          <View style={vars({ a: value })}>
            <View testID={testID} className="subject" />
          </View>,
        ).lineHeight,
      ).toBe(expected);
    });
  },
);

test("a number fallback for an invalid length is still a multiplier", () => {
  registerCSS(
    `.subject { --a: calc(20px + var(--missing)); line-height: max(var(--a, 2), 1) }`,
    { inlineVariables: false },
  );

  expect(styleFor().lineHeight).toBe(28);
});
