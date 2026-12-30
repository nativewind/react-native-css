import type { ComponentType } from "react";
import { ScrollView as RNScrollView } from "react-native";

import { screen } from "@testing-library/react-native";
import { ScrollView } from "react-native-css/components/ScrollView";

import { render } from "./_tailwind";

test.each([
  [
    "translate-x-2",
    "translate-y-4",
    { transform: [{ translateX: 0 }, { translateY: 14 }] },
  ],
  ["ring-2", "shadow-md", { boxShadow: [{ offsetY: 4 }, { offsetY: 2 }] }],
])(
  "the content container of %s doesn't see its variables with %s",
  async (className, contentClassName, expected) => {
    await render(
      <ScrollView
        className={className}
        contentContainerClassName={contentClassName}
      />,
      { sourceInline: [className, contentClassName] },
    );

    const { props } = screen.UNSAFE_getByType(
      RNScrollView as ComponentType<object>,
    );
    expect(props).toMatchObject({ contentContainerStyle: expected });
  },
);
