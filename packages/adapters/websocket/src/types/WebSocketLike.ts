/** The part of the WebSocket API the adapter relies on, so other runtimes and tests can supply their own. */
export type WebSocketLike = {
  readonly OPEN: number;
  readonly readyState: number;
} & Pick<WebSocket, "send" | "close" | "addEventListener">;
