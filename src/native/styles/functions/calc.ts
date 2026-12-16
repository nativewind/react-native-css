import type { StyleFunctionResolver } from "../resolve";
import { isCssTime, TimeSymbol } from "../units";

interface Value {
  value: number;
  isPercent: boolean;
  /** A <time> (css-values-4 §10.9 types); reaches calc() only inside the animation shorthand */
  isTime: boolean;
}

const precedence: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2 };

export const calc: StyleFunctionResolver = (resolveValue, func) => {
  const tokens = resolveValue(func[2]);

  if (!Array.isArray(tokens)) {
    return tokens;
  }

  // --- Step 1: Convert to RPN (Shunting-Yard) ---
  const output: (string | Value)[] = [];
  const ops: string[] = [];

  for (const t of tokens) {
    if (typeof t === "number") {
      output.push({ value: round(t), isPercent: false, isTime: false });
    } else if (typeof t === "string") {
      if (t.endsWith("%")) {
        const num = parseFloat(t.slice(0, -1));
        if (Number.isNaN(num)) return undefined;
        output.push({
          value: round(num / 100),
          isPercent: true,
          isTime: false,
        });
      } else if (t === "+" || t === "-" || t === "*" || t === "/") {
        while (
          ops.length &&
          (ops[ops.length - 1] === "+" ||
            ops[ops.length - 1] === "-" ||
            ops[ops.length - 1] === "*" ||
            ops[ops.length - 1] === "/") &&
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
          (precedence[ops[ops.length - 1]!] ?? 0) >= (precedence[t] ?? 0)
        ) {
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
          output.push(ops.pop()!);
        }
        ops.push(t);
      } else if (t === "(") {
        ops.push(t);
      } else if (t === ")") {
        while (ops.length && ops[ops.length - 1] !== "(") {
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
          output.push(ops.pop()!);
        }
        if (ops.pop() !== "(") return undefined; // mismatched parens
      } else {
        return undefined; // invalid token
      }
    } else if (isCssTime(t)) {
      output.push({
        value: round(t[TimeSymbol]),
        isPercent: false,
        isTime: true,
      });
    } else {
      return undefined;
    }
  }
  while (ops.length) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const op = ops.pop()!;
    if (op === "(" || op === ")") return undefined;
    output.push(op);
  }

  // --- Step 2: Evaluate RPN ---
  const stack: Value[] = [];
  for (const t of output) {
    if (typeof t !== "string") {
      stack.push(t);
    } else {
      const b = stack.pop();
      const a = stack.pop();
      if (!a || !b) return undefined;

      const res: Value = { value: 0, isPercent: false, isTime: false };
      // A <time> combines only with a <number>: no percentages, no <time> * <time>
      if ((a.isTime || b.isTime) && (a.isPercent || b.isPercent)) {
        return undefined;
      }

      switch (t) {
        case "+":
        case "-": {
          if (a.isPercent !== b.isPercent) return undefined; // cannot mix
          if (a.isTime !== b.isTime) return undefined; // <time> + <number>
          res.isPercent = a.isPercent;
          res.isTime = a.isTime;
          res.value =
            t === "+" ? round(a.value + b.value) : round(a.value - b.value);
          break;
        }
        case "*": {
          if (a.isPercent && b.isPercent) return undefined; // ambiguous
          if (a.isTime && b.isTime) return undefined; // <time>² is no <time>
          res.isPercent = a.isPercent || b.isPercent;
          res.isTime = a.isTime || b.isTime;
          res.value = round(a.value * b.value);
          break;
        }
        case "/": {
          if (b.value === 0) return undefined;
          if (b.isTime && !a.isTime) return undefined; // <number> / <time>
          // <time> / <number> is a <time>, and <time> / <time> a <number>
          res.isTime = a.isTime && !b.isTime;
          if (a.isPercent && b.isPercent) {
            // % / % → plain number ratio
            res.isPercent = false;
            res.value = round(a.value / b.value);
          } else {
            res.isPercent = a.isPercent || b.isPercent;
            res.value = round(a.value / b.value);
          }
          break;
        }
      }
      stack.push(res);
    }
  }

  if (stack.length !== 1) return undefined;

  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const final = stack[0]!;
  if (final.isPercent) {
    return `${final.value * 100}%`;
  }
  return final.isTime ? { [TimeSymbol]: final.value } : final.value;
};

function round(number: number) {
  return Math.round((number + Number.EPSILON) * 10000) / 10000;
}
