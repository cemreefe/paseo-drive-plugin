import { type PluginScreenProps, useAgent, useRpc } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { controlRpc, MODE_KEY, modeOf, readRun, RUN_KEY } from "../shared/drive";

function GoalEditor({ agentId, theme }: { agentId: string; theme: PluginScreenProps["theme"] }) {
  const savedGoal = useAgent(agentId, (agent) => readRun(agent.metadata[RUN_KEY])?.goal ?? "");
  const mode = useAgent(agentId, (agent) => modeOf(agent.metadata[MODE_KEY]));
  const status = useAgent(agentId, (agent) => readRun(agent.metadata[RUN_KEY])?.status ?? "No run yet");
  const turns = useAgent(agentId, (agent) => readRun(agent.metadata[RUN_KEY])?.turns ?? 0);
  const reason = useAgent(agentId, (agent) => readRun(agent.metadata[RUN_KEY])?.reason ?? "");
  const control = useRpc(controlRpc);
  const [goal, setGoal] = useState(savedGoal ?? "");
  const [edited, setEdited] = useState(false);
  useEffect(() => { if (!edited) setGoal(savedGoal ?? ""); }, [savedGoal, edited]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const valid = !busy && mode !== "normal";
  async function save() {
    if (!valid) return;
    setBusy(true);
    setMessage("");
    try {
      await control({ agentId, command: mode === "relentless" ? "relentless" : "keep", goal: goal.trim() });
      setMessage(goal.trim() ? "Goal saved. Automatic continuation is active. You can return to the conversation." : "Generic continuation is active. Drive will continue the current conversation without a specific goal.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  return <View style={{ padding: 20, gap: 16, backgroundColor: theme.colors.surface0 }}>
    <Text style={{ color: theme.colors.foreground, fontSize: 20, fontWeight: "600" }}>Goal and status</Text>
    <Text style={{ color: theme.colors.foregroundMuted }}>{mode === "keep" ? "Keep going" : mode === "relentless" ? "Relentless" : "Normal"} · {status} · {turns ?? 0} completed turns</Text>
    {!!reason && <Text style={{ color: theme.colors.foregroundMuted }}>{reason}</Text>}
    <Text style={{ color: theme.colors.foregroundMuted }}>Save starts or resumes follow-ups with this goal. Leave it empty for generic continuation of the current conversation without a specific goal. Saving does not interrupt the current turn.</Text>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <Text style={{ color: theme.colors.foreground }}>Goal</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Clear goal input" disabled={busy || !goal} onPress={() => { setEdited(true); setGoal(""); setMessage(""); }} style={{ padding: 12, opacity: busy || !goal ? 0.5 : 1 }}>
        <Text style={{ color: theme.colors.foreground }}>Clear</Text>
      </Pressable>
    </View>
    <TextInput accessibilityLabel="Drive goal" multiline maxLength={8000} editable={!busy} value={goal} onChangeText={(value) => { setEdited(true); setGoal(value); }} placeholder="What should Drive accomplish?" placeholderTextColor={theme.colors.foregroundMuted} style={{ color: theme.colors.foreground, backgroundColor: theme.colors.surface0, borderColor: theme.colors.foregroundMuted, borderWidth: 1, borderRadius: 8, padding: 12, minHeight: 160, textAlignVertical: "top" }} />
    {mode === "normal" && <Text style={{ color: theme.colors.foregroundMuted }}>Select Keep going or Relentless before starting a goal.</Text>}
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !valid }} disabled={!valid} onPress={() => void save()} style={{ padding: 12, opacity: valid ? 1 : 0.5 }}>
      <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>{busy ? "Saving..." : goal.trim() ? "Save and start" : "Save without a goal"}</Text>
    </Pressable>
    {!!message && <Text accessibilityRole="alert" style={{ color: theme.colors.foreground }}>{message}</Text>}
  </View>;
}

export function GoalScreen(props: PluginScreenProps) {
  const agentId = props.params.agentId;
  if (!agentId) return <Text style={{ color: props.theme.colors.foreground }}>Open the goal editor from an agent's Drive pill.</Text>;
  return <GoalEditor key={agentId} agentId={agentId} theme={props.theme} />;
}
