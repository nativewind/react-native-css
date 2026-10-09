import { fireEvent, screen } from "@testing-library/react-native";
import type { StyleRule } from "react-native-css/compiler";
import { Switch, TextInput, View } from "react-native-css/components";
import {
  Specificity,
  specificityCompareFn,
} from "react-native-css/utilities/specificity";

import { render } from "./_tailwind";

const testID = "component";

test("hover", async () => {
  await render(<TextInput testID={testID} className="hover:text-white" />);

  const component = screen.getByTestId(testID);

  expect(component).not.toHaveStyle({ color: "#fff" });

  fireEvent(component, "hoverIn");
  expect(component).toHaveStyle({ color: "#fff" });

  fireEvent(component, "hoverOut");
  expect(component).not.toHaveStyle({ color: "#fff" });
});

test("focus", async () => {
  await render(<TextInput testID={testID} className="focus:text-white" />);

  const component = screen.getByTestId(testID);

  expect(component).not.toHaveStyle({ color: "#fff" });

  fireEvent(component, "focus");
  expect(component).toHaveStyle({ color: "#fff" });

  fireEvent(component, "blur");
  expect(component).not.toHaveStyle({ color: "#fff" });
});

test("active", async () => {
  await render(<TextInput testID={testID} className="active:text-white" />);

  const component = screen.getByTestId(testID);

  expect(component).not.toHaveStyle({ color: "#fff" });

  fireEvent(component, "pressIn");
  expect(component).toHaveStyle({ color: "#fff" });

  fireEvent(component, "pressOut");
  expect(component).not.toHaveStyle({ color: "#fff" });
});

test("mixed", async () => {
  await render(
    <TextInput testID={testID} className="active:hover:focus:text-white" />,
  );

  const component = screen.getByTestId(testID);
  expect(component).not.toHaveStyle({ color: "#fff" });

  fireEvent(component, "pressIn");
  expect(component).not.toHaveStyle({ color: "#fff" });

  fireEvent(component, "hoverIn");
  expect(component).not.toHaveStyle({ color: "#fff" });

  fireEvent(component, "focus");
  expect(component).toHaveStyle({ color: "#fff" });
});

// selectionColor is the band behind the selected text, which CSS styles with background-color
test("selection", async () => {
  await render(<TextInput testID={testID} className="selection:bg-black" />);

  const component = screen.getByTestId(testID);
  expect(component.props).toEqual({
    testID,
    selectionColor: "#000",
    children: undefined,
    style: {},
  });
});

test("selection: the selected text color does not reach the element", async () => {
  const { warnings } = await render(
    <TextInput testID={testID} className="selection:text-black" />,
  );

  expect(screen.getByTestId(testID).props).toEqual({
    testID,
    children: undefined,
  });

  expect(warnings()).toStrictEqual({
    values: { "::selection": ["color"] },
  });
});

test.each([
  [
    "its own custom property",
    "selection:[--brand:#123456] selection:bg-(--brand)",
  ],
  ["the element's custom property", "[--brand:#123456] selection:bg-(--brand)"],
  [
    "its own color as currentcolor",
    "selection:text-[#123456] selection:bg-current",
  ],
  [
    "the element's color as currentcolor",
    "text-[#123456] selection:bg-current",
  ],
])("selection: reads %s", async (_name, className) => {
  await render(<TextInput testID={testID} className={className} />);

  expect(screen.getByTestId(testID).props.selectionColor).toBe("#123456");
});

test("ltr:", async () => {
  await render(<View testID={testID} className="ltr:text-black" />);

  const component = screen.getByTestId(testID);
  expect(component).toHaveStyle({
    color: "#000",
  });
});

test("placeholder", async () => {
  await render(
    <TextInput testID={testID} className="placeholder:text-black" />,
  );

  const component = screen.getByTestId(testID);
  expect(component.props).toEqual({
    testID,
    placeholderTextColor: "#000",
    children: undefined,
    style: {},
  });
});

test.each(["placeholder", "selection"])(
  "a %s: utility still sorts after its element utility once the sheet is serialised",
  async (variant) => {
    const { stylesheet } = await render(
      <TextInput
        testID={testID}
        className={`text-red-500 ${variant}:text-blue-500`}
      />,
    );

    const rules = (stylesheet().s ?? []).flatMap(([, ruleSet]) => ruleSet);
    const pseudoElementCounts = (sorted: StyleRule[]) =>
      sorted.map((rule) => rule.s[Specificity.PseudoElements] ?? 0);

    expect(pseudoElementCounts([...rules].sort(specificityCompareFn))).toEqual([
      0, 1,
    ]);

    // Metro injects the sheet as JSON, which writes each specificity hole as `null`.
    const transported = JSON.parse(JSON.stringify(rules)) as StyleRule[];

    for (const order of [transported, [...transported].reverse()]) {
      expect(
        pseudoElementCounts([...order].sort(specificityCompareFn)),
      ).toEqual([0, 1]);
    }
  },
);

// A pseudo-element rule ranks equal to both of its neighbours on main, so the sort cannot move them past it
test.each(["placeholder:text-gray-400", "selection:text-blue-200"])(
  "a pressed background outranks the resting one with %s between them once the sheet is serialised",
  async (pseudoElementUtility) => {
    const className = `active:bg-gray-100 ${pseudoElementUtility} bg-white`;
    const { stylesheet } = await render(
      <TextInput testID={testID} className={className} />,
    );
    const ruleSets = new Map(stylesheet().s ?? []);

    // Metro injects the sheet as JSON, which writes each specificity hole as `null`.
    const transported = className
      .split(" ")
      .flatMap((name) =>
        (
          JSON.parse(JSON.stringify(ruleSets.get(name) ?? [])) as StyleRule[]
        ).map((rule) => ({ name, rule })),
      );

    const cascade = [...transported]
      .sort((a, b) => specificityCompareFn(a.rule, b.rule))
      .map(({ name }) => name);

    expect(cascade.indexOf("bg-white")).toBeLessThan(
      cascade.indexOf("active:bg-gray-100"),
    );
  },
);

test("disabled", async () => {
  const { rerender } = await render(
    <Switch testID={testID} className="disabled:bg-black" />,
  );

  const component = screen.getByTestId(testID);
  expect(component.props).toEqual(
    expect.objectContaining({
      testID,
      style: {
        alignSelf: "flex-start",
      },
    }),
  );

  rerender(<Switch testID={testID} disabled className="disabled:bg-black" />);

  expect(component.props).toEqual(
    expect.objectContaining({
      testID,
      style: [
        {
          alignSelf: "flex-start",
        },
        {
          backgroundColor: "#000",
        },
      ],
    }),
  );

  rerender(
    <Switch testID={testID} disabled={false} className="disabled:bg-black" />,
  );

  expect(component.props).toEqual(
    expect.objectContaining({
      testID,
      style: {
        alignSelf: "flex-start",
      },
    }),
  );
});
