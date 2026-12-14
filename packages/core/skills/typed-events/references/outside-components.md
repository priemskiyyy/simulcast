# Match events outside components

Use this in stores, workers and services that subscribe through the client. It reuses `Events` and `MessageSchema` from the skill.

```ts
// src/realtime/watchMessages.ts
import { createChannelEventMatcher } from "@priemskiyyy/simulcast";
import { realtime } from "src/realtime";
import type { Events } from "src/realtime/Events";
import { MessageSchema } from "src/realtime/MessageSchema";

const match = createChannelEventMatcher<Events>();

export const watchMessages = (
  roomId: string,
  onMessage: (text: string) => void,
) =>
  realtime.channel(`rooms:${roomId}`).subscribe((publication) => {
    const event = match(publication, "message.created", MessageSchema.parse);

    if (event === null) {
      return;
    }

    onMessage(event.payload.text);
  });
```

- `createChannelEventMatcher(configuration)` is what every binding's hook is built on. It decodes with the same `decode` option, compares the event name and parses only matches.
