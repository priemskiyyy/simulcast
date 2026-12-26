// Plain tsc reads no component, and Svelte itself declares them no longer.
declare module "*.svelte" {
  import type { Component } from "svelte";

  const component: Component<Record<string, unknown>>;

  export default component;
}
