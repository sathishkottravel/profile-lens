import { MOCK_REPLIES } from '../data/mock-replies';
import { AssistantRequest, EMPTY_SOURCES, ProfileSources } from '../models/chat.models';
import { chunkText, MockAssistant, pickTopic } from './mock-assistant';

const janeUrl: ProfileSources = { url: 'https://example.com/jane', documents: [] };
const req = (question: string, sources: ProfileSources = janeUrl): AssistantRequest => ({
  question,
  sources,
  history: [],
});

async function collect(iter: AsyncIterable<string>): Promise<string> {
  let out = '';
  for await (const chunk of iter) out += chunk;
  return out;
}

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

  it('streams a skills reply that mentions the source, progressively', async () => {
    vi.useFakeTimers();
    const assistant = new MockAssistant(25);
    const chunks: string[] = [];
    const run = (async () => {
      for await (const c of assistant.stream(req('What are their key skills?'), new AbortController().signal))
        chunks.push(c);
    })();

    await vi.advanceTimersByTimeAsync(25 * 3);
    expect(chunks.length).toBe(3);
    await vi.runAllTimersAsync();
    await run;

    const text = chunks.join('');
    expect(text).toContain('example.com/jane');
    expect(text).toContain('| Area | Skills | Level |');
  });

  it('asks for a source when none is set', () => {
    expect(new MockAssistant().reply(req('What are their key skills?', EMPTY_SOURCES))).toBe(
      MOCK_REPLIES['no-source'],
    );
  });

  it('stops yielding as soon as it is aborted', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const chunks: string[] = [];
    const run = (async () => {
      for await (const c of new MockAssistant(25).stream(req('skills'), controller.signal))
        chunks.push(c);
    })();

    await vi.advanceTimersByTimeAsync(25 * 2);
    controller.abort();
    await run;
    expect(chunks.length).toBe(2);
  });

  it('chunks text without losing characters', () => {
    const text = 'Hello  **world**\n\n- item';
    expect(chunkText(text).join('')).toBe(text);
  });

  it('makes no network calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const text = await collect(new MockAssistant(0).stream(req('hi'), new AbortController().signal));
    expect(text).toBe(new MockAssistant().reply(req('hi')));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    xhrSpy.mockRestore();
  });
});
