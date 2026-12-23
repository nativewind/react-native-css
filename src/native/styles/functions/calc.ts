import type { StyleFunctionResolver } from "../resolve";
import { dimensionReads, isCssTime, TimeSymbol } from "../units";

interface Value {
  value: number;
  isPercent: boolean;
  /**
   * The dimension of a value that has one (css-values-4 §10.9 types). An <angle>
   * is held in degrees; a <time> reaches calc() only inside the animation shorthand,
   * and a "px" only inside line-height
   */
  unit: "deg" | "px" | "time" | undefined;
}

const precedence: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2 };

export const calc: StyleFunctionResolver = (resolveValue, func) => {
  const readsBefore = dimensionReads;
  const tokens = resolveValue(func[2]);

  if (!Array.isArray(tokens)) {
    return tokens;
  }

  // --- Step 1: Convert to RPN (Shunting-Yard) ---
  const output: (string | Value)[] = [];
  const ops: string[] = [];

  for (const t of tokens) {
    if (typeof t === "number") {
      output.push({ value: round(t), isPercent: false, unit: undefined });
    } else if (typeof t === "string") {
      if (t.endsWith("%")) {
        const num = parseFloat(t.slice(0, -1));
        if (Number.isNaN(num)) return undefined;
        output.push({
          value: round(num / 100),
          isPercent: true,
          unit: undefined,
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
          unit: "px",
        });
      } else {
        const degrees = toDegrees(t);
        if (degrees === undefined) return undefined; // invalid token
        // A length or a time is a plain number by now, and neither combines with an <angle>
        if (dimensionReads !== readsBefore) return undefined;
        output.push({ value: degrees, isPercent: false, unit: "deg" });
      }
    } else if (isCssTime(t)) {
      output.push({
        value: round(t[TimeSymbol]),
        isPercent: false,
        unit: "time",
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

      const res: Value = { value: 0, isPercent: false, unit: undefined };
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
          if (a.unit && b.unit) return undefined; // <time>² is no <time>, nor <angle>² an <angle>
          res.isPercent = a.isPercent || b.isPercent;
          res.unit = a.unit ?? b.unit;
          res.value = round(a.value * b.value);
          break;
        }
        case "/": {
          if (b.value === 0) return undefined;
          if (b.unit && a.unit !== b.unit) return undefined; // <number> / <time>, <angle> / <time>
          // <angle> / <angle> is a <number>, but React Native throws on one in rotate() or skewX()
          if (b.unit === "deg") return undefined;
          // <time> / <number> is a <time>, and <time> / <time> a <number>
          res.unit = b.unit ? undefined : a.unit;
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
  if (final.unit === "deg") {
    return `${round(final.value)}deg`;
  }
  if (final.unit === "px") {
    return `${final.value}px`;
  }
  return final.unit === "time" ? { [TimeSymbol]: final.value } : final.value;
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
