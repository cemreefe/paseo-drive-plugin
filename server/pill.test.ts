import assert from "node:assert/strict";
import { test } from "node:test";
import { contributePills } from "../client/pill";
import { MODE_KEY } from "../shared/drive";

test("pill follows mode updates, exposes actions, and cleans up", async () => {
  let observer: any;
  let button: any;
  let removed = 0;
  let signal: AbortSignal;
  const screens: unknown[] = [];
  const cleanup = contributePills({
    paseo: { agents: { async list(options: any) {
      signal = options.signal;
      return { subscription: { subscribe(value: any) { observer = value; } } };
    } } },
    openScreen(input: unknown) { screens.push(input); },
    addComposerPill(options: any) {
      button = options.button;
      return { update(value: any) { button = value; }, remove() { removed++; } };
    },
    async rpc() {},
  } as any);
  await Promise.resolve(); await Promise.resolve();
  const agent = { id: "a", workspaceId: "w", metadata: { [MODE_KEY]: "keep" } };
  observer.snapshot({ entries: [{ agent }] });
  assert.equal(button.label, "Keep going");
  await button.behavior.items.find((item: any) => item.id === "goal").behavior.onPress();
  assert.deepEqual(screens, [{ screenId: "goal", params: { agentId: "a" } }]);
  assert.equal(button.behavior.items.find((item: any) => item.id === "goal").title, "Goal and status");
  assert.equal(button.behavior.items.some((item: any) => item.id === "status"), false);
  observer.update({ type: "agent_update", payload: { kind: "upsert", agent: { ...agent, metadata: { [MODE_KEY]: "relentless" } } } });
  assert.equal(button.label, "Relentless");
  observer.update({ type: "agent_update", payload: { kind: "upsert", agent: { ...agent, metadata: { [MODE_KEY]: "normal" } } } });
  assert.equal(removed, 1);
  cleanup();
  assert.equal(signal!.aborted, true);
});
