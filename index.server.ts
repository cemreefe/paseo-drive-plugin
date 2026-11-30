import { randomUUID } from "node:crypto";
import { defineAgentTool, type PluginHandlerContext, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { cardSchema, controlRpc, instructions, NEXT_GOAL_KEY, MODE_KEY, modeOf, readRun, retryDelay, RUN_KEY, transientError, type Run } from "./shared/drive";

type Paseo = PluginHandlerContext["paseo"];
export default function contribute(server: PluginServerContext) {
  let disposed = false;
  const queues = new Map<string, Promise<unknown>>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  function serial<T>(id: string, work: () => Promise<T>): Promise<T> {
    const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(work);
    queues.set(id, next);
    void next.finally(() => { if (queues.get(id) === next) queues.delete(id); }).catch(() => {});
    return next;
  }
  function clearTimer(id: string) {
    const timer = timers.get(id);
    if (timer) clearTimeout(timer);
    timers.delete(id);
  }
  async function card(paseo: Paseo, id: string, title: string, detail: string) {
    try {
      await paseo.agents.ref(id).timeline.append({ type: "plugin", id: randomUUID(), kind: "drive-status", version: 1, data: cardSchema.parse({ title, detail }) });
    } catch (error) {
      console.error("[drive] status card failed", id, error);
    }
  }
  async function save(paseo: Paseo, id: string, run: Run) {
    await paseo.agents.ref(id).setMetadata({ [RUN_KEY]: run });
  }
  async function schedule(paseo: Paseo, id: string, delay: number) {
    clearTimer(id);
    if (disposed) return;
    timers.set(id, setTimeout(() => {
      timers.delete(id);
      void serial(id, async () => {
        if (disposed) return;
        const ref = paseo.agents.ref(id);
        await ref.refresh();
        const run = readRun(ref.metadata?.[RUN_KEY]);
        const mode = modeOf(ref.metadata?.[MODE_KEY]);
        if (!run || mode === "normal" || !["active", "retrying"].includes(run.status) || ref.archivedAt || ref.activeTurn) return;
        if (ref.pendingPermissions && Object.keys(ref.pendingPermissions).length > 0) return;
        const text = `${instructions(mode)}\n\nOriginal objective:\n${run.goal || "Continue the current conversation and requested work. No specific goal was set."}\n\nContinue from where you stopped. Do not restate the plan. Completed turns: ${run.turns}.`;
        const messageId = randomUUID();
        await save(paseo, id, { ...run, autoMessageId: messageId });
        try {
          await ref.send(text, { activeTurnBehavior: "queue", sourceAgentId: id, messageId });
        } catch (error) {
          await handleFailure(paseo, id, run, String(error));
        }
      }).catch((error) => console.error("[drive] continuation failed", id, error));
    }, delay));
  }
  async function handleFailure(paseo: Paseo, id: string, run: Run, message: string) {
    run.failures += 1;
    run.status = transientError(message) ? "retrying" : "blocked";
    run.reason = message;
    await save(paseo, id, run);
    await card(paseo, id, run.status === "retrying" ? "Drive retry scheduled" : "Drive blocked", message);
    if (run.status === "retrying") await schedule(paseo, id, retryDelay(run.failures));
  }
  const endTool = defineAgentTool({
    name: "paseo_drive_end_turn",
    description: "Finish a Keep going run or report a blocker. Relentless mode ignores completion declarations. This does not cancel the current turn.",
    input: z.object({ outcome: z.enum(["completed", "blocked"]), reason: z.string().min(1).max(2000) }),
    async execute(input, { agent, paseo }) {
      const ref = paseo.agents.ref(agent.id);
      await ref.refresh();
      const mode = modeOf(ref.metadata?.[MODE_KEY]);
      if (mode !== "keep") return { text: mode === "relentless" ? "Relentless mode continues. Only the person can pause it. Respect permission and safety boundaries." : "Normal mode has no continuation to end." };
      await serial(agent.id, async () => {
        await ref.refresh();
        const run = readRun(ref.metadata?.[RUN_KEY]);
        if (run && modeOf(ref.metadata?.[MODE_KEY]) === "keep") await save(paseo, agent.id, { ...run, declaration: input });
      });
      return { text: `Noted: ${input.outcome}. Automatic continuation ends after this turn.` };
    },
  });
  server.addHook("agent.open.before", async ({ request }, { paseo }) => {
    if (request.background) return;
    const saved = readRun(request.metadata[RUN_KEY]);
    if (request.purpose !== "history" && saved && ["active", "retrying"].includes(saved.status)) {
      // Recovery runs after the waiting open hook returns; writes inside it would deadlock.
      await schedule(paseo, request.agentId, saved.status === "retrying" ? retryDelay(saved.failures) : 5000);
    }
    // Always attach the tool: changing the composer mode must not require interrupting a turn.
    return { ...request, tools: [...request.tools, endTool], appendSystemPrompt: [...(request.appendSystemPrompt ?? []), "Paseo Drive offers Normal, Keep going and Relentless modes. Follow the mode instructions in continuation messages. In Keep going, call paseo_drive_end_turn when done or blocked.", instructions(modeOf(request.metadata[MODE_KEY]))] };
  });
  server.handle(controlRpc, async ({ agentId, command, goal }, { paseo }) => serial(agentId, async () => {
    const ref = paseo.agents.ref(agentId);
    await ref.refresh();
    let mode = modeOf(ref.metadata?.[MODE_KEY]);
    let run = readRun(ref.metadata?.[RUN_KEY]);
    if (command === "status") {
      await card(paseo, agentId, `Drive: ${mode}`, run ? `${run.status} · ${run.turns} turns\n${run.goal}\n${run.reason}` : "No run yet. Select a mode and send your task.");
    } else if (command === "pause") {
      clearTimer(agentId);
      if (run) { run = { ...run, status: "paused", reason: "Paused by user" }; await save(paseo, agentId, run); }
      await card(paseo, agentId, "Drive paused", "The current turn is not interrupted. No automatic follow-up will be sent.");
    } else {
      if (command !== "resume") mode = command;
      if (command === "resume" && mode === "normal") throw new Error("Select Keep going or Relentless first.");
      clearTimer(agentId);
      await ref.setMetadata({ [MODE_KEY]: mode });
      if (mode === "normal") {
        if (run) { run = { ...run, mode, status: "paused", reason: "Normal mode" }; await save(paseo, agentId, run); }
      } else if (goal !== undefined || command === "resume") {
        const objective = goal !== undefined ? goal.trim() : run?.goal;
        if (objective === undefined) throw new Error("No saved run. Send a task or start without a goal.");
        run = { mode, status: "active", goal: objective, turns: 0, failures: 0, reason: "", lastTurnId: null };
        await save(paseo, agentId, run);
        if (!ref.activeTurn) await schedule(paseo, agentId, 500);
      } else if (run) {
        run = { ...run, mode, status: "active", reason: "Mode changed" };
        delete run.declaration;
        await save(paseo, agentId, run);
      }
      await card(paseo, agentId, `Drive: ${mode}`, instructions(mode));
    }
    return { mode, run };
  }));
  server.addHook("agent.turn.before", async ({ agent }, { paseo }) => {
    if (agent.background) return;
    await serial(agent.id, async () => {
      clearTimer(agent.id);
      const ref = paseo.agents.ref(agent.id);
      await ref.refresh();
      const mode = modeOf(ref.metadata?.[MODE_KEY]);
      if (mode === "normal") return;
      const old = readRun(ref.metadata?.[RUN_KEY]);
      const page = await ref.timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
      const messages = page.entries.map((entry) => entry.item).filter((item) => item.type === "user_message");
      const last = messages[messages.length - 1];
      const automatic = old?.autoMessageId && (last?.messageId === old.autoMessageId || last?.clientMessageId === old.autoMessageId);
      // Automatic prompts preserve the objective and cannot re-arm a paused run.
      if (!automatic && last) {
        const selectedGoal = ref.metadata?.[NEXT_GOAL_KEY];
        const goal = typeof selectedGoal === "string" && selectedGoal.trim() ? selectedGoal.trim().slice(0, 8000) : last.text.slice(0, 8000);
        await save(paseo, agent.id, { mode, status: "active", goal, turns: 0, failures: 0, reason: "", lastTurnId: null });
        if (selectedGoal != null) await ref.setMetadata({ [NEXT_GOAL_KEY]: null });
      } else if (!old) {
        await save(paseo, agent.id, { mode, status: "active", goal: "Continue the user's requested work in this conversation.", turns: 0, failures: 0, reason: "", lastTurnId: null });
      }
    });
  });
  server.addHook("agent.turn.after", async (event, { paseo }) => {
    if (event.agent.background) return;
    await serial(event.agent.id, async () => {
      const id = event.agent.id;
      const ref = paseo.agents.ref(id);
      await ref.refresh();
      const mode = modeOf(ref.metadata?.[MODE_KEY]);
      const run = readRun(ref.metadata?.[RUN_KEY]);
      if (mode === "normal" || !run || !["active", "retrying"].includes(run.status)) return;
      if (event.turnId !== null && run.lastTurnId === event.turnId) return;
      run.lastTurnId = event.turnId;
      run.mode = mode;
      run.turns += 1;
      if (event.outcome.kind === "canceled") {
        clearTimer(id);
        delete run.declaration;
        run.status = "paused"; run.reason = "Turn stopped by user";
      } else if (event.outcome.kind === "failed") {
        await handleFailure(paseo, id, run, event.outcome.error.message);
        return;
      } else {
        run.failures = 0;
        const declaration = run.declaration;
        delete run.declaration;
        if (mode === "keep" && declaration) {
          run.status = declaration.outcome; run.reason = declaration.reason;
        } else {
          run.status = "active"; run.reason = "";
        }
      }
      await save(paseo, id, run);
      if (run.status === "active") await schedule(paseo, id, 1500);
      else await card(paseo, id, `Drive ${run.status}`, run.reason);
    });
  });
  server.addHook("agent.archive.after", async ({ agent }) => { clearTimer(agent.id); });
  server.addHook("agent.close.after", async ({ agent }) => { clearTimer(agent.id); });
  return () => { disposed = true; for (const id of timers.keys()) clearTimer(id); };
}
