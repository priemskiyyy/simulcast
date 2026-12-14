import type { Message } from "src/realtime/MessageSchema";

export type Events = {
  "message.created": { channel: `rooms:${string}`; payload: Message };
  "member.joined": { channel: `rooms:${string}`; payload: { userId: string } };
  "presence.changed": {
    channel: `rooms:${string}`;
    payload: { online: number };
  };
};
