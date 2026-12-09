import {
  describeSources,
  displayUrl,
  documentsOf,
  hasSources,
  ProfileSource,
  profileUrlOf,
  readySourceId,
  sourceLabel,
} from './chat.models';

const url: ProfileSource = { id: 's1', kind: 'url', url: 'https://www.linkedin.com/in/jane-doe/' };
const cv: ProfileSource = {
  id: 's2',
  kind: 'document',
  attachment: { id: 'a1', name: 'jane-cv.pdf', size: 240_000 },
};
const notes: ProfileSource = {
  id: 's3',
  kind: 'document',
  attachment: { id: 'a2', name: 'notes.md', size: 1_000 },
};

describe('chat models', () => {
  it('finds the profile URL and the documents in a source list', () => {
    expect(profileUrlOf([cv, url])).toBe('https://www.linkedin.com/in/jane-doe/');
    expect(profileUrlOf([cv])).toBeNull();
    expect(documentsOf([url, cv, notes]).map((d) => d.name)).toEqual(['jane-cv.pdf', 'notes.md']);
  });

  it('reports whether there are any sources', () => {
    expect(hasSources([])).toBe(false);
    expect(hasSources([cv])).toBe(true);
  });

  it('shortens URLs for display', () => {
    expect(displayUrl('https://www.linkedin.com/in/jane-doe/')).toBe('linkedin.com/in/jane-doe');
    expect(displayUrl('http://sam-lee.dev')).toBe('sam-lee.dev');
    expect(sourceLabel(cv)).toBe('jane-cv.pdf');
  });

  it('describes sources URL first, joined in plain English', () => {
    expect(describeSources([])).toBeNull();
    expect(describeSources([cv])).toBe('jane-cv.pdf');
    expect(describeSources([cv, url])).toBe('linkedin.com/in/jane-doe and jane-cv.pdf');
    expect(describeSources([cv, notes, url])).toBe(
      'linkedin.com/in/jane-doe, jane-cv.pdf and notes.md',
    );
  });

  it('gives the backend id of a URL only when that backend has finished reading it', () => {
    const read = (status: 'ingesting' | 'ready' | 'failed', backend = 'https://api.dev', sourceId?: string): ProfileSource => ({
      ...url,
      ingestion: { backend, status, sourceId },
    } as ProfileSource);
    expect(readySourceId(read('ready', 'https://api.dev', 'src_1'), 'https://api.dev')).toBe('src_1');
    expect(readySourceId(read('ready', 'mock', 'src_1'), 'https://api.dev')).toBeNull();
    expect(readySourceId(read('ingesting', 'https://api.dev', 'src_1'), 'https://api.dev')).toBeNull();
    expect(readySourceId(read('failed', 'https://api.dev', 'src_1'), 'https://api.dev')).toBeNull();
    expect(readySourceId(read('ready'), 'https://api.dev')).toBeNull();
    expect(readySourceId(url, 'https://api.dev')).toBeNull();
    expect(readySourceId(cv, 'https://api.dev')).toBeNull();
  });
});
