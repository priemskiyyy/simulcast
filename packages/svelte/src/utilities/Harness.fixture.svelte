<script lang="ts">
  import type { ComponentProps } from "svelte";
  import RealtimeProvider from "../components/RealtimeProvider.svelte";
  import type { RealtimeProviderProps } from "../types/RealtimeProviderProps.js";
  import Demand from "./Demand.fixture.svelte";
  import Moving from "./Moving.fixture.svelte";
  import Room from "./Room.fixture.svelte";
  import StatusLog from "./StatusLog.fixture.svelte";

  type Props = {
    client: RealtimeProviderProps["client"];
    session?: NonNullable<RealtimeProviderProps["session"]>;
    room?: ComponentProps<typeof Room>;
    demand?: ComponentProps<typeof Demand>;
    log?: ComponentProps<typeof StatusLog>;
    moving?: ComponentProps<typeof Moving>;
  };

  let { client, session = {}, room, demand, log, moving }: Props = $props();
</script>

<RealtimeProvider {client} {session}>
  {#if room}
    <Room {...room} />
  {/if}
  {#if demand}
    <Demand {...demand} />
  {/if}
  {#if log}
    <StatusLog {...log} />
  {/if}
  {#if moving}
    <Moving {...moving} />
  {/if}
</RealtimeProvider>
