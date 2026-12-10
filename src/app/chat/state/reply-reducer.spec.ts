import type { ReplyEvent } from '../infrastructure/chat-api/chat-api.service';
import { Message, ProfileSource } from '../models/chat.models';
import {
  applyEvent,
  capJson,
  initialState,
  liveStatus,
  MAX_RETRIEVALS,
  MAX_TOOL_JSON,
  ReplyState,
  stopRunningSteps,
} from './reply-reducer';

const SOURCES: ProfileSource[] = [
  { id: 'src-url', kind: 'url', url: 'https://example.com/jane' },
  { id: 'src-cv', kind: 'document', attachment: { id: 'a1', name: 'jane-cv.pdf', size: 10 } },
];
const ctx = { sources: SOURCES, now: 1000 };

const reply = (): Message => ({ id: 'r1', role: 'assistant', content: '', status: 'pending', createdAt: new Date(0) });

function run(events: ReplyEvent[], start: ReplyState = initialState(reply())): ReplyState {
  return events.reduce((state, event, i) => applyEvent(state, event, { ...ctx, now: 1000 + i * 100 }), start);
}

describe('applyEvent', () => {
  it('appends text and marks the reply as streaming', () => {
    const { reply } = run([
      { type: 'text-delta', delta: 'Hi ' },
      { type: 'text-delta', delta: 'there' },
    ]);
    expect(reply).toMatchObject({ content: 'Hi there', status: 'streaming' });
  });

  it('records tool steps from start to end, with input, output and duration', () => {
    const { reply } = run([
      { type: 'tool-start', toolCallId: 't1', name: 'search_profile', label: 'Searching the profile', input: { query: 'skills' } },
      { type: 'tool-end', toolCallId: 't1', status: 'ok', output: { matches: 2 } },
    ]);
    expect(reply.steps).toEqual([
      {
        id: 't1',
        name: 'search_profile',
        label: 'Searching the profile',
        state: 'done',
        input: { query: 'skills' },
        output: { matches: 2 },
        startedAt: 1000,
        endedAt: 1100,
      },
    ]);
  });

  it('records a failed tool with its error text', () => {
    const { reply } = run([
      { type: 'tool-start', toolCallId: 't1', name: 'fetch_page' },
      { type: 'tool-end', toolCallId: 't1', status: 'error', errorText: 'Page not reachable' },
    ]);
    expect(reply.steps?.[0]).toMatchObject({ state: 'error', errorText: 'Page not reachable' });
  });

  it('ignores a repeated tool start and the end of an unknown tool', () => {
    const { reply } = run([
      { type: 'tool-start', toolCallId: 't1', name: 'a' },
      { type: 'tool-start', toolCallId: 't1', name: 'b' },
      { type: 'tool-end', toolCallId: 'nope', status: 'ok' },
    ]);
    expect(reply.steps).toHaveLength(1);
    expect(reply.steps?.[0]).toMatchObject({ name: 'a', state: 'running' });
  });

  it('cuts off tool input and output longer than 4 KB and marks them truncated', () => {
    const big = { text: 'x'.repeat(MAX_TOOL_JSON) };
    const { reply } = run([
      { type: 'tool-start', toolCallId: 't1', name: 'a', input: big },
      { type: 'tool-end', toolCallId: 't1', status: 'ok', output: big },
    ]);
    const step = reply.steps![0];
    expect(step.inputTruncated).toBe(true);
    expect(step.outputTruncated).toBe(true);
    expect(typeof step.input).toBe('string');
    expect((step.input as string).length).toBe(MAX_TOOL_JSON + 1);
    expect(capJson({ a: 1 })).toEqual({ value: { a: 1 }, truncated: false });
  });

  it('keeps retrieved passages of known sources only, with their label, capped at 10', () => {
    const refs = Array.from({ length: 12 }, (_, i) => ({ sourceId: 'src-url', snippet: `s${i}` }));
    const { reply } = run([
      {
        type: 'retrieval',
        references: [
          { sourceId: 'unknown', snippet: 'dropped' },
          { sourceId: 'src-cv', snippet: 'From the CV', score: 0.9, location: 'p. 2' },
        ],
      },
      { type: 'retrieval', references: refs },
    ]);
    expect(reply.retrievals).toHaveLength(MAX_RETRIEVALS);
    expect(reply.retrievals?.[0]).toEqual({
      sourceId: 'src-cv',
      label: 'jane-cv.pdf',
      snippet: 'From the CV',
      score: 0.9,
      location: 'p. 2',
    });
    expect(reply.retrievals?.[1]).toEqual({ sourceId: 'src-url', label: 'example.com/jane', snippet: 's0' });
  });

  it('keeps citations once each, with their marker', () => {
    const { reply } = run([
      { type: 'citation', citation: { sourceId: 'src-url', title: 'Jane' } },
      { type: 'citation', citation: { sourceId: 'src-url', marker: 1 } },
      { type: 'citation', citation: { sourceId: 'nope', marker: 2 } },
    ]);
    expect(reply.citations).toEqual([expect.objectContaining({ sourceId: 'src-url', title: 'Jane', marker: 1 })]);
  });

  it('records an approval request with defaults', () => {
    const { reply } = run([{ type: 'approval-request', request: { approvalId: 'apr_1', title: 'Send email' } }]);
    expect(reply.approval).toEqual({ id: 'apr_1', title: 'Send email', severity: 'info', parameters: [] });
  });

  it('appends structured blocks in order', () => {
    const { reply } = run([
      { type: 'structured', block: { kind: 'json', data: 1 } },
      { type: 'structured', block: { kind: 'key-value', items: [] } },
    ]);
    expect(reply.blocks?.map((b) => b.kind)).toEqual(['json', 'key-value']);
  });

  it('merges diagnostics and derives the total tokens', () => {
    const { reply } = run([
      { type: 'diagnostics', traceId: 'tr_42' },
      { type: 'diagnostics', model: 'anthropic:claude-sonnet-5-5', usage: { inputTokens: 1200, outputTokens: 300 } },
    ]);
    expect(reply.diagnostics).toEqual({
      traceId: 'tr_42',
      model: 'anthropic:claude-sonnet-5-5',
      inputTokens: 1200,
      outputTokens: 300,
      totalTokens: 1500,
    });
  });

  it('does not mutate its input', () => {
    const start = initialState(reply());
    const frozen = JSON.stringify(start);
    run([{ type: 'text-delta', delta: 'x' }, { type: 'tool-start', toolCallId: 't', name: 'n' }], start);
    expect(JSON.stringify(start)).toBe(frozen);
  });
});

