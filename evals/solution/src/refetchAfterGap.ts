import type { RealtimeClient } from "@priemskiyyy/simulcast";

export const refetchAfterGap = (
  client: Pick<RealtimeClient, "channel">,
  ward: string,
  refetch: () => void,
) => {
  const { status } = client.channel(ward);
  let hasDelivered = status.get().state === "subscribed";
  let { state: previous } = status.get();

  return status.subscribe(() => {
    const { state, recovered } = status.get();
    const isBack = state === "subscribed" && previous !== "subscribed";
    previous = state;

    if (!isBack) {
      return;
    }

    if (hasDelivered && !recovered) {
      refetch();
    }

    hasDelivered = true;
  });
};
