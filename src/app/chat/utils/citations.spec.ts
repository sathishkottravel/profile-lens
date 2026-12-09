import { ProfileSource } from '../models/chat.models';
import { DOCUMENT_CITATION_DESCRIPTION, toCitation, URL_CITATION_DESCRIPTION } from './citations';

const url: ProfileSource = { id: 's-url', kind: 'url', url: 'https://www.linkedin.com/in/jane-doe' };
const cv: ProfileSource = { id: 's-cv', kind: 'document', attachment: { id: 'a1', name: 'jane-cv.pdf', size: 1 } };

describe('toCitation', () => {
  it('cites a URL by its domain, linking to the source URL with default preview text', () => {
    expect(toCitation({ sourceId: 's-url' }, [url, cv], 'c1')).toEqual({
      id: 'c1',
      sourceId: 's-url',
      kind: 'url',
      label: 'linkedin.com',
      href: 'https://www.linkedin.com/in/jane-doe',
      title: 'linkedin.com/in/jane-doe',
      description: URL_CITATION_DESCRIPTION,
    });
  });

  it("uses the assistant's title and snippet for the preview", () => {
    expect(toCitation({ sourceId: 's-url', title: 'Jane Doe – LinkedIn', snippet: 'Engineer' }, [url], 'c1')).toMatchObject({
      title: 'Jane Doe – LinkedIn',
      description: 'Engineer',
      href: 'https://www.linkedin.com/in/jane-doe',
    });
  });

  it('cites a document by name, without a link', () => {
    const citation = toCitation({ sourceId: 's-cv' }, [url, cv], 'c2');
    expect(citation).toEqual({
      id: 'c2',
      sourceId: 's-cv',
      kind: 'document',
      label: 'jane-cv.pdf',
      title: 'jane-cv.pdf',
      description: DOCUMENT_CITATION_DESCRIPTION,
    });
  });

  it('ignores sources the conversation does not have', () => {
    expect(toCitation({ sourceId: 'other' }, [url, cv], 'c3')).toBeNull();
  });
});
