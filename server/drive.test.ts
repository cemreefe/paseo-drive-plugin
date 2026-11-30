import assert from "node:assert/strict";
import { test } from "node:test";
import contribute from "../index.server";
import { MODE_KEY, NEXT_GOAL_KEY, RUN_KEY, retryDelay, transientError } from "../shared/drive";

function harness(mode = "keep") {
  const hooks: Record<string, Function> = {};
  let control: Function;
  const metadata: Record<string, any> = { [MODE_KEY]: mode };
  const cards: unknown[] = [];
  const sent: string[] = [];
  let message = { type: "user_message", text: "Fix the parser", messageId: "human-1" };
  const ref = {
    metadata, archivedAt: null, activeTurn: null, pendingPermissions: {},
    async refresh() {},
    async setMetadata(patch: object) { Object.assign(metadata, JSON.parse(JSON.stringify(patch))); },
    async send(text: string, options: any) { sent.push(text); message = { type: "user_message", text, messageId: options.messageId }; },
    timeline: {
      async append(item: unknown) { cards.push(item); },
      async refetch() { return { entries: [{ item: message }] }; },
    },
  };
  const paseo = { agents: { ref: () => ref } };
  const cleanup = contribute({
    addHook(name: string, handler: Function) { hooks[name] = handler; },
    handle(_contract: unknown, handler: Function) { control = handler; },
  } as any);
  const agent = { id: "a", background: false };
  return {
    metadata, cards, sent, cleanup,
    async before() { await hooks["agent.turn.before"]({ agent, turnId: "t1" }, { paseo }); },
    async after(kind = "completed", turnId = "t1", error = "bad credentials") {
      await hooks["agent.turn.after"]({ agent, turnId, outcome: { kind, error: { message: error } } }, { paseo });
    },
    async command(command: string, goal?: string) { return control!({ agentId: "a", command, goal }, { paseo }); },
    async finish(outcome = "completed") {
      const request = { agentId: "a", metadata, background: false, tools: [], appendSystemPrompt: [] };
      const opened = await hooks["agent.open.before"]({ request }, { paseo });
      return opened.tools[0].execute({ outcome, reason: "Parser verified" }, { agent, paseo });
    },
    human(text: string) { message = { type: "user_message", text, messageId: `human-${text}` }; },
  };
}

test("selected or reused goal applies to the next human turn only in both modes", async () => {
  for (const mode of ["keep", "relentless"]) {
    const h = harness(mode);
    try {
      h.metadata[NEXT_GOAL_KEY] = "Reuse my saved objective";
      await h.before();
      assert.equal(h.metadata[RUN_KEY].goal, "Reuse my saved objective");
      assert.equal(h.metadata[NEXT_GOAL_KEY], null);
      h.human("A new task");
      await h.before();
      assert.equal(h.metadata[RUN_KEY].goal, "A new task");
    } finally { await h.cleanup(); }
  }
});
test("empty goal starts generic continuation and can resume without restoring the old goal", async () => {
  for (const mode of ["keep", "relentless"]) {
    const h = harness(mode);
    try {
      await h.before();
      await h.command(mode, "");
      assert.equal(h.metadata[RUN_KEY].goal, "");
      assert.equal(h.metadata[RUN_KEY].status, "active");
      await h.command("pause");
      await h.command("resume");
      assert.equal(h.metadata[RUN_KEY].goal, "");
      assert.equal(h.metadata[RUN_KEY].status, "active");
    } finally { await h.cleanup(); }
  }
});
test("normal never arms automatic continuation", async () => {
  const h = harness("normal");
  try { await h.before(); await h.after(); assert.equal(h.metadata[RUN_KEY], undefined); }
  finally { await h.cleanup(); }
});
test("keep completion is explicit and persists across turn end", async () => {
  const h = harness();
  try {
    await h.before(); await h.finish();
    assert.equal(h.metadata[RUN_KEY].declaration.outcome, "completed");
    await h.after();
    assert.equal(h.metadata[RUN_KEY].status, "completed");
    assert.equal(h.metadata[RUN_KEY].reason, "Parser verified");
  } finally { await h.cleanup(); }
});
test("keep records blockers; new user work re-arms the run", async () => {
  const h = harness();
  try {
    await h.before(); await h.finish("blocked"); await h.after();
    assert.equal(h.metadata[RUN_KEY].status, "blocked");
    h.human("Now fix the lexer"); await h.before();
    assert.equal(h.metadata[RUN_KEY].status, "active");
    assert.equal(h.metadata[RUN_KEY].goal, "Now fix the lexer");
  } finally { await h.cleanup(); }
});
test("relentless ignores completion and cancellation pauses", async () => {
  const h = harness("relentless");
  try {
    await h.before(); await h.finish(); await h.after();
    assert.equal(h.metadata[RUN_KEY].status, "active");
    await h.after("canceled", "t2");
    assert.equal(h.metadata[RUN_KEY].status, "paused");
  } finally { await h.cleanup(); }
});
test("duplicate turn events do not increase counters", async () => {
  const h = harness();
  try {
    await h.before(); await h.after(); await h.after();
    assert.equal(h.metadata[RUN_KEY].turns, 1);
  } finally { await h.cleanup(); }
});
test("transient failures retry; permanent failures block", async () => {
  const h = harness();
  try {
    await h.before(); await h.after("failed", "t1", "HTTP 429 rate limit");
    assert.equal(h.metadata[RUN_KEY].status, "retrying");
    await h.after("failed", "t2", "Invalid API key");
    assert.equal(h.metadata[RUN_KEY].status, "blocked");
  } finally { await h.cleanup(); }
});
test("pause survives turn end; resume preserves objective", async () => {
  const h = harness();
  try {
    await h.before(); await h.command("pause"); await h.after();
    assert.equal(h.metadata[RUN_KEY].status, "paused");
    await h.command("resume");
    assert.equal(h.metadata[RUN_KEY].status, "active");
    assert.equal(h.metadata[RUN_KEY].goal, "Fix the parser");
  } finally { await h.cleanup(); }
});
test("continuation preserves goal and does not reset turn count", async () => {
  const h = harness();
  try {
    await h.before(); await h.after();
    await new Promise((resolve) => setTimeout(resolve, 1700));
    assert.equal(h.sent.length, 1);
    await h.before(); await h.after("completed", "t2");
    assert.equal(h.metadata[RUN_KEY].goal, "Fix the parser");
    assert.equal(h.metadata[RUN_KEY].turns, 2);
  } finally { await h.cleanup(); }
});
test("relentless has no turn cap", async () => {
  const h = harness("relentless");
  try {
    await h.before(); h.metadata[RUN_KEY].turns = 10000;
    await h.after();
    assert.equal(h.metadata[RUN_KEY].status, "active");
    assert.equal(h.metadata[RUN_KEY].turns, 10001);
  } finally { await h.cleanup(); }
});
test("queued automatic prompt cannot re-arm a paused run", async () => {
  const h = harness();
  try {
    await h.before(); await h.after();
    await new Promise((resolve) => setTimeout(resolve, 1700));
    await h.command("pause"); await h.before(); await h.after("completed", "t2");
    assert.equal(h.metadata[RUN_KEY].status, "paused");
  } finally { await h.cleanup(); }
});
test("backoff grows to five minutes without a retry count cap", () => {
  assert.equal(retryDelay(1), 5000);
  assert.equal(retryDelay(2), 10000);
  assert.equal(retryDelay(10000), 300000);
  assert.equal(transientError("503 overloaded"), true);
  assert.equal(transientError("invalid credentials"), false);
});
