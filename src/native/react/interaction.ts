/* eslint-disable */
import type {
  GestureResponderEvent,
  LayoutChangeEvent,
  NativeTouchEvent,
} from "react-native";

import {
  activeFamily,
  containerActiveFamily,
  containerLayoutFamily,
  focusFamily,
  hoverFamily,
  weakFamily,
} from "../reactivity";

const mainCache = new WeakMap<
  WeakKey,
  Map<InteractionType, WeakMap<Function, (event: any) => void>>
>();

/** What makes a container `:active`: its own press, or the touches that went down inside it */
interface Activity {
  pressed: boolean;
  touches: Map<NativeTouchEvent["identifier"], FollowedTouch>;
  /** When it last became `:active` */
  since: number;
  ending?: ReturnType<typeof setTimeout> | undefined;
  watching?: ReturnType<typeof setInterval> | undefined;
}

interface FollowedTouch {
  pageX: number;
  pageY: number;
  /** The view it went down on */
  view: ViewNode | null | undefined;
}

/** What a view tells about its place in the tree. React Native has none of it before 0.82 */
interface ViewNode {
  isConnected?: boolean;
  nodeName?: string;
  parentNode?: ViewNode | null;
}

/** How far a finger may move before React Native no longer takes it for a long press */
const MAX_DRIFT = 10;
/** How long a Pressable stays pressed at least, so that a quick tap shows */
const MIN_DURATION = 130;

const activities = weakFamily((): Activity => {
  return { pressed: false, touches: new Map(), since: 0 };
});

/**
 * Follows the touches that went down inside a container until they end or move away. Only the move tells that a list
 * started to scroll on iOS, where the touch carries on
 */
function followTouches(
  { touches: followed }: Activity,
  isStart: boolean,
  { nativeEvent, target }: GestureResponderEvent,
) {
  for (const [identifier, start] of followed) {
    const touch = nativeEvent.touches.find(
      (it) => it.identifier === identifier,
    );
    if (
      !touch ||
      Math.hypot(touch.pageX - start.pageX, touch.pageY - start.pageY) >
        MAX_DRIFT
    ) {
      followed.delete(identifier);
    }
  }
  if (!isStart) return;

  const { changedTouches, targetTouches } =
    nativeEvent as typeof nativeEvent & { targetTouches?: NativeTouchEvent[] };
  for (const { identifier, pageX, pageY } of changedTouches) {
    // iOS also lists the touches that went down elsewhere at the same moment
    if (
      !targetTouches ||
      targetTouches.some((it) => it.identifier === identifier)
    ) {
      followed.set(identifier, { pageX, pageY, view: target });
    }
  }
}

/** A Modal is in front of the container it's written in, so a touch inside it isn't inside the container */
function isInModal(view: ViewNode | null | undefined, container: unknown) {
  for (let node = view; node && node !== container; node = node.parentNode) {
    if (node.nodeName === "RN:ModalHostView") return true;
  }
  return false;
}

/**
 * Once the view under a finger is removed, nothing reports that the finger lifts, so look whether it's still there.
 * Without `isConnected`, the container only lets go at the next touch inside it
 */
function watchTouches(weakKey: WeakKey) {
  const activity = activities(weakKey);
  activity.watching ??= setInterval(() => {
    for (const [identifier, { view }] of activity.touches) {
      if (view?.isConnected === false) activity.touches.delete(identifier);
    }
    if (activity.touches.size === 0) updateActivity(weakKey, 0);
  }, MIN_DURATION);
}

function updateActivity(weakKey: WeakKey, minimum: number) {
  const activity = activities(weakKey);
  const isActive = containerActiveFamily(weakKey);
  if (activity.ending !== undefined) {
    clearTimeout(activity.ending);
    activity.ending = undefined;
  }
  if (activity.watching !== undefined && activity.touches.size === 0) {
    clearInterval(activity.watching);
    activity.watching = undefined;
  }

  if (activity.pressed || activity.touches.size > 0) {
    isActive.set(true);
    return;
  }
  const remaining = activity.since + minimum - Date.now();
  if (remaining > 0 && isActive.get()) {
    activity.ending = setTimeout(() => isActive.set(false), remaining);
  } else {
    isActive.set(false);
  }
}

type Handler = (event: unknown) => void;

export type InteractionType =
  | "onLayout"
  | "onHoverIn"
  | "onHoverOut"
  | "onPress"
  | "onPressIn"
  | "onPressOut"
  | "onTouchStart"
  | "onTouchMoveCapture"
  | "onTouchEndCapture"
  | "onTouchCancelCapture"
  | "onFocus"
  | "onBlur";

const defaultHandlers: Record<InteractionType, Handler> = {
  onLayout: () => {},
  onHoverIn: () => {},
  onHoverOut: () => {},
  onPress: () => {},
  onPressIn: () => {},
  onPressOut: () => {},
  onTouchStart: () => {},
  onTouchMoveCapture: () => {},
  onTouchEndCapture: () => {},
  onTouchCancelCapture: () => {},
  onFocus: () => {},
  onBlur: () => {},
};

export function getInteractionHandler(
  weakKey: WeakKey,
  type: InteractionType,
  handler?: Handler | null,
) {
  handler ??= defaultHandlers[type];
  let interactions = mainCache.get(weakKey);
  if (!interactions) {
    interactions = new Map();
    mainCache.set(weakKey, interactions);
  }

  // A caller may reuse one callback for events that update opposite states.
  let cache = interactions.get(type);
  if (!cache) interactions.set(type, (cache = new WeakMap()));

  let cached = cache.get(handler);
  if (!cached) {
    cached = (event: any) => {
      if (handler) {
        handler(event);
      }

      switch (type) {
        case "onLayout":
          containerLayoutFamily(weakKey).set(
            (event as LayoutChangeEvent).nativeEvent.layout,
          );
          break;
        case "onHoverIn":
          hoverFamily(weakKey).set(true);
          break;
        case "onHoverOut":
          hoverFamily(weakKey).set(false);
          break;
        case "onPress":
          break;
        case "onPressIn":
        case "onPressOut": {
          const pressed = type === "onPressIn";
          // Creating it would make a container that answers from touches a Pressable
          if (activeFamily.has(weakKey)) activeFamily(weakKey).set(pressed);
          activities(weakKey).pressed = pressed;
          updateActivity(weakKey, 0);
          break;
        }
        case "onTouchStart":
        case "onTouchMoveCapture":
        case "onTouchEndCapture":
        case "onTouchCancelCapture": {
          const isStart =
            type === "onTouchStart" &&
            !isInModal(event.target, event.currentTarget);
          const activity = activities(weakKey);
          followTouches(activity, isStart, event);
          if (isStart) {
            activity.since = Date.now();
            if (event.target?.isConnected) watchTouches(weakKey);
          }
          updateActivity(weakKey, MIN_DURATION);
          break;
        }
        case "onFocus":
          focusFamily(weakKey).set(true);
          break;
        case "onBlur":
          focusFamily(weakKey).set(false);
          break;
      }
    };
    cache.set(handler, cached);
  }

  return cached;
}
