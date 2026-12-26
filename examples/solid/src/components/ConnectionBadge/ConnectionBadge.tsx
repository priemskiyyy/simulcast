import { useConnectionState } from "@priemskiyyy/simulcast-solid";
import { formatConnectionState, getConnectionTone } from "example-shared";
import { LoaderCircle, Plug, PlugZap } from "lucide-solid";
import type { Component } from "solid-js";
import { Badge } from "src/components/Badge/Badge";
import { match } from "ts-pattern";

export const ConnectionBadge: Component = () => {
  const connection = useConnectionState();
  const icon = () =>
    match(connection())
      .with("connected", () => PlugZap)
      .with("connecting", () => LoaderCircle)
      .with("disconnected", () => Plug)
      .exhaustive();

  return (
    <Badge tone={getConnectionTone(connection())} icon={icon()}>
      {formatConnectionState(connection())}
    </Badge>
  );
};
