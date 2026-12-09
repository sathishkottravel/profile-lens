/**
 * Reads a Server-Sent Events body and yields each event's `data` (multi-line data joined with
 * "\n"). `event:`, `id:` and `retry:` fields are ignored. Comment lines (`:` pings) yield nothing
 * but still call `onActivity`, so keep-alive pings reset idle timeouts.
 */
export async function* readSseData(
  body: ReadableStream<Uint8Array>,
  onActivity: () => void = () => {},
): AsyncIterable<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let data: string[] = [];

  function* takeLines(final: boolean): Generator<string> {
    // Split on CRLF, LF or CR; keep a trailing partial line (or a lone trailing CR) for later.
    const pattern = /\r\n|\n|\r/g;
    let start = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(buffer))) {
      if (!final && match[0] === '\r' && match.index === buffer.length - 1) break;
      yield buffer.slice(start, match.index);
      start = match.index + match[0].length;
    }
    buffer = buffer.slice(start);
    if (final && buffer) {
      yield buffer;
      buffer = '';
    }
  }

  function* handle(line: string): Generator<string> {
    if (line === '') {
      if (data.length) yield data.join('\n');
      data = [];
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') data.push(value);
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      onActivity();
      buffer += decoder.decode(value, { stream: true });
      for (const line of takeLines(false)) yield* handle(line);
    }
    buffer += decoder.decode();
    for (const line of takeLines(true)) yield* handle(line);
    // A final event without its blank line still counts.
    yield* handle('');
  } finally {
    reader.releaseLock();
  }
}
