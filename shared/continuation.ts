import { z } from "zod";
import { instructions } from "./drive";

export const continuationSchema = z.object({ title: z.string(), text: z.string() });

export function agentContinuationData(item: {
  name: string;
  agentMessage?: { event: string; text?: string };
}) {
  if (item.name !== "agent_message" || item.agentMessage?.event !== "message" || typeof item.agentMessage.text !== "string") return null;
  return continuationData(item.agentMessage.text);
}

export function continuationData(text: string): z.infer<typeof continuationSchema> | null {
  // Match our complete prompt shape, never generic messages that just say "keep going".
  const envelope = /^<paseo-system\b[^>]*kind="agent-message"[^>]*>\n([\s\S]*)\n<\/paseo-system>$/.exec(text.trim());
  const body = envelope ? envelope[1] : text;
  const mode = body.startsWith(instructions("keep")) ? "keep" : body.startsWith(instructions("relentless")) ? "relentless" : null;
  if (!mode) return null;
  const prefix = `${instructions(mode)}\n\nOriginal objective:\n`;
  if (!body.startsWith(prefix)) return null;
  const match = /\n\nContinue from where you stopped\. Do not restate the plan\. Completed turns: (\d+)\.$/.exec(body);
  if (!match) return null;
  return { title: `${mode === "keep" ? "Keep going" : "Relentless"} · Turn ${Number(match[1]) + 1}`, text };
}
