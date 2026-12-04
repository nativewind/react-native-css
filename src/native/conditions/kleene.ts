// Kleene three-valued logic, which MQ5 §3.1 gives a condition holding a term the runtime cannot decide; undefined is unknown
export function negate(value: boolean | undefined): boolean | undefined {
  return value === undefined ? undefined : !value;
}

export function and(
  left: boolean | undefined,
  right: boolean | undefined,
): boolean | undefined {
  if (left === false || right === false) {
    return false;
  }
  return left === undefined || right === undefined ? undefined : true;
}

export function or(
  left: boolean | undefined,
  right: boolean | undefined,
): boolean | undefined {
  if (left === true || right === true) {
    return true;
  }
  return left === undefined || right === undefined ? undefined : false;
}

// A rule applies only on true, so unknown converts to false (MQ5 §3.1)
export function matches(value: boolean | undefined): boolean {
  return value === true;
}
