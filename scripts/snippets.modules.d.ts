// Stand-ins for packages a reader installs that this workspace does not. A
// script file, not a module, so each block declares a module instead of
// augmenting one. Keep them to what the documentation and the skills use.

// The fictional provider SDK that write-adapter maps.
declare module "acme-realtime" {
  export type AcmeState =
    "idle" | "connecting" | "open" | "reconnecting" | "closed";
  export type AcmeRoomState = "joining" | "joined" | "rejoining" | "rejected";
  export type AcmeMessage = { type: string; body: unknown };

  export class AcmeRoom {
    readonly name: string;
    state: AcmeRoomState;
    on(event: "state", listener: (state: AcmeRoomState) => void): void;
    on(event: "message", listener: (message: AcmeMessage) => void): void;
    off(event: "state", listener: (state: AcmeRoomState) => void): void;
    off(event: "message", listener: (message: AcmeMessage) => void): void;
    join(): void;
    leave(): void;
  }

  export class AcmeClient {
    constructor(url: string);
    state: AcmeState;
    on(event: "state", listener: (state: AcmeState) => void): void;
    off(event: "state", listener: (state: AcmeState) => void): void;
    room(name: string): AcmeRoom;
    close(): void;
  }
}

// The provider SDK that the template in docs/writing-an-adapter.md maps.
declare module "provider-sdk" {
  export type ProviderOptions = { url: string };
  export type ProviderState = "connecting" | "open" | "reconnecting" | "failed";
  export type Message = { name: string; data: unknown };

  export class Channel {
    on(event: "message", listener: (message: Message) => void): void;
    off(event: "message", listener: (message: Message) => void): void;
    leave(): void;
  }

  export class Client {
    constructor(options: ProviderOptions);
    on(event: "state", listener: (state: ProviderState) => void): void;
    off(event: "state", listener: (state: ProviderState) => void): void;
    channel(name: string): Channel;
    close(): void;
  }
}
