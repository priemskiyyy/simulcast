import type { ParentProps } from "solid-js";
import type { RealtimeSnapshot } from "@priemskiyyy/simulcast";
import { SimulcastIcon } from "src/components/SimulcastIcon";

type PanelHeaderProps = ParentProps<{ snapshot: RealtimeSnapshot }>;

export const PanelHeader = (props: PanelHeaderProps) => (
  <header class="header">
    <SimulcastIcon />
    <strong>Simulcast</strong>
    <span class="label">{props.snapshot.adapter}</span>
    <code class="session" title="Session">
      {props.snapshot.session === null
        ? "no session"
        : `session ${props.snapshot.session.id}`}
    </code>
    <span class="connection" data-state={props.snapshot.connection}>
      <span class="dot" data-state={props.snapshot.connection} />
      {props.snapshot.connection}
    </span>
    {props.children}
  </header>
);
