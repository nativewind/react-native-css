import {
  batch,
  cleanupEffect,
  createStaticObservable,
  observable,
  observeReads,
  type FastEffect,
  type Observable,
} from "../../native/reactivity";

test("StaticObservable single-observer inline slot promotes cleanly to Set and supports observers view", () => {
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

test("FastEffect observeReads tracks single and multi-dep reads without allocating a Set", () => {
  const a = observable(1);
  const b = observable(10);
  const c = observable(100);
  const runs = jest.fn();
  const effect: FastEffect = { run: runs };

  // Single-dep fast path
  expect(observeReads(effect, [a, a.version])).toBe("unmoved");
  expect(effect.observers).toBeUndefined();
  expect(effect._singleObs).toBe(a);
  expect(a.observers.size).toBe(1);

  a.set(2);
  expect(runs).toHaveBeenCalledTimes(1);

  // Swap single dep: unsubscribes old, subscribes new, detects stale version
  expect(observeReads(effect, [b, b.version - 1])).toBe("moved");
  expect(a.observers.size).toBe(0);
  expect(b.observers.size).toBe(1);
  expect(effect._singleObs).toBe(b);

  // Multi-dep flat RenderReads path (still no Set on effect)
  expect(observeReads(effect, [b, b.version, c, c.version])).toBe("unmoved");
  expect(effect.observers).toBeUndefined();
  expect(effect._singleObs).toBeUndefined();
  expect(b.observers.size).toBe(1);
  expect(c.observers.size).toBe(1);

  // Cleanup releases all dependencies
  cleanupEffect(effect);
  expect(b.observers.size).toBe(0);
  expect(c.observers.size).toBe(0);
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
