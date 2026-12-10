# reply-diagnostics Specification

## Purpose
Gives developers and curious users a per-reply view of how a reply was produced (trace ID, model, latency and token usage), so they can debug, compare models and correlate replies with backend traces.

## Requirements

### Requirement: Collapsible diagnostics per reply
Each finished, stopped, failed or awaiting-approval assistant reply SHALL offer a collapsed "Details" control. Expanding it SHALL show the diagnostics known for that reply, and collapsing it SHALL hide them again. The control SHALL be operable by keyboard and SHALL expose its expanded state. Diagnostics SHALL NOT be shown while the reply is still pending or streaming.

#### Scenario: Open diagnostics
- **WHEN** the user expands "Details" under a finished reply
- **THEN** a panel shows the reply's trace ID, model, latency and token usage

### Requirement: Diagnostics content
The panel SHALL show the following, each only when known:

- the trace ID, with a copy action;
- the model id;
- time to first token and total time, measured by the app;
- input, output and total tokens, as reported by the assistant.

Values that are not known SHALL be shown as "—". Diagnostics SHALL be saved with the reply.

#### Scenario: Backend reports usage
- **WHEN** a reply's diagnostics event reports trace ID `tr_42`, model `anthropic:claude-sonnet-5-5`, 1,200 input tokens and 300 output tokens
- **THEN** the panel shows `tr_42` with a copy action, that model, 1,200 / 300 / 1,500 tokens, and the measured latencies

#### Scenario: Backend reports nothing
- **WHEN** a protocol v1 backend sends no diagnostics event
- **THEN** the panel shows the measured latencies and the model that was requested, and shows "—" for the trace ID and tokens

#### Scenario: Copy trace ID
- **WHEN** the user activates copy next to the trace ID
- **THEN** `tr_42` is placed on the clipboard and the action confirms it
