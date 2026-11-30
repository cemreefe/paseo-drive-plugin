import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const MODE_KEY = "paseo-drive.mode";
export const RUN_KEY = "paseo-drive.run";
export const NEXT_GOAL_KEY = "paseo-drive.next-goal";
export const modeSchema = z.enum(["normal", "keep", "relentless"]);
export type DriveMode = z.infer<typeof modeSchema>;
export const runSchema = z.object({
  mode: modeSchema,
  status: z.enum(["active", "paused", "completed", "blocked", "retrying"]),
  goal: z.string(),
  turns: z.number(),
  failures: z.number(),
  reason: z.string(),
  lastTurnId: z.string().nullable(),
  autoMessageId: z.string().optional(),
  declaration: z.object({ outcome: z.enum(["completed", "blocked"]), reason: z.string() }).optional(),
});
export type Run = z.infer<typeof runSchema>;
export function modeOf(value: unknown): DriveMode {
  return value === "keep" || value === "relentless" ? value : "normal";
}
export function readRun(value: unknown): Run | null {
  const result = runSchema.safeParse(value);
  return result.success ? result.data : null;
}
export function instructions(mode: DriveMode): string {
  if (mode === "normal") return "Normal mode: no automatic continuation.";
  if (mode === "relentless") return "Relentless mode: finished turns automatically start another. paseo_drive_end_turn does not stop this mode. Continue the requested work; when complete, test and improve it, fix edge cases and useful omissions. Stay within the requested project and purpose. Respect permissions and safety boundaries. The person can stop or pause the run. There is no fixed time or turn cap.";
  return "Keep going mode: finished turns automatically start another until you call paseo_drive_end_turn. Call it with outcome completed when the requested work is done, or blocked with a reason when you cannot continue. Do not merely promise more work. Respect permissions and safety boundaries. There is no fixed time or turn cap.";
}
export function retryDelay(failures: number): number {
  return Math.min(300_000, 5_000 * 2 ** Math.min(Math.max(0, failures - 1), 6));
}
export function transientError(message: string): boolean {
  return /rate.?limit|429|overload|temporar|timeout|timed out|ECONNRESET|ECONNREFUSED|503|502|network|fetch failed/i.test(message);
}
export const statusSchema = z.object({ mode: modeSchema, run: runSchema.nullable() });
export const controlRpc = defineRpc({
  name: "drive.control",
  input: z.object({ agentId: z.string(), command: z.enum(["status", "normal", "keep", "relentless", "pause", "resume"]), goal: z.string().max(8000).optional() }),
  output: statusSchema,
});
export const cardSchema = z.object({ title: z.string(), detail: z.string() });
