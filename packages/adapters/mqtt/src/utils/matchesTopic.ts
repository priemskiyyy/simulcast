// A shared subscription. The topics that arrive name neither it nor its group.
const SHARED = /^\$share\/[^/]+\//;

/** MQTT topic-filter matching: `+` matches one level, `#` matches the rest including the parent. */
export const matchesTopic = (channel: string, topic: string) => {
  const filter = channel.replace(SHARED, "");

  // MQTT reserves root-level $ topics for explicitly matching filters.
  if (topic.startsWith("$") && !filter.startsWith("$")) {
    return false;
  }

  const filterLevels = filter.split("/");
  const topicLevels = topic.split("/");

  for (const [index, level] of filterLevels.entries()) {
    if (level === "#") {
      return topicLevels.length >= index;
    }

    if (level === "+") {
      if (topicLevels.length <= index) {
        return false;
      }

      continue;
    }

    if (level !== topicLevels[index]) {
      return false;
    }
  }

  return filterLevels.length === topicLevels.length;
};
