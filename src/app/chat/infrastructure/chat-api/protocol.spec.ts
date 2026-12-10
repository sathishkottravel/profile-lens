import { ChatApiError } from './errors';
import { parseEvent, parseIngestionStatus, parseModelList } from './protocol';

const parse = (value: unknown) => parseEvent(JSON.stringify(value));

function protocolError(fn: () => unknown): ChatApiError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ChatApiError);
    return e as ChatApiError;
  }
  throw new Error('expected a protocol error');
}

describe('parseEvent', () => {
  it('parses every known event type', () => {
    expect(parse({ type: 'text-delta', delta: 'Hi' })).toEqual({ type: 'text-delta', delta: 'Hi' });
    expect(parse({ type: 'citation', citation: { sourceId: 's1', title: 'Jane', url: 'https://x.dev', extra: 1 } })).toEqual({
      type: 'citation',
      citation: { sourceId: 's1', title: 'Jane', url: 'https://x.dev' },
    });
    expect(parse({ type: 'tool-start', toolCallId: 't1', name: 'fetch_page', label: 'Reading x.dev' })).toEqual({
      type: 'tool-start',
      toolCallId: 't1',
      name: 'fetch_page',
      label: 'Reading x.dev',
    });
    expect(parse({ type: 'tool-start', toolCallId: 't1', name: 'fetch_page' })).toEqual({
      type: 'tool-start',
      toolCallId: 't1',
      name: 'fetch_page',
    });
    expect(parse({ type: 'tool-end', toolCallId: 't1', status: 'ok' })).toEqual({ type: 'tool-end', toolCallId: 't1', status: 'ok' });
    expect(parse({ type: 'done' })).toEqual({ type: 'done' });
    expect(parse({ type: 'done', finishReason: 'length' })).toEqual({ type: 'done', finishReason: 'length' });
    expect(parse({ type: 'error', code: 'rate_limited', message: 'slow down', retryable: true })).toEqual({
      type: 'error',
      code: 'rate_limited',
      message: 'slow down',
      retryable: true,
    });
  });

  it('degrades an unknown error code to a retryable internal error', () => {
    expect(parse({ type: 'error', code: 'quota_exhausted_v9' })).toEqual({ type: 'error', code: 'internal', retryable: true });
  });

  it('returns null for unknown event types', () => {
    expect(parse({ type: 'reasoning-delta', delta: '…' })).toBeNull();
  });

  it.each([
    ['not json', '{oops'],
    ['no type', JSON.stringify({ delta: 'x' })],
    ['array', JSON.stringify([1])],
    ['text-delta without text', JSON.stringify({ type: 'text-delta' })],
    ['citation without source', JSON.stringify({ type: 'citation', citation: { title: 'x' } })],
    ['citation with numeric title', JSON.stringify({ type: 'citation', citation: { sourceId: 's', title: 1 } })],
    ['tool-start without name', JSON.stringify({ type: 'tool-start', toolCallId: 't' })],
    ['tool-end with odd status', JSON.stringify({ type: 'tool-end', toolCallId: 't', status: 'maybe' })],
    ['done with odd reason', JSON.stringify({ type: 'done', finishReason: 'tired' })],
    ['error with string retryable', JSON.stringify({ type: 'error', code: 'internal', retryable: 'yes' })],
  ])('rejects %s as a retryable protocol error', (_, data) => {
    const error = protocolError(() => parseEvent(data));
    expect(error.code).toBe('protocol');
    expect(error.retryable).toBe(true);
  });
});

describe('parseIngestionStatus', () => {
  it('accepts a valid status and drops unknown fields', () => {
    expect(parseIngestionStatus({ sourceId: 'src_1', status: 'ready', pages: 3 })).toEqual({ sourceId: 'src_1', status: 'ready' });
    expect(parseIngestionStatus({ sourceId: 'src_1', status: 'failed', error: '404' })).toEqual({
      sourceId: 'src_1',
      status: 'failed',
      error: '404',
    });
  });

  it.each([null, {}, { sourceId: 1, status: 'ready' }, { sourceId: 's', status: 'done' }])(
    'rejects %j',
    (value) => {
      expect(protocolError(() => parseIngestionStatus(value)).code).toBe('protocol');
    },
  );
});

