<div align="center">

# Paseo Drive

### One turn. Until done. Keep improving.

Choose how your agent continues in [Paseo](https://paseo.sh). Set an optional goal, follow the run from your phone, and pause when you need to.

[Install](#install) · [Choose a mode](#choose-a-mode) · [Goals and controls](#goals-and-controls) · [Commands](#commands)

</div>

<p align="center">
  <img src="docs/screenshots/composer.jpg" width="30%" alt="Paseo conversation with the Keep going pill above the composer" />
  <img src="docs/screenshots/controls.jpg" width="30%" alt="Drive menu with goal and status, pause, resume, and mode controls" />
  <img src="docs/screenshots/goal-editor.jpg" width="30%" alt="Goal editor with run status, a Clear button, and Save and start" />
</p>
<p align="center"><sub>The composer pill, its controls, and the goal editor in Paseo on Android.</sub></p>

## Choose a mode

### Normal

Let the agent finish its current turn. Drive sends no automatic follow-up and hides its composer pill.

### Keep going

Let the agent work until it reports completion or a blocker. After each finished turn, Drive sends a follow-up with the saved objective. The agent ends the run through the `paseo_drive_end_turn` tool.

### Relentless

Keep working after the first completion. Drive asks the agent to test the result, fix edge cases, and make useful improvements within the requested scope. Pause the run when you want it to stop. Permanent provider errors still block the run.

There is no fixed time or turn limit. Long runs and retries consume provider usage. Drive never approves permission requests or answers questions on your behalf.

## Install

Use Paseo 0.18.1 or later on both your host and your app. The host runs the Paseo daemon, the background service that manages agents.

Enable plugins in Paseo on that host. Plugins are trusted, unsandboxed code. Server code can access host files, processes, credentials, and network services. Client code runs inside the Paseo app.

On the host, install this repository:

```sh
paseo plugin install github:cemreefe/paseo-drive-plugin
```

Make sure that the plugin reports `running`:

```sh
paseo plugin ls paseo-drive
```

The plugin needs no additional account or external service. Install it on the host that owns your conversation.

## Goals and controls

On your phone, tap the model name in the composer to open its configuration. Find Drive and select a mode.

When you switch from Normal to Keep going or Relentless, Drive asks for an optional goal. You can enter one, reuse the last saved goal, or continue without one. Cancel keeps Normal selected. Switching directly between Keep going and Relentless does not ask again.

The mode selector does not send a message. Send your task to begin. A goal selected during mode setup applies to your next message. Otherwise, that message becomes the objective.

Tap the Drive pill above the composer for these controls:

- Goal and status opens the saved objective, mode, run state, completed-turn count, and stop reason. Edit the goal in the same screen.
- Pause follow-ups stops automatic messages without interrupting the current turn.
- Resume saved goal starts the saved run again, including a run without a specific goal.
- Keep going, Relentless, and Normal change the mode.

In the goal editor, Clear empties the input. Save and start saves the goal and starts or resumes the run. With an empty input, Save without a goal starts generic continuation of the current conversation instead of reusing the old objective.

> Saving in the goal editor can start a new turn immediately when the agent is idle. It is a start action, not only a configuration change.

A new message from you replaces the saved objective, except when you selected a goal for that next message. The Stop button interrupts the current turn and pauses automatic continuation. A new task starts a new run in the selected mode.

## A quieter timeline

Automatic follow-ups appear as compact rows such as `Keep going · Turn 4`. Tap a row to read the full instructions. The agent still receives the complete message. Drive does not collapse your ordinary messages or agent replies.

The pill shows when a run is paused, completed, blocked, or retrying. Timeline cards record mode changes and terminal states, such as completion or a blocker.

## Commands

Use `/drive` in the conversation as an alternative to the controls:

```text
/drive keep
/drive keep Fix the parser and run its tests
/drive relentless Improve the mobile layout and test edge cases
/drive status
/drive pause
/drive resume
/drive normal
```

`keep` and `relentless` select a mode. With an explicit objective, they start work when the agent is idle. `status` adds the objective, state, completed-turn count, and reason to the timeline. `pause` stops follow-ups, `resume` restarts a saved run, and `normal` disables automatic continuation.

## Persistence and retries

Drive stores run state and completion declarations in agent metadata on the selected host. When a saved session opens again, Drive schedules recovery for active work. It does not open closed agents in the background.

Temporary provider errors trigger retries after 5 seconds. The delay grows to a maximum of 5 minutes, with no retry-count limit. Permanent errors block the run. Drive respects pending permission requests and does not automatically approve them.

Drive reads agent metadata and recent user messages. Continuation prompts go to the same agent through your configured provider. The plugin itself sends no data to another service.

## Local development

Clone the repository and install its dependencies:

```sh
git clone https://github.com/cemreefe/paseo-drive-plugin.git
cd paseo-drive-plugin
npm ci
npm run typecheck
npm test
```

To install your local copy, pass its absolute path:

```sh
paseo plugin install "$PWD"
```

After an edit, typecheck and reload the plugin:

```sh
npm run typecheck
npm test
paseo plugin reload paseo-drive
```

Use a local installation for development. Do not edit a Git-managed installation because plugin updates replace its files.

## Inspiration

Drive takes its three-mode approach from the sister project `jep`. The existing [Goal Mode plugin](https://github.com/37chengshan/goal-mode) informed the persistent-objective and run-control design. Drive uses the current Paseo plugin API and explicit completion through an agent tool.
