# Paseo Drive

Paseo Drive adds three modes to the agent composer. Normal sends no automatic follow-up. Keep going continues until the agent reports completion or a blocker. Relentless continues after completion and asks the agent to test and improve the result.

Select a mode in the composer, then send a task. On phones, tap the model name to find the selector. Keep going and Relentless show a pill above the composer. The pill includes the run state when it is paused, completed, blocked, or retrying. Tap it to show the saved goal, pause or resume follow-ups, or change modes. Normal hides the pill. Changing the selector does not start work by itself. Each new user task becomes the saved objective.

The `/drive` command accepts these actions:

- `normal` disables automatic follow-up.
- `keep [objective]` selects Keep going. An explicit objective starts work when the agent is idle.
- `relentless [objective]` selects Relentless with the same start behavior.
- `pause` stops follow-ups without interrupting the current turn.
- `resume` starts a saved objective again.
- `status` adds the current objective, state, turn count, and reason to the timeline.

The Stop button pauses the run. A new task starts a new run in the selected mode. Keep going agents finish through `paseo_drive_end_turn`, with a completed or blocked outcome and a reason. Relentless ignores this declaration. Permanent provider errors still block either mode.

There is no fixed time or turn limit. Transient provider errors trigger retries after 5 seconds, then longer delays up to 5 minutes. Retries have no count limit. Watch provider usage during long runs. The plugin never approves permission requests or answers questions on your behalf.

Automatic follow-up messages appear as compact timeline rows, such as "Keep going · Turn 4". Tap a row to expand the full instructions. This changes only the display. The agent still receives the full message. Ordinary user messages and agent replies stay unchanged.

Run state and completion declarations are stored in agent metadata on the selected Paseo daemon. Timeline cards show mode changes and terminal states. `/drive status` shows progress on request. When a saved session opens again, the plugin schedules recovery for active work. It does not open closed agents in the background.

Requires Paseo 0.18.1 or later on the daemon and app. No additional accounts or services are required. The plugin reads agent metadata and recent user messages. It sends continuation prompts to the same agent through the configured provider. It sends no data to another service itself.
