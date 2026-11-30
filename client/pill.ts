import type { PluginButton, PluginButtonRegistration, PluginClientContext } from "@getpaseo/plugin/client";
import { controlRpc, MODE_KEY, modeOf, readRun, RUN_KEY } from "../shared/drive";

export function contributePills(client: PluginClientContext) {
  const pills = new Map<string, { workspaceId: string; registration: PluginButtonRegistration }>();
  const lifetime = new AbortController();
  let stopped = false;
  function remove(id: string) {
    pills.get(id)?.registration.remove();
    pills.delete(id);
  }
  function register(agent: { id: string; workspaceId?: string | null; metadata?: Readonly<Record<string, unknown>>; archivedAt?: unknown }) {
    if (stopped) return;
    const mode = modeOf(agent.metadata?.[MODE_KEY]);
    if (!agent.workspaceId || agent.archivedAt || mode === "normal") { remove(agent.id); return; }
    const run = readRun(agent.metadata?.[RUN_KEY]);
    const name = mode === "keep" ? "Keep going" : "Relentless";
    const state = run?.status;
    const suffix = state && state !== "active" ? ` · ${state}` : "";
    const action = (command: "normal" | "keep" | "relentless" | "pause" | "resume" | "status") => async () => {
      await client.rpc(controlRpc, { agentId: agent.id, command });
    };
    const button: PluginButton = {
      title: `Drive: ${name}${suffix}`,
      label: `${name}${suffix}`,
      icon: state === "paused" ? "Pause" : state === "blocked" ? "CircleAlert" : "Repeat",
      behavior: {
        kind: "menu",
        items: [
          { kind: "item", id: "goal", title: "Goal and status", icon: "Pencil", behavior: { kind: "action", onPress: () => client.openScreen({ screenId: "goal", params: { agentId: agent.id } }) } },
          { kind: "item", id: "pause", title: "Pause follow-ups", icon: "Pause", disabled: !run || !["active", "retrying"].includes(run.status), behavior: { kind: "action", onPress: action("pause") } },
          { kind: "item", id: "resume", title: "Resume saved goal", icon: "Play", disabled: !run || ["active", "retrying"].includes(run.status), behavior: { kind: "action", onPress: action("resume") } },
          { kind: "separator", id: "modes" },
          { kind: "item", id: "keep", title: "Keep going", icon: "Repeat", behavior: { kind: "action", onPress: action("keep") } },
          { kind: "item", id: "relentless", title: "Relentless", icon: "Flame", behavior: { kind: "action", onPress: action("relentless") } },
          { kind: "item", id: "normal", title: "Normal (disable follow-ups)", icon: "Square", behavior: { kind: "action", onPress: action("normal") } },
        ],
      },
    };
    const previous = pills.get(agent.id);
    if (previous?.workspaceId === agent.workspaceId) previous.registration.update(button);
    else {
      remove(agent.id);
      pills.set(agent.id, { workspaceId: agent.workspaceId, registration: client.addComposerPill({ id: "drive", workspaceId: agent.workspaceId, agentId: agent.id, button }) });
    }
  }
  void client.paseo.agents.list({ subscribe: {}, signal: lifetime.signal }).then(({ subscription }) => {
    subscription.subscribe({
      snapshot: ({ entries }) => {
        if (stopped) return;
        const ids = new Set(entries.map(({ agent }) => agent.id));
        for (const id of pills.keys()) if (!ids.has(id)) remove(id);
        for (const { agent } of entries) register(agent);
      },
      update: (message) => {
        if (stopped || message.type !== "agent_update") return;
        if (message.payload.kind === "remove") remove(message.payload.agentId);
        else register(message.payload.agent);
      },
    });
  }).catch((error) => { if (!stopped) console.error("[drive] pill observation failed", error); });
  return () => {
    stopped = true;
    lifetime.abort();
    for (const id of pills.keys()) remove(id);
  };
}
