# Decode the wire format before validating

Use this when a provider delivers text or bytes instead of objects. Both parsers reuse `MessageSchema` from `src/realtime/MessageSchema.ts` in the skill's Setup.

```ts
// src/realtime/parseJsonMessage.ts
import { MessageSchema } from "src/realtime/MessageSchema";

export const parseJsonMessage = (data: unknown) => {
  if (typeof data !== "string") {
    throw new Error("Expected a JSON text message");
  }

  const payload: unknown = JSON.parse(data);

  return MessageSchema.parse(payload);
};
```

```ts
// src/realtime/parseMqttMessage.ts
import { MessageSchema } from "src/realtime/MessageSchema";

const decoder = new TextDecoder("utf-8", { fatal: true });

export const parseMqttMessage = (data: unknown) => {
  if (!(data instanceof Uint8Array)) {
    throw new Error("Expected an MQTT byte payload");
  }

  const payload: unknown = JSON.parse(decoder.decode(data));

  return MessageSchema.parse(payload);
};
```

| Adapter                             | `publication.data`                        |
| ----------------------------------- | ----------------------------------------- |
| SSE                                 | the event's text                          |
| MQTT                                | the payload `Buffer`, a `Uint8Array`      |
| WebSocket                           | whatever your protocol's `decode` returns |
| PartyKit and BroadcastChannel       | the raw `MessageEvent.data`               |
| Centrifugo, Pusher, Ably and others | the SDK's decoded payload                 |

- Decode first, then validate: a schema run on a string or a byte buffer rejects every message.
- `safeParse` does not catch a `JSON.parse` or `TextDecoder` failure. Handle those here if the policy is to skip.
