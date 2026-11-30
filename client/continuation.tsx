import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

export function ContinuationCard({ item, theme }: PluginTimelineItemProps<{ title: string; text: string }>) {
  const [expanded, setExpanded] = useState(false);
  return <View style={{ paddingVertical: 6, paddingHorizontal: 12, gap: 8 }}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${expanded ? "Collapse" : "Expand"} automatic continuation: ${item.data.title}`}
      accessibilityState={{ expanded }}
      onPress={() => setExpanded((value) => !value)}
      style={{ paddingVertical: 8 }}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
        {expanded ? "-" : "+"} {item.data.title}
      </Text>
    </Pressable>
    {expanded ? <Text selectable style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{item.data.text}</Text> : null}
  </View>;
}
