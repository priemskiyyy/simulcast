<script lang="ts">
  import { useChannel } from "./useChannel.svelte.js";
  import { useRealtimeClient } from "./useRealtimeClient.js";

  let { user }: { user: string } = $props();
  const client = useRealtimeClient();
  let log = $state<string[]>([]);

  // The listener of docs/svelte.md. It reads a prop, and writes state that it reads.
  $effect(() => {
    const status = client.current.channel("rooms:log").status;

    return status.subscribe(() => {
      log = [...log, `${user} ${status.get().state}`];
    });
  });
  useChannel("rooms:log", () => {});
</script>

<p data-testid="log">{log.join(", ")}</p>
