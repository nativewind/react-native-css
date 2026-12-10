/* eslint-disable @typescript-eslint/no-deprecated */
import { vars } from "../../web/api";

// The provider hands its values to react-dom, which already writes an array as
// a comma-separated list and leaves undefined unset; vars() serialises itself.

test("an array is a comma-separated CSS list", () => {
  expect(vars({ "--font-stack": ["Inter", "Helvetica"] })).toEqual({
    "--font-stack": "Inter,Helvetica",
  });
});

test("undefined leaves the property unset", () => {
  const result = vars({ "--set": "red", "--unset": undefined });

  expect(result).toStrictEqual({ "--set": "red" });
  expect("--unset" in result).toBe(false);
});

test("a number serialises to its token form", () => {
  expect(vars({ "--number": 1 })).toStrictEqual({ "--number": "1" });
});
