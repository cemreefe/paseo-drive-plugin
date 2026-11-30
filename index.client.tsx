import { type PluginClientContext, type PluginTimelineItemProps, useComposer } from "@getpaseo/plugin/client";
import { Select } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { cardSchema, controlRpc, MODE_KEY, modeOf, readRun, RUN_KEY, NEXT_GOAL_KEY } from "./shared/drive";
import { contributePills } from "./client/pill";
import { GoalScreen } from "./client/goal";
import { ContinuationCard } from "./client/continuation";
import { agentContinuationData, continuationData, continuationSchema } from "./shared/continuation";

function DriveControl({ theme }: import("@getpaseo/plugin/client").PluginComposerItemProps) {
  const composer = useComposer();
  const [pending, setPending] = useState<"keep" | "relentless" | null>(null);
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lastGoal = readRun(composer.agent.metadata[RUN_KEY])?.goal;
  async function confirm(value: string) {
    if (!pending || busy) return;
    setBusy(true);
    setError("");
    try {
      await composer.setMetadata({ [MODE_KEY]: pending, [NEXT_GOAL_KEY]: value.trim() || null });
      setPending(null);
    } catch (error) { setError(String(error)); }
    finally { setBusy(false); }
  }
  if (pending) return <View style={{ gap: 12, padding: 12 }}>
    <Text style={{ color: theme.colors.foreground }}>Goal for {pending === "keep" ? "Keep going" : "Relentless"} (optional)</Text>
    <TextInput accessibilityLabel="Optional Drive goal" multiline maxLength={8000} editable={!busy} value={goal} onChangeText={setGoal} placeholder="Use your next message, or enter a goal" placeholderTextColor={theme.colors.foregroundMuted} style={{ color: theme.colors.foreground, minHeight: 80, borderWidth: 1, borderColor: theme.colors.foregroundMuted, padding: 8 }} />
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void confirm(goal)}><Text style={{ color: theme.colors.foreground }}>{goal.trim() ? "Use this goal" : "Continue without a goal"}</Text></Pressable>
    {!!lastGoal && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void confirm(lastGoal)}><Text style={{ color: theme.colors.foreground }}>Use last goal: {lastGoal}</Text></Pressable>}
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => setPending(null)}><Text style={{ color: theme.colors.foregroundMuted }}>Cancel</Text></Pressable>
    {!!error && <Text style={{ color: theme.colors.foreground }}>{error}</Text>}
  </View>;
  return <Select
    title="Drive"
    icon="Repeat"
    value={modeOf(composer.agent.metadata[MODE_KEY])}
    options={[
      { value: "normal", label: "Normal", description: "Finish after one turn" },
      { value: "keep", label: "Keep going", description: "Continue until complete or blocked" },
      { value: "relentless", label: "Relentless", description: "Continue improving until you stop it" },
    ]}
    onValueChange={async ({ value }) => {
      if (modeOf(composer.agent.metadata[MODE_KEY]) === "normal" && (value === "keep" || value === "relentless")) {
        setGoal("");
        setError("");
        setPending(value);
      } else {
        await composer.setMetadata({ [MODE_KEY]: value, ...(value === "normal" ? { [NEXT_GOAL_KEY]: null } : {}) });
      }
    }}
  />;
}
function StatusCard({ item, theme }: PluginTimelineItemProps<{ title: string; detail: string }>) {
  const data = item.data;
  return <View style={{ padding: 12, gap: 6, backgroundColor: theme.colors.surface0 }}>
    <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>{data.title}</Text>
    <Text style={{ color: theme.colors.foregroundMuted }}>{data.detail}</Text>
  </View>;
}
export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "goal", title: "Drive goal", Component: GoalScreen });
  client.addComposerItem({ id: "drive-mode", Component: DriveControl });
  client.addTimelineTransformer({
    id: "collapse-drive-follow-ups",
    query: { itemType: "user_message" },
    transform({ item }) {
      const data = continuationData(item.text);
      if (!data) return undefined;
      return { items: [{ type: "plugin", kind: "drive-continuation", version: 1, data }] };
    },
  });
  client.addTimelineTransformer({
    id: "collapse-drive-agent-messages",
    query: { itemType: "tool_call" },
    transform({ item }) {
      const data = agentContinuationData(item);
      if (!data) return undefined;
      return { items: [{ type: "plugin", kind: "drive-continuation", version: 1, data }] };
    },
  });
  client.addTimelineRenderer({ kind: "drive-continuation", version: 1, schema: continuationSchema, Component: ContinuationCard });
  client.addTimelineRenderer({ kind: "drive-status", version: 1, schema: cardSchema, Component: StatusCard });
  client.addSlashCommand({
    name: "drive",
    description: "Control automatic continuation",
    argumentHint: "normal | keep [objective] | relentless [objective] | pause | resume | status",
    context: "agent",
    async onSubmit({ args, agent, rpc }) {
      const [word = "status", ...rest] = args.trim().split(/\s+/).filter(Boolean);
      const command = word === "keep-going" ? "keep" : word;
      if (!["normal", "keep", "relentless", "pause", "resume", "status"].includes(command)) throw new Error("Use /drive normal, keep [objective], relentless [objective], pause, resume, or status.");
      await rpc(controlRpc, { agentId: agent.id, command: command as "normal" | "keep" | "relentless" | "pause" | "resume" | "status", ...(rest.length ? { goal: rest.join(" ") } : {}) });
    },
  });
  return contributePills(client);
}
