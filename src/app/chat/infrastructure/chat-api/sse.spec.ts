import { readSseData } from './sse';

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>, onActivity?: () => void): Promise<string[]> {
  const out: string[] = [];
  for await (const data of readSseData(stream, onActivity)) out.push(data);
  return out;
}

describe('readSseData', () => {
  it('yields one payload per event', async () => {
    expect(await collect(streamOf('data: {"a":1}\n\ndata: {"b":2}\n\n'))).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('reassembles events split across chunks, including inside a UTF-8 character', async () => {
    const bytes = new TextEncoder().encode('data: héllo\n\n');
    const encoder = { a: bytes.slice(0, 8), b: bytes.slice(8) };
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(encoder.a);
        c.enqueue(encoder.b);
        c.close();
      },
    });
    expect(await collect(stream)).toEqual(['héllo']);
    expect(await collect(streamOf('da', 'ta: x', '\n', '\ndata: y\n\n'))).toEqual(['x', 'y']);
  });

  it('accepts CRLF and CR line endings, even when CRLF is split', async () => {
    expect(await collect(streamOf('data: a\r\n\r\ndata: b\r\rdata: c\r', '\n\r\n'))).toEqual(['a', 'b', 'c']);
  });

  it('joins multi-line data with newlines and ignores other fields', async () => {
    expect(await collect(streamOf('event: message\nid: 7\ndata: one\ndata:two\nretry: 10\n\n'))).toEqual(['one\ntwo']);
  });

  it('skips comments and empty events but reports them as activity', async () => {
    const activity = vi.fn();
    expect(await collect(streamOf(': ping\n\n', '\n\n', 'data: x\n\n'), activity)).toEqual(['x']);
    expect(activity).toHaveBeenCalledTimes(3);
  });

  it('yields a final event that is missing its blank line', async () => {
    expect(await collect(streamOf('data: last'))).toEqual(['last']);
  });
});
