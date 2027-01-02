/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { useLayoutEffect, useRef, type ComponentType } from "react";
import { Text } from "react-native";

import {
  PROVIDES_DIRECTION,
  type ComponentState,
  type Config,
} from "./useNativeCss";

type Props = Record<string, any> | undefined | null;

/** What a render put on screen. React re-mounts the children if any of the first four changes */
interface Rendered {
  containers: boolean;
  provider: boolean;
  type: ComponentType<any>;
  textIsPressable: boolean;
  onPress: object | undefined;
  state: ComponentState | undefined;
  classNames: string;
}

/**
 * Press handlers that re-mounted the View or Text they reached. A styled() component can hand its own to one, as
 * Animated.View does, and only that one knows it re-mounted. Its effect runs first, so the styled() one can warn
 */
const remountedBy = new WeakSet<object>();

/**
 * Development only. Warns when a class or an inline style re-mounted the children, by comparing what React committed
 * with what it committed before. A render can be discarded or replaced, so nothing earlier knows
 */
export function useRemountWarning(
  configs: Config[],
  originalProps: Props,
  /** Undefined for an element without styles */
  state: ComponentState | undefined,
  component: ComponentType<any>,
  /** What `component` was swapped for, and its props, before any provider wraps it */
  type: ComponentType<any>,
  props: Props,
) {
  const committed = useRef<Rendered>(undefined);

  useLayoutEffect(() => {
    const previous = committed.current;
    const next: Rendered = {
      containers: Boolean(state?.containers),
      provider: Boolean(state?.variables ?? configs[0]?.keepsProvider),
      type,
      textIsPressable: isText(component) && isTextPressable(props),
      onPress: props?.onPress ?? undefined,
      state,
      classNames: describeClassNames(configs, originalProps),
    };
    committed.current = next;

    if (previous) warnOnRemount(previous, next);
  });
}

function warnOnRemount(previous: Rendered, next: Rendered) {
  // After the last class goes, name the props that had them
  const source = next.classNames || previous.classNames || "an inline style";
  const pressableChanged =
    Boolean(next.state?.pressable) !== Boolean(previous.state?.pressable);
  const remounted =
    next.type !== previous.type ||
    next.textIsPressable !== previous.textIsPressable;

  if (next.provider !== previous.provider) {
    if ((next.state?.interactions ?? 0) & PROVIDES_DIRECTION) {
      console.log(
        `ReactNativeCss: an inline style added a direction after the initial render. This causes the components state to be reset and all children be re-mounted. To avoid this, give the style a direction from the start, such as { direction: isRTL ? "rtl" : undefined }, or use the className 'will-change-variable'.`,
      );
    } else {
      console.log(
        `ReactNativeCss: ${source} added or removed a variable after the initial render. This causes the components state to be reset and all children be re-mounted. Use the className 'will-change-variable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
      );
    }
  } else if (next.containers !== previous.containers) {
    // A group asked about :active becomes a Pressable as well, which will-change-container doesn't prepare for
    if (pressableChanged && remounted) {
      warnStateChange(
        source,
        "a container that can be pressed",
        "will-change-container will-change-pressable",
      );
    } else {
      warnStateChange(source, "a container", "will-change-container");
    }
  } else {
    if (
      remounted &&
      Boolean(next.state?.animated) !== Boolean(previous.state?.animated)
    ) {
      warnStateChange(source, "an animation", "will-change-animation");
    } else if (pressableChanged) {
      if (
        remounted ||
        // One it already had re-mounted nothing now
        (next.onPress &&
          next.onPress !== previous.onPress &&
          remountedBy.has(next.onPress))
      ) {
        warnStateChange(source, "a pressable state", "will-change-pressable");
      }
    } else if (remounted && next.onPress) {
      // Its own press handler came, which is no class change here, but can be one on the component that gave it
      remountedBy.add(next.onPress);
    }
  }
}

function warnStateChange(source: string, change: string, className: string) {
  console.log(
    `ReactNativeCss: ${source} added or removed ${change} after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className '${className}' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
  );
}

/** Text, or an Animated version of it. Those take its name, "Animated(Text)" in React Native and "Text" in Reanimated */
function isText(component: ComponentType<any>) {
  return (
    component === Text ||
    /^(Animated\()*Text\)*$/.test(component.displayName ?? "")
  );
}

/** React Native's Text renders another component once it can be pressed. This is its own check */
function isTextPressable(props: Props) {
  const disabled =
    props?.disabled ??
    props?.["aria-disabled"] ??
    props?.accessibilityState?.disabled;
  return (
    (props?.onPress != null ||
      props?.onLongPress != null ||
      props?.onStartShouldSetResponder != null) &&
    disabled !== true
  );
}

function describeClassNames(configs: Config[], props: Props) {
  const described: string[] = [];
  for (const { source } of configs) {
    const value: unknown = props?.[source];
    if (typeof value === "string" && value.trim() !== "") {
      described.push(`${source} '${value}'`);
    }
  }
  return described.join(", ");
}
