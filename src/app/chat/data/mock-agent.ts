/*
 * Agent events for mock mode: what a tool-using assistant observably does around its reply
 * (status, a tool call, retrieved passages, citations with markers, diagnostics), plus the
 * trigger phrases that exercise approvals, a failing tool and structured output.
 */
import type { ReplyEvent, ReplyRequest } from '../infrastructure/chat-api/chat-api.service';
import { describeSources, displayUrl, hasSources, ProfileSource, sourceLabel } from '../models/chat.models';

export const SIMULATE_APPROVAL = /simulate-approval/i;
export const SIMULATE_TOOL_ERROR = /simulate-tool-error/i;
export const SIMULATE_TABLE = /simulate-table/i;

/** The model mock mode answers with when none was chosen. */
export const MOCK_DEFAULT_MODEL = 'mock:fast';

let nextTrace = 0;
let nextApproval = 0;
let nextTool = 0;

const toolId = () => `mock-tool-${nextTool++}`;

/** Puts the `[1]` citation marker at the end of the reply's first line. */
export function withMarker(text: string): string {
  const end = text.indexOf('\n');
  const first = end === -1 ? text : text.slice(0, end);
  const rest = end === -1 ? '' : text.slice(end);
  const marked = /[.:]$/.test(first) ? `${first.slice(0, -1)} [1]${first.slice(-1)}` : `${first} [1]`;
  return marked + rest;
}

/** The status and tool call that open a reply drawing on the sources, up to the tool's start. */
export function openingEvents(sources: readonly ProfileSource[], question: string, failing: boolean) {
  const label = describeSources(sources) ?? 'the profile';
  const id = toolId();
  const start: ReplyEvent[] = [
    { type: 'status', status: 'retrieving', label: `Searching ${label}` },
    failing
      ? { type: 'tool-start', toolCallId: id, name: 'fetch_page', label: `Reading ${label}`, input: { url: label } }
      : { type: 'tool-start', toolCallId: id, name: 'search_profile', label: `Reading ${label}`, input: { query: question, source: label } },
  ];
  const end: ReplyEvent[] = failing
    ? [{ type: 'tool-end', toolCallId: id, status: 'error', errorText: 'Page not reachable (simulated tool error).' }]
    : [
        { type: 'tool-end', toolCallId: id, status: 'ok', output: { matches: 2, source: label } },
        {
          type: 'retrieval',
          toolCallId: id,
          references: [
            { sourceId: sources[0].id, snippet: `${sourceLabel(sources[0])}: headline and current role`, score: 0.91, location: 'Headline' },
            { sourceId: sources[0].id, snippet: `${sourceLabel(sources[0])}: skills and experience section`, score: 0.84, location: 'Experience' },
          ],
        },
      ];
  return { start, end: [...end, { type: 'status', status: 'writing' } as ReplyEvent] };
}

/** Citations of every source; the first carries marker 1, matching the `[1]` in the text. */
export function citationEvents(sources: readonly ProfileSource[]): ReplyEvent[] {
  return sources.map((source, i): ReplyEvent => {
    const base =
      source.kind === 'url'
        ? { sourceId: source.id, title: displayUrl(source.url), url: source.url }
        : { sourceId: source.id, title: source.attachment.name };
    return { type: 'citation', citation: i === 0 ? { ...base, marker: 1 } : base };
  });
}

/** Mock trace id, the model asked for, and token counts estimated as characters / 4. */
export function diagnosticsEvent(request: ReplyRequest, replyText: string): ReplyEvent {
  const prompt = request.question.length + request.history.reduce((n, m) => n + m.content.length, 0);
  const inputTokens = Math.ceil(prompt / 4);
  const outputTokens = Math.ceil(replyText.length / 4);
  return {
    type: 'diagnostics',
    traceId: `mock-tr-${nextTrace++}`,
    model: request.model ?? MOCK_DEFAULT_MODEL,
    usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
  };
}

/** The text and approval request of a reply that pauses for a decision. */
export function approvalDraft(sources: readonly ProfileSource[]): { text: string; request: ReplyEvent } {
  const who = hasSources(sources) ? `**${describeSources(sources)}**` : 'this person';
  return {
    text: `Here is a short intro email for ${who}:\n\n> Hi, I came across your profile and would love to compare notes on design systems. Would you be open to a 20-minute call?\n\nShall I send it?`,
    request: {
      type: 'approval-request',
      request: {
        approvalId: `mock-apr-${nextApproval++}`,
        title: 'Send outreach email',
        description: 'The assistant wants to send this email on your behalf.',
        action: 'send_email',
        severity: 'warning',
        parameters: [
          { label: 'to', value: 'hello@example.com' },
          { label: 'subject', value: 'Comparing notes on design systems' },
        ],
      },
    },
  };
}

/** What follows a decision: the action and a confirmation, or an acknowledgement. */
export function approvalContinuation(decision: 'approve' | 'reject'): { before: ReplyEvent[]; text: string } {
  if (decision === 'reject') {
    return { before: [], text: "\n\nUnderstood, I won't send it. Let me know if you'd like to change the draft." };
  }
  const id = toolId();
  return {
    before: [
      { type: 'tool-start', toolCallId: id, name: 'send_email', label: 'Sending the email', input: { to: 'hello@example.com' } },
      { type: 'tool-end', toolCallId: id, status: 'ok', output: { sent: true, messageId: `mock-msg-${id}` } },
    ],
    text: '\n\nDone, the email was sent (simulated, nothing left your browser).',
  };
}

/** The structured blocks `simulate-table` adds after the reply text. */
export function structuredEvents(): ReplyEvent[] {
  return [
    {
      type: 'structured',
      block: {
        kind: 'table',
        title: 'Experience',
        columns: ['Company', 'Role', 'Years'],
        rows: [
          ['Acme Analytics', 'Staff Engineer', '2022 to present'],
          ['Northwind Labs', 'Senior Engineer', '2018 to 2022'],
          ['Contoso', 'Software Engineer', '2015 to 2018'],
        ],
      },
    },
    {
      type: 'structured',
      block: {
        kind: 'key-value',
        title: 'Profile facts',
        items: [
          { label: 'Location', value: 'Berlin, Germany' },
          { label: 'Languages', value: 'English, German' },
        ],
      },
    },
    {
      type: 'structured',
      block: {
        kind: 'json',
        title: 'Extracted data',
        data: { name: 'Jane Doe', skills: ['Angular', 'TypeScript', 'Design systems'], yearsOfExperience: 9 },
      },
    },
  ];
}
