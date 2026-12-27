import type { ObservableValue } from "@priemskiyyy/simulcast";
import {
  getCurrentInstance,
  onMounted,
  onWatcherCleanup,
  shallowReadonly,
  shallowRef,
  watch,
} from "vue";

// Vue gives the vnode of a component that it hydrates the element of the server, before its setup.
const isHydrating = () => {
  const el = getCurrentInstance()?.vnode.el;

  return el !== null && el !== undefined;
};

/**
 * Mirrors an observable into a shallow ref. The getter is tracked, so a new
 * observable is followed when its inputs change. Subscribing waits for mount,
 * and hydration starts from the server's value, also when the provider has
 * connected by then.
 */
export const useObservableValue = <TValue>(
  observable: () => ObservableValue<TValue>,
  serverValue: TValue,
) => {
  const value = shallowRef(isHydrating() ? serverValue : observable().get());

  onMounted(() => {
    watch(
      observable,
      (current) => {
        value.value = current.get();
        onWatcherCleanup(
          current.subscribe(() => {
            value.value = current.get();
          }),
        );
      },
      { immediate: true },
    );
  });

  return shallowReadonly(value);
};
