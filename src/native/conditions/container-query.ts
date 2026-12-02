import type {
  ContainerQuery,
  MediaCondition,
  PseudoClassesQuery,
} from "react-native-css/compiler";

import {
  activeFamily,
  containerHeightFamily,
  containerWidthFamily,
  focusFamily,
  hoverFamily,
  type ContainerContextValue,
  type Getter,
} from "../reactivity";
import { testAttributes } from "./attributes";
import {
  compareMediaFeature,
  evaluateCondition,
  testMediaFeatureInterval,
  type FeatureReader,
  type MeasuredFeatureValue,
  type MediaFeatureName,
} from "./compare";
import type { RenderGuard } from "./guards";
import { matches, type Truth } from "./kleene";

export const DEFAULT_CONTAINER_NAME = "c:___default___";

export function testContainerQueries(
  queries: ContainerQuery[],
  inheritedContainers: ContainerContextValue,
  guards: RenderGuard[],
  get: Getter,
) {
  return queries.every((query) => {
    return testContainerQuery(query, inheritedContainers, guards, get);
  });
}

export function testContainerQuery(
  query: Readonly<ContainerQuery>,
  inheritedContainers: Readonly<ContainerContextValue>,
  guards: RenderGuard[],
  get: Getter,
): boolean {
  const name = query.n ?? DEFAULT_CONTAINER_NAME;
  const container = inheritedContainers[name];

  guards.push(["c", name, container]);

  if (!container) {
    return false;
  }

  // Ancestor snapshots have their own context guard. Their attributes must not
  // be compared with this descendant's props by the ordinary attribute guards.
  if (query.a && !testAttributes(query.a, container.props, [])) {
    return false;
  }

  if (
    query.m &&
    !matches(testContainerMediaCondition(query.m, container.key, get))
  ) {
    return false;
  }

  if (query.p && !testContainerPseudoCondition(query.p, container.key, get)) {
    return false;
  }

  return true;
}

function testContainerPseudoCondition(
  query: PseudoClassesQuery,
  containerKey: WeakKey,
  get: Getter,
): boolean {
  if (query.h && !get(hoverFamily(containerKey))) {
    return false;
  }
  if (query.a && !get(activeFamily(containerKey))) {
    return false;
  }
  if (query.f && !get(focusFamily(containerKey))) {
    return false;
  }
  return true;
}

function testContainerMediaCondition(
  condition: MediaCondition,
  containerKey: WeakKey,
  get: Getter,
): Truth {
  return evaluateCondition(condition, CONTAINER_FEATURES, {
    containerKey,
    get,
  });
}

interface ContainerFeatureContext {
  readonly containerKey: WeakKey;
  readonly get: Getter;
}

const CONTAINER_FEATURES: FeatureReader<ContainerFeatureContext> = {
  read: (name, { containerKey, get }) =>
    getContainerFeatureValue(name, containerKey, get),
  compare: (condition, { containerKey, get }) =>
    condition[0] === "[]"
      ? testMediaFeatureInterval(
          condition,
          getContainerFeatureValue(condition[1], containerKey, get),
          get,
        )
      : compareMediaFeature(
          condition[0],
          getContainerFeatureValue(condition[1], containerKey, get),
          condition[2],
          get,
        ),
};

function getContainerFeatureValue(
  name: MediaFeatureName,
  containerKey: WeakKey,
  get: Getter,
): MeasuredFeatureValue {
  switch (name) {
    case "width":
      return get(containerWidthFamily(containerKey));
    case "height":
      return get(containerHeightFamily(containerKey));
    case "aspect-ratio": {
      const width = get(containerWidthFamily(containerKey));
      const height = get(containerHeightFamily(containerKey));
      return width / height;
    }
    case "orientation": {
      const width = get(containerWidthFamily(containerKey));
      const height = get(containerHeightFamily(containerKey));
      return width > height ? "landscape" : "portrait";
    }
    // React Native lays out in one writing mode, so the inline axis is the width and the block axis the height
    case "inline-size":
      return get(containerWidthFamily(containerKey));
    case "block-size":
      return get(containerHeightFamily(containerKey));
    default:
      return undefined;
  }
}
