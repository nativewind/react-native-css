import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

test.each([
  ["aspect-ratio: 16 / 9; aspect-ratio: auto", { aspectRatio: undefined }],
  [
    "aspect-ratio: 16 / 9; aspect-ratio: auto; aspect-ratio: 4 / 3",
    { aspectRatio: "4/3" },
  ],
  [
    "opacity: 0.4; aspect-ratio: auto; aspect-ratio: 4 / 3",
    { opacity: 0.4, aspectRatio: "4/3" },
  ],
  ["aspect-ratio: auto 4 / 3", { aspectRatio: "4/3" }],
])("%s", (declarations, style) => {
  registerCSS(`.my-class { ${declarations} }`);

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual(style);
});
