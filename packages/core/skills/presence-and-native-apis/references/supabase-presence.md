# Enable Supabase presence before the adapter joins

Use this on Supabase whenever the application reads presence.

```ts
// src/realtime/supabaseClient.ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { supabase } from "@priemskiyyy/simulcast-supabase";

export const createSupabaseRealtime = (userId: string, anonKey: string) =>
  new RealtimeClient({
    adapter: supabase({
      url: "wss://project.supabase.co/realtime/v1",
      options: { params: { apikey: anonKey } },
      getChannelOptions: () => ({
        config: { presence: { key: userId, enabled: true } },
      }),
    }),
  });
```

- realtime-js asks the server for presence at join only when the channel already has a presence listener, or when `config.presence.enabled` is `true`.
- The adapter joins as soon as the channel is demanded, before your code can reach the native channel, so set `enabled` in `getChannelOptions`. `presenceState()` then stays in sync, and `track()` announces this client.
- Presence events are out of reach. Once a channel is joining or joined, `on("presence", ...)` throws ``cannot add `presence` callbacks for <topic> after `subscribe()`.``, and the same applies to `postgres_changes`.
- Read `presenceState()` when you need the member list.
