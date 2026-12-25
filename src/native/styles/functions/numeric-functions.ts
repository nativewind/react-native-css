import type { StyleFunctionResolver } from "../resolve";
import { isCssTime, TimeSymbol } from "../units";

export const max: StyleFunctionResolver = (resolveValue, value) => {
  return compare(resolveValue(value[2]), (args) => Math.max(...args));
};

export const min: StyleFunctionResolver = (resolveValue, value) => {
  return compare(resolveValue(value[2]), (args) => Math.min(...args));
};

export const clamp: StyleFunctionResolver = (resolveValue, value) => {
  return compare(resolveValue(value[2]), ([minimum, preferred, maximum]) =>
    minimum === undefined || preferred === undefined || maximum === undefined
      ? undefined
      : Math.max(minimum, Math.min(preferred, maximum)),
  );
};

/** Inside line-height a length arrives as a "21px" string, and the result is one too. Everywhere else it's a number. A time compares only with other times */
function compare(
  args: unknown,
  pick: (numbers: number[]) => number | undefined,
) {
  if (!Array.isArray(args)) return;

  let isLength = false;
  let times = 0;
  const numbers: number[] = [];
  for (const arg of args as unknown[]) {
    if (typeof arg === "number") {
      numbers.push(arg);
    } else if (typeof arg === "string" && arg.endsWith("px")) {
      isLength = true;
      numbers.push(parseFloat(arg));
    } else if (isCssTime(arg)) {
      times++;
      numbers.push(arg[TimeSymbol]);
    } else {
      return;
    }
  }

  if (!numbers.length || (times && times !== numbers.length)) return;

  const result = pick(numbers);
  if (times && result !== undefined) return { [TimeSymbol]: result };
  return isLength && result !== undefined ? `${result}px` : result;
}