describe('liveStatus', () => {
  const phases = (events: ReplyEvent[]) => {
    const out = [liveStatus(initialState(reply()))];
    let state = initialState(reply());
    for (const event of events) {
      state = applyEvent(state, event, ctx);
      out.push(liveStatus(state));
    }
    return out;
  };

  it('derives Thinking, then Writing, for a v1-only stream', () => {
    expect(phases([{ type: 'text-delta', delta: 'a' }]).map((s) => s.phase)).toEqual(['thinking', 'writing']);
  });

  it('follows status events, tool calls and text', () => {
    const seen = phases([
      { type: 'status', status: 'retrieving', label: 'Searching' },
      { type: 'tool-start', toolCallId: 't1', name: 'search_profile', label: 'Searching the profile' },
      { type: 'tool-end', toolCallId: 't1', status: 'ok' },
      { type: 'text-delta', delta: 'a' },
    ]);
    expect(seen).toEqual([
      { phase: 'thinking' },
      { phase: 'retrieving', label: 'Searching' },
      { phase: 'calling-tool', label: 'Searching the profile' },
      { phase: 'retrieving', label: 'Searching' },
      { phase: 'writing' },
    ]);
  });

  it('labels an unlabelled tool by its name', () => {
    expect(phases([{ type: 'tool-start', toolCallId: 't', name: 'search_web' }]).at(-1)).toEqual({
      phase: 'calling-tool',
      label: 'Using search_web',
    });
  });
});

describe('stopRunningSteps', () => {
  it('marks running steps as stopped and leaves the others', () => {
    const { reply } = run([
      { type: 'tool-start', toolCallId: 't1', name: 'a' },
      { type: 'tool-end', toolCallId: 't1', status: 'ok' },
      { type: 'tool-start', toolCallId: 't2', name: 'b' },
    ]);
    expect(stopRunningSteps(reply, 5000).steps?.map((s) => [s.state, s.endedAt])).toEqual([
      ['done', 1100],
      ['stopped', 5000],
    ]);
    const plain = { ...reply, steps: undefined };
    expect(stopRunningSteps(plain)).toBe(plain);
  });
});
