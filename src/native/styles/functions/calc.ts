import type { StyleFunctionResolver } from "../resolve";
import { isCssTime, TimeSymbol } from "../units";

interface Value {
  value: number;
  isPercent: boolean;
  /** The value's type (css-values-4 §10.9): the sum of its units, which multiplying adds and dividing subtracts. 0 is a <number> or a percentage */
  unit: number;
}

// Far enough apart that no real calc() turns one into another. An <angle> is held in degrees. Lengths and times are plain numbers unless the caller asks for their units, as line-height and the animation shorthand do
const DEG = 1;
const PX = 100;
const TIME = 10000;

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
      output.push({ value: round(t), isPercent: false, unit: 0 });
    } else if (typeof t === "string") {
      if (t.endsWith("%")) {
        const num = parseFloat(t.slice(0, -1));
        if (Number.isNaN(num)) return undefined;
        output.push({
          value: round(num / 100),
          isPercent: true,
          unit: 0,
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
      } else if (t.endsWith("px")) {
        output.push({
          value: round(parseFloat(t)),
          isPercent: false,
          unit: PX,
        });
      } else {
        const degrees = toDegrees(t);
        if (degrees === undefined) return undefined; // invalid token
        output.push({ value: degrees, isPercent: false, unit: DEG });
      }
    } else if (isCssTime(t)) {
      output.push({
        value: round(t[TimeSymbol]),
        isPercent: false,
        unit: TIME,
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

      const res: Value = { value: 0, isPercent: false, unit: 0 };
      // A dimension combines only with a <number> or its own kind: no percentages
      if ((a.unit || b.unit) && (a.isPercent || b.isPercent)) {
        return undefined;
      }

      switch (t) {
        case "+":
        case "-": {
          if (a.isPercent !== b.isPercent) return undefined; // cannot mix
          if (a.unit !== b.unit) return undefined; // <time> + <number>, <angle> + <time>
          res.isPercent = a.isPercent;
          res.unit = a.unit;
          res.value =
            t === "+" ? round(a.value + b.value) : round(a.value - b.value);
          break;
        }
        case "*": {
          if (a.isPercent && b.isPercent) return undefined; // ambiguous
          res.isPercent = a.isPercent || b.isPercent;
          res.unit = a.unit + b.unit;
          res.value = round(a.value * b.value);
          break;
        }
        case "/": {
          if (b.value === 0) return undefined;
          // <angle> / <angle> is a <number>, but React Native throws on one in rotate() or skewX()
          if (b.unit === DEG) return undefined;
          res.unit = a.unit - b.unit;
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
  if (final.unit === DEG) {
    return `${round(final.value)}deg`;
  }
  if (final.unit === PX) {
    return `${final.value}px`;
  }
  if (final.unit === TIME) {
    return { [TimeSymbol]: final.value };
  }
  return final.unit === 0 ? final.value : undefined; // <time>² is no value
};

// The compiler writes an <angle> as a string, "6deg" or "0.1rad"
function toDegrees(token: string): number | undefined {
  const unit = token.slice(-3);
  if (token.length === 3 || (unit !== "deg" && unit !== "rad")) return;

  // Number() rejects the "g" that "10grad" leaves here
  const value = Number(token.slice(0, -3));
  if (Number.isNaN(value)) return;

  return unit === "deg" ? value : (value * 180) / Math.PI;
}

function round(number: number) {
  return Math.round((number + Number.EPSILON) * 10000) / 10000;
}
