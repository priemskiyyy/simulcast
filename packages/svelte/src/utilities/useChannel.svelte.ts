import { untrack } from "svelte";
import type { ChannelInput } from "../types/ChannelInput.js";
import type { PublicationHandler } from "../types/PublicationHandler.js";
import type { RegisteredPublication } from "../types/Register.js";
import { extract } from "./internal/extract.js";
import { useRealtimeClient } from "./useRealtimeClient.js";

export type UseChannelOptions<TData = unknown> = {
  /** Whether this listener is active. Defaults to true. */
  enabled?: boolean | (() => boolean);
  /** Validates or transforms publication data before the callback receives it. */
  parse?: (data: unknown) => TData;
};

/**
 * Handles publications on a shared channel subscription for the component's
 * lifetime. A getter channel resubscribes when it changes. Supply `parse` for
 * runtime validation; an explicit `TData` only declares the wire type.
 * Call it during component initialisation.
 *
 * @example
 * ```ts
 * useChannel<{ text: string }>(() => `rooms:${roomId}`, (message) => {
 *   console.log(message.text);
 * });
 * ```
 */
export const useChannel = <TData = unknown>(
  channel: ChannelInput,
  onEvent: PublicationHandler<TData>,
  options: UseChannelOptions<TData> = {},
) => {
  const client = useRealtimeClient();

  const handlePublication = (publication: RegisteredPublication) => {
    if (typeof options.parse !== "function") {
      return onEvent(publication.data as TData, publication);
    }

    return onEvent(options.parse(publication.data), publication);
  };

  // Deriveds only change by value, so an unchanged channel never resubscribes.
  const name = $derived(extract(channel));
  const enabled = $derived(extract(options.enabled) ?? true);

  $effect(() => {
    if (!enabled) {
      return;
    }

    const source = name;
    const current = client.current.channel(source);

    const handleSourcePublication = (publication: RegisteredPublication) => {
      // The application has moved on already, and Svelte follows at the end of the tick.
      if (!enabled || source !== name) {
        return;
      }

      return handlePublication(publication);
    };

    // What an adapter or a listener reads while this runs is not ours to follow.
    return untrack(() => current.subscribe(handleSourcePublication));
  });
};
