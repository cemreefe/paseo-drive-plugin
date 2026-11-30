import assert from "node:assert/strict";
import { test } from "node:test";
import { agentContinuationData, continuationData } from "../shared/continuation";
import { instructions } from "../shared/drive";

function prompt(mode: "keep" | "relentless") {
  return `${instructions(mode)}\n\nOriginal objective:\nFix parser\n\nContinue from where you stopped. Do not restate the plan. Completed turns: 3.`;
}
test("Paseo agent-message tool items become compact rows", () => {
  const text = prompt("keep");
  assert.deepEqual(agentContinuationData({ name: "agent_message", agentMessage: { event: "message", text } }), { title: "Keep going · Turn 4", text });
  assert.equal(agentContinuationData({ name: "other_tool", agentMessage: { event: "message", text } }), null);
  assert.equal(agentContinuationData({ name: "agent_message", agentMessage: { event: "message", text: "ordinary peer message" } }), null);
  assert.equal(agentContinuationData({ name: "agent_message" }), null);
});
test("automatic prompts become compact rows with original text preserved", () => {
  const text = prompt("keep");
  assert.deepEqual(continuationData(text), { title: "Keep going · Turn 4", text });
  assert.equal(continuationData(prompt("relentless"))?.title, "Relentless · Turn 4");
});
test("recognizes Paseo system envelopes without changing expanded text", () => {
  const text = `<paseo-system version="1" kind="agent-message" source-agent-id="abc">\n${prompt("keep")}\n</paseo-system>`;
  assert.equal(continuationData(text)?.text, text);
});
test("ordinary user messages and incomplete instructions stay unchanged", () => {
  for (const text of ["Keep going", "Could we collapse keep going messages?", instructions("keep"), `Explain this:\n${prompt("keep")}`, `${prompt("keep")}\nAnd another request`]) {
    assert.equal(continuationData(text), null);
  }
});
