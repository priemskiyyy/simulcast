import { MessageSchema } from "src/realtime/MessageSchema";

export const parseJsonMessage = (data: unknown) => {
  if (typeof data !== "string") {
    throw new Error("Expected a JSON text message");
  }

  const payload: unknown = JSON.parse(data);

  return MessageSchema.parse(payload);
};
