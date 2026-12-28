<script lang="ts">
  import { useChannel } from "../index.js";

  type Props = {
    onMessage: (text: string) => void;
  };

  let { onMessage }: Props = $props();
  let channel = $state("rooms:one");
  let enabled = $state(true);

  useChannel<string>(
    () => channel,
    (text) => {
      onMessage(`${channel}: ${text}`);
      channel = "rooms:two";
    },
  );
  useChannel<string>(
    "rooms:one",
    (text) => {
      onMessage(`once: ${text}`);
      enabled = false;
    },
    { enabled: () => enabled },
  );
</script>
