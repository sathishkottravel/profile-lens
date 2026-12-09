import { createMockConversations } from './mock-conversations';

describe('createMockConversations', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const seeds = createMockConversations(now);

  it('seeds five conversations, each with a source and a cited exchange', () => {
    expect(seeds).toHaveLength(5);
    for (const c of seeds) {
      expect(c.sources.length).toBeGreaterThan(0);
      const [question, reply] = c.messages;
      expect(question).toMatchObject({ role: 'user', status: 'done', sources: c.sources });
      expect(reply).toMatchObject({ role: 'assistant', status: 'done' });
      expect(reply.citations?.map((x) => x.sourceId)).toEqual(c.sources.map((s) => s.id));
    }
  });

  it('cites a URL with its domain and link, and a CV by name without a link', () => {
    const url = seeds[0].messages[1].citations![0];
    expect(url).toMatchObject({ kind: 'url', label: 'linkedin.com', href: 'https://www.linkedin.com/in/jane-doe' });
    const cv = seeds.find((c) => c.sources[0].kind === 'document')!.messages[1].citations![0];
    expect(cv).toMatchObject({ kind: 'document', label: 'alex-morgan-cv.pdf' });
    expect(cv.href).toBeUndefined();
  });

  it('uses unique ids for every source', () => {
    const ids = seeds.flatMap((c) => c.sources.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('marks sample URLs as already read in mock mode', () => {
    const urls = seeds.flatMap((c) => c.sources).filter((s) => s.kind === 'url');
    expect(urls.length).toBeGreaterThan(0);
    for (const s of urls) expect(s.ingestion).toEqual({ backend: 'mock', status: 'ready', sourceId: s.id });
  });
});
