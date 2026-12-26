/** The fields of a JSON frame. What a test needs of them, it checks itself. */
export const readFrame = (raw: unknown): Map<string, unknown> => {
  const frame: unknown = JSON.parse(String(raw));

  if (typeof frame !== "object" || frame === null) {
    throw new Error("Expected a JSON object");
  }

  return new Map(Object.entries(frame));
};