describe('docs/backend-protocol.md example transcript', () => {
  // Kept identical to the transcript in docs/backend-protocol.md.
  const TRANSCRIPT = [
    '{"type":"tool-start","toolCallId":"t1","name":"search_profile","label":"Reading linkedin.com"}',
    '{"type":"tool-end","toolCallId":"t1","status":"ok"}',
    '{"type":"text-delta","delta":"Jane\'s strongest skills are "}',
    '{"type":"text-delta","delta":"**Angular** and **TypeScript**."}',
    '{"type":"citation","citation":{"sourceId":"src_7f3a","title":"Jane Doe – LinkedIn","snippet":"Senior front-end engineer"}}',
    '{"type":"done","finishReason":"stop"}',
  ];

  it('parses every documented event', () => {
    const events = TRANSCRIPT.map(parseEvent);
    expect(events.map((e) => e?.type)).toEqual(['tool-start', 'tool-end', 'text-delta', 'text-delta', 'citation', 'done']);
  });
});

describe('parseEvent (agent extension)', () => {
  it('parses each new event', () => {
    expect(parse({ type: 'status', status: 'retrieving', label: 'Searching' })).toEqual({
      type: 'status',
      status: 'retrieving',
      label: 'Searching',
    });
    expect(
      parse({
        type: 'retrieval',
        toolCallId: 't1',
        references: [{ sourceId: 's1', snippet: 'Led the team', title: 'Jane', score: 0.82, location: '§2', x: 1 }],
      }),
    ).toEqual({
      type: 'retrieval',
      toolCallId: 't1',
      references: [{ sourceId: 's1', snippet: 'Led the team', title: 'Jane', score: 0.82, location: '§2' }],
    });
    expect(
      parse({
        type: 'approval-request',
        approvalId: 'apr_1',
        title: 'Send outreach email',
        severity: 'warning',
        parameters: [{ label: 'to', value: 'jane@example.com' }],
      }),
    ).toEqual({
      type: 'approval-request',
      request: {
        approvalId: 'apr_1',
        title: 'Send outreach email',
        severity: 'warning',
        parameters: [{ label: 'to', value: 'jane@example.com' }],
      },
    });
    expect(parse({ type: 'structured', block: { kind: 'table', title: 'T', columns: ['a'], rows: [['1']] } })).toEqual({
      type: 'structured',
      block: { kind: 'table', title: 'T', columns: ['a'], rows: [['1']] },
    });
    expect(parse({ type: 'structured', block: { kind: 'key-value', items: [{ label: 'L', value: 'V' }] } })).toEqual({
      type: 'structured',
      block: { kind: 'key-value', items: [{ label: 'L', value: 'V' }] },
    });
    expect(parse({ type: 'structured', block: { kind: 'json', data: { a: [1] } } })).toEqual({
      type: 'structured',
      block: { kind: 'json', data: { a: [1] } },
    });
    expect(
      parse({ type: 'diagnostics', traceId: 'tr_42', model: 'anthropic:claude-sonnet-5-5', usage: { inputTokens: 1200, outputTokens: 300 } }),
    ).toEqual({
      type: 'diagnostics',
      traceId: 'tr_42',
      model: 'anthropic:claude-sonnet-5-5',
      usage: { inputTokens: 1200, outputTokens: 300 },
    });
  });

  it('parses the new optional fields on existing events', () => {
    expect(parse({ type: 'tool-start', toolCallId: 't1', name: 'search', input: { query: 'skills' } })).toEqual({
      type: 'tool-start',
      toolCallId: 't1',
      name: 'search',
      input: { query: 'skills' },
    });
    expect(parse({ type: 'tool-end', toolCallId: 't1', status: 'error', errorText: 'Page not reachable' })).toEqual({
      type: 'tool-end',
      toolCallId: 't1',
      status: 'error',
      errorText: 'Page not reachable',
    });
    expect(parse({ type: 'tool-end', toolCallId: 't1', status: 'ok', output: { matches: 2 } })).toEqual({
      type: 'tool-end',
      toolCallId: 't1',
      status: 'ok',
      output: { matches: 2 },
    });
    expect(parse({ type: 'citation', citation: { sourceId: 's1', marker: 1 } })).toEqual({
      type: 'citation',
      citation: { sourceId: 's1', marker: 1 },
    });
    expect(parse({ type: 'done', awaiting: 'approval' })).toEqual({ type: 'done', awaiting: 'approval' });
  });

  it('ignores reasoning events and structured blocks of an unknown kind or bad shape', () => {
    expect(parse({ type: 'reasoning', text: 'private thoughts' })).toBeNull();
    expect(parse({ type: 'structured', block: { kind: 'chart', series: [] } })).toBeNull();
    expect(parse({ type: 'structured', block: { kind: 'table', columns: 'a', rows: [] } })).toBeNull();
  });

  it.each([
    ['status with an unknown phase', { type: 'status', status: 'pondering' }],
    ['retrieval whose references is not a list', { type: 'retrieval', references: 'x' }],
    ['retrieval reference without snippet', { type: 'retrieval', references: [{ sourceId: 's1' }] }],
    ['approval-request without title', { type: 'approval-request', approvalId: 'a' }],
    ['approval-request with a bad severity', { type: 'approval-request', approvalId: 'a', title: 't', severity: 'scary' }],
    ['approval-request with bad parameters', { type: 'approval-request', approvalId: 'a', title: 't', parameters: [{ label: 1 }] }],
    ['diagnostics with negative tokens', { type: 'diagnostics', usage: { inputTokens: -1 } }],
    ['diagnostics with a numeric trace id', { type: 'diagnostics', traceId: 42 }],
    ['citation with a bad marker', { type: 'citation', citation: { sourceId: 's', marker: 0 } }],
    ['tool-end with a numeric errorText', { type: 'tool-end', toolCallId: 't', status: 'error', errorText: 1 }],
    ['done with a bad awaiting', { type: 'done', awaiting: 'input' }],
  ])('rejects %s', (_name, value) => {
    expect(protocolError(() => parse(value)).code).toBe('protocol');
  });
});

