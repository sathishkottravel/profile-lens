import { MOCK_REPLIES } from '../data/mock-replies';
import { AssistantEvent, AssistantRequest, NO_SOURCES, ProfileSource } from '../models/chat.models';
import { chunkText, MockAssistant, pickTopic } from './mock-assistant';

const janeUrl: ProfileSource = { id: 's-url', kind: 'url', url: 'https://example.com/jane' };
const janeCv: ProfileSource = {
  id: 's-cv',
  kind: 'document',
  attachment: { id: 'a1', name: 'jane-cv.pdf', size: 240_000 },
};
const req = (
  question: string,
  sources: readonly ProfileSource[] = [janeUrl],
  attempt = 1,
): AssistantRequest => ({ question, sources, history: [], attempt });

async function collect(iter: AsyncIterable<AssistantEvent>): Promise<AssistantEvent[]> {
  const events: AssistantEvent[] = [];
  for await (const e of iter) events.push(e);
  return events;
}
const textOf = (events: AssistantEvent[]) =>
  events.map((e) => (e.type === 'text' ? e.text : '')).join('');
const citationsOf = (events: AssistantEvent[]) =>
  events.flatMap((e) => (e.type === 'citations' ? e.citations : []));

describe('MockAssistant', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ['What are their key skills?', 'skills'],
    ['Walk me through their work experience', 'experience'],
    ['What is their educational background?', 'education'],
    ['How can I contact them?', 'contact'],
    ['Summarize this person', 'summary'],
    ['Favourite colour?', 'generic'],
  ])('picks a topic for %j', (question, topic) => {
    expect(pickTopic(question)).toBe(topic);
  });

  it('waits before the first chunk, then streams a reply that mentions the source', async () => {
    vi.useFakeTimers();
    const assistant = new MockAssistant(25, 400);
    const events: AssistantEvent[] = [];
    const run = (async () => {
      for await (const e of assistant.stream(req('What are their key skills?'), new AbortController().signal))
        events.push(e);
    })();

    await vi.advanceTimersByTimeAsync(399);
    expect(events).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1 + 25 * 2);
    expect(events).toHaveLength(3);
    await vi.runAllTimersAsync();
    await run;

    const text = textOf(events);
    expect(text).toContain('example.com/jane');
    expect(text).toContain('| Area | Skills | Level |');
  });

  it('cites each source after the text: URL with a link, CV by name only', async () => {
    const events = await collect(
      new MockAssistant(0, 0).stream(req('skills', [janeUrl, janeCv]), new AbortController().signal),
    );
    expect(events.at(-1)?.type).toBe('citations');
    expect(citationsOf(events)).toEqual([
      expect.objectContaining({ sourceId: 's-url', kind: 'url', label: 'example.com', href: 'https://example.com/jane' }),
      expect.objectContaining({ sourceId: 's-cv', kind: 'document', label: 'jane-cv.pdf' }),
    ]);
    expect(citationsOf(events)[1].href).toBeUndefined();
  });

  it('asks for a source, without citations, when none is set', async () => {
    expect(new MockAssistant().reply(req('skills', NO_SOURCES))).toBe(MOCK_REPLIES['no-source']);
    const events = await collect(new MockAssistant(0, 0).stream(req('skills', NO_SOURCES), new AbortController().signal));
    expect(citationsOf(events)).toEqual([]);
  });

  it('fails part-way on the first attempt of a "simulate error" question, then succeeds on retry', async () => {
    const assistant = new MockAssistant(0, 0);
    const question = 'What are their skills? Simulate Error';
    const partial: AssistantEvent[] = [];
    await expect(
      (async () => {
        for await (const e of assistant.stream(req(question), new AbortController().signal)) partial.push(e);
      })(),
    ).rejects.toThrow('Simulated assistant failure');
    const full = chunkText(assistant.reply(req(question))).length;
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThan(full);
    expect(citationsOf(partial)).toEqual([]);

    const retry = await collect(assistant.stream(req(question, [janeUrl], 2), new AbortController().signal));
    expect(textOf(retry)).toBe(assistant.reply(req(question)));
    expect(citationsOf(retry)).toHaveLength(1);
  });

  it('stops yielding as soon as it is aborted', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const events: AssistantEvent[] = [];
    const run = (async () => {
      for await (const e of new MockAssistant(25, 25).stream(req('skills'), controller.signal)) events.push(e);
    })();

    await vi.advanceTimersByTimeAsync(25 * 2);
    controller.abort();
    await run;
    expect(events).toHaveLength(2);
  });

  it('chunks text without losing characters', () => {
    const text = 'Hello  **world**\n\n- item';
    expect(chunkText(text).join('')).toBe(text);
  });

  it('makes no network calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const events = await collect(new MockAssistant(0, 0).stream(req('hi'), new AbortController().signal));
    expect(textOf(events)).toBe(new MockAssistant().reply(req('hi')));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    xhrSpy.mockRestore();
  });
});
