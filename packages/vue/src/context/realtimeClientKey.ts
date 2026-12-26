import type { RegisteredClient } from "src/types/Register";
import type { InjectionKey, Ref } from "vue";

export const REALTIME_CLIENT_KEY: InjectionKey<
  Readonly<Ref<RegisteredClient>>
> = Symbol("simulcast client");
