import {
  batch,
  cleanupEffect,
  createStaticObservable,
  isObserved,
  observable,
  observeReads,
  type Effect,
  type Observable,
} from "../../native/reactivity";

test("StaticObservable single-observer inline slot promotes to a Set for a second observer", () => {
  const onSet = jest.fn();
  const obs = createStaticObservable<number>(1, Object.is, onSet);
  const calls: string[] = [];
  const e1 = {
    observers: new Set<Observable<unknown>>(),
    run: () => calls.push("e1"),
  };
  const e2 = {
    observers: new Set<Observable<unknown>>(),
    run: () => calls.push("e2"),
  };

  expect(obs.observers.size).toBe(0);
  expect(obs.observers.has(e1)).toBe(false);
  expect(Array.from(obs.observers)).toStrictEqual([]);

  obs.get(e1);
  expect(obs.observers.size).toBe(1);
  expect(obs.observers.has(e1)).toBe(true);
  expect(Array.from(obs.observers)).toStrictEqual([e1]);

  obs.set(2);
  expect(onSet).toHaveBeenCalledTimes(1);
  expect(calls).toStrictEqual(["e1"]);

  obs.get(e2);
  expect(obs.observers.size).toBe(2);
  expect(obs.observers.has(e1)).toBe(true);
  expect(obs.observers.has(e2)).toBe(true);

  batch(() => {
    obs.set(3);
    obs.set(4);
  });
  expect(calls).toStrictEqual(["e1", "e1", "e2"]);

  obs.unsubscribe(e1);
  expect(obs.observers.size).toBe(1);
  expect(obs.observers.has(e1)).toBe(false);
  expect(obs.observers.has(e2)).toBe(true);

  obs.unsubscribe(e2);
  expect(obs.observers.size).toBe(0);
});

test.each([1, 2])(
  "clearing the observers copy leaves %i subscriber(s) subscribed",
  (count) => {
    const obs = observable(0);
    const run = jest.fn();
    for (let i = 0; i < count; i++) obs.get({ run });

    (obs.observers as Set<Effect>).clear();
    obs.set(1);

    expect(run).toHaveBeenCalledTimes(count);
    expect(obs.observers.size).toBe(count);
    expect(isObserved(obs)).toBe(true);
  },
);

test("observers lists the subscribers in order, and isObserved follows them down to none", () => {
  const obs = observable(0);
  const order: string[] = [];
  const first: Effect = { run: () => order.push("first") };
  const second: Effect = { run: () => order.push("second") };

  expect(obs.observers.size).toBe(0);
  expect(isObserved(obs)).toBe(false);

  obs.get(first);
  expect(obs.observers).toStrictEqual(new Set([first]));

  obs.get(second);
  expect(Array.from(obs.observers)).toStrictEqual([first, second]);
  obs.set(1);
  expect(order).toStrictEqual(["first", "second"]);

  obs.unsubscribe(first);
  expect(isObserved(obs)).toBe(true);
  obs.unsubscribe(second);
  expect(isObserved(obs)).toBe(false);

  // The inline slot is used again after the Set empties
  obs.get(second);
  obs.set(2);
  expect(order).toStrictEqual(["first", "second", "second"]);
});

test("observeReads tracks reads on an effect that has no Set of its own", () => {
  const a = observable(1);
  const b = observable(10);
  const c = observable(100);
  const run = jest.fn();
  const effect: Effect = { run };

  expect(observeReads(effect, [a, a.version])).toBe("unmoved");
  expect(effect.observers).toBeUndefined();
  expect(isObserved(a)).toBe(true);

  a.set(2);
  expect(run).toHaveBeenCalledTimes(1);

  // Swapping the reads releases the old one and reports a version that moved
  expect(observeReads(effect, [b, b.version - 1])).toBe("moved");
  expect(isObserved(a)).toBe(false);
  expect(isObserved(b)).toBe(true);

  expect(observeReads(effect, [b, b.version, c, c.version])).toBe("unmoved");
  expect(isObserved(b)).toBe(true);
  expect(isObserved(c)).toBe(true);

  cleanupEffect(effect);
  expect(isObserved(b)).toBe(false);
  expect(isObserved(c)).toBe(false);
});

test("cleanup releases what observeReads subscribed before a computation threw", () => {
  const source = observable(0);
  const broken = observable((read) => {
    if (read(source) > 0) throw new Error("boom");
    return 0;
  });
  const effect: Effect = { run: jest.fn() };
  const reads = [source, source.version, broken, broken.version];

  source.set(1);
  expect(() => observeReads(effect, reads)).toThrow("boom");
  cleanupEffect(effect);
  expect(isObserved(source)).toBe(false);
  expect(isObserved(broken)).toBe(false);
});

test("an effect that swaps its own subscription while notified leaves the others notified once", () => {
  const source = observable(0);
  const other = observable(0);
  const runs: string[] = [];
  const late: Effect = { run: () => runs.push("late") };
  const swapping: Effect = {
    run: () => {
      runs.push("swapping");
      cleanupEffect(swapping);
      observeReads(swapping, [other, other.version]);
      source.get(late);
    },
  };

  observeReads(swapping, [source, source.version]);
  source.set(1);
  expect(runs).toStrictEqual(["swapping"]);

  source.set(2);
  expect(runs).toStrictEqual(["swapping", "late"]);
  other.set(1);
  expect(runs).toStrictEqual(["swapping", "late", "swapping"]);
});

test("ComputedObservable recovers cleanly after a throwing computation", () => {
  const source = observable(0);
  let shouldThrow = true;
  const derived = observable((read) => {
    const v = read(source);
    if (shouldThrow) throw new Error("boom");
    return v * 2;
  });

  expect(() => derived.get()).toThrow("boom");
  shouldThrow = false;
  source.set(5);
  expect(derived.get()).toBe(10);
});
