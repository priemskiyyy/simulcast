import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import type {
  AdapterSubscribeRequest,
  AdapterSubscription,
  RealtimeAdapter,
} from "@priemskiyyy/simulcast";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { SocketioAdapterOptions } from "src/types/SocketioAdapterOptions";

/** Whether Socket.IO still tries to connect on its own. */
type Retry = { isActive: boolean };

// `active` only says that the socket did not leave. Reconnecting can be switched off for its manager.
const willRetry = (socket: Socket) => socket.active && socket.io.reconnection();

// A channel is an event name. Rooms are joined by the server, so nothing is sent here.
const createSubscription = (
  socket: Socket,
  { channel: event, observer }: AdapterSubscribeRequest<unknown[]>,
  retry: Retry,
): AdapterSubscription<Socket> => {
  const getWaitingState = () =>
    retry.isActive ? "subscribing" : "unsubscribed";
  const handleEvent = (...args: unknown[]) =>
    observer.publication({ event, data: args[0], native: args });
  const handleConnect = () => observer.state("subscribed");
  // The connection has its own listeners for these, and they ran before.
  const handleStop = () => observer.state(getWaitingState());

  socket.on(event, handleEvent);
  socket.on("connect", handleConnect);
  socket.on("disconnect", handleStop);
  socket.on("connect_error", handleStop);
  socket.io.on("reconnect_failed", handleStop);
  observer.state(socket.connected ? "subscribed" : getWaitingState());

  return {
    native: socket,
    dispose: () => {
      socket.off(event, handleEvent);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleStop);
      socket.off("connect_error", handleStop);
      socket.io.off("reconnect_failed", handleStop);
    },
  };
};

/**
 * Describes a Socket.IO connection. Nothing connects until the client starts
 * a session; every session gets a fresh socket.
 *
 * @example
 * ```ts
 * const realtime = new RealtimeClient({
 *   adapter: socketio({ url: "https://example.com", options: { auth: { token } } }),
 * });
 * ```
 */
// Socket.IO's types reach into a transitive package, so declaration emit needs the return type spelled out.
export const socketio = ({
  url,
  options,
}: SocketioAdapterOptions): RealtimeAdapter<Socket, unknown[], Socket> =>
  createRealtimeAdapter<Socket, unknown[], Socket>({
    name: "socketio",
    connect: (observer) => {
      const socket = io(url, { ...options, autoConnect: false });
      const retry: Retry = { isActive: true };
      const handleConnect = () => {
        retry.isActive = true;
        observer.state("connected");
      };
      const handleDisconnect = () => {
        retry.isActive = willRetry(socket);
        observer.state(retry.isActive ? "connecting" : "disconnected");
      };
      const handleConnectError = (error: Error) => {
        observer.error({ error });
        handleDisconnect();
      };
      const handleReconnectFailed = () => {
        retry.isActive = false;
        observer.state("disconnected");
      };

      socket.on("connect", handleConnect);
      socket.on("disconnect", handleDisconnect);
      socket.on("connect_error", handleConnectError);
      socket.io.on("reconnect_failed", handleReconnectFailed);
      observer.state("connecting");
      socket.connect();

      return {
        native: socket,
        subscribe: (request) => createSubscription(socket, request, retry),
        dispose: () => {
          socket.off("connect", handleConnect);
          socket.off("disconnect", handleDisconnect);
          socket.off("connect_error", handleConnectError);
          socket.io.off("reconnect_failed", handleReconnectFailed);
          socket.disconnect();
        },
      };
    },
  });