describe('parseModelList', () => {
  it('parses a model list', () => {
    expect(
      parseModelList({ default: 'a:1', models: [{ id: 'a:1', default: true }, { id: 'b:2', default: false, extra: 1 }] }),
    ).toEqual({ default: 'a:1', models: [{ id: 'a:1', default: true }, { id: 'b:2', default: false }] });
  });

  it('rejects a malformed list', () => {
    expect(protocolError(() => parseModelList({ models: [] })).code).toBe('protocol');
    expect(protocolError(() => parseModelList({ default: 'a', models: [{ name: 'x' }] })).code).toBe('protocol');
  });
});

describe('docs/backend-protocol.md agent extension transcript', () => {
  // Kept identical to the `data:` lines of the "Agent extension" example transcript.
  const TRANSCRIPT = [
    '{"type":"status","status":"retrieving","label":"Searching the profile"}',
    '{"type":"tool-start","toolCallId":"t1","name":"search_profile","label":"Searching the profile","input":{"query":"current role"}}',
    '{"type":"tool-end","toolCallId":"t1","status":"ok","output":{"matches":2}}',
    '{"type":"retrieval","toolCallId":"t1","references":[{"sourceId":"src_7f3a","snippet":"Senior front-end engineer at Acme","score":0.82}]}',
    '{"type":"status","status":"writing"}',
    '{"type":"text-delta","delta":"Jane leads Acme\'s front-end team [1]. Here is a draft."}',
    '{"type":"citation","citation":{"sourceId":"src_7f3a","title":"Jane Doe – LinkedIn","marker":1}}',
    '{"type":"approval-request","approvalId":"apr_1","title":"Send outreach email","action":"send_email","severity":"warning","parameters":[{"label":"to","value":"jane@example.com"},{"label":"subject","value":"Hello from ProfileLens"}]}',
    '{"type":"diagnostics","traceId":"tr_42","model":"anthropic:claude-sonnet-5-5","usage":{"inputTokens":1200,"outputTokens":300,"totalTokens":1500}}',
    '{"type":"done","awaiting":"approval"}',
    '{"type":"tool-start","toolCallId":"t2","name":"send_email","label":"Sending the email","input":{"to":"jane@example.com"}}',
    '{"type":"tool-end","toolCallId":"t2","status":"ok","output":{"sent":true}}',
    '{"type":"text-delta","delta":" The email was sent."}',
    '{"type":"structured","block":{"kind":"key-value","title":"Sent","items":[{"label":"To","value":"jane@example.com"}]}}',
    '{"type":"done","finishReason":"stop"}',
  ];

  it('parses every documented event line', () => {
    const events = TRANSCRIPT.map(parseEvent);
    expect(events.every((e) => e !== null)).toBe(true);
    expect(events.map((e) => e?.type)).toContain('approval-request');
    expect(events.filter((e) => e?.type === 'done')).toEqual([
      { type: 'done', awaiting: 'approval' },
      { type: 'done', finishReason: 'stop' },
    ]);
  });
});
