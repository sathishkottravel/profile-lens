import { ChatApiError } from './errors';
import { parseEvent, parseIngestionStatus } from './protocol';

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
