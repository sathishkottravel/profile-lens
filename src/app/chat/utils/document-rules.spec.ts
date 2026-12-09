import type { Attachment } from '../models/chat.models';
import { checkDocuments, MAX_DOCUMENT_BYTES } from './document-rules';

function fakeFile(name: string, size: number): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const existingDoc = (id: string): Attachment => ({ id, name: `${id}.pdf`, size: 10 });

describe('document-rules', () => {
  it('accepts a CV and keeps its name and size', () => {
    const { accepted, rejections } = checkDocuments([], [fakeFile('jane-cv.pdf', 240 * 1024)]);
    expect(rejections).toEqual([]);
    expect(accepted).toHaveLength(1);
    expect(accepted[0]).toMatchObject({
      kind: 'document',
      attachment: { name: 'jane-cv.pdf', size: 240 * 1024 },
    });
    expect(accepted[0].attachment.file).toBeInstanceOf(File);
  });

  it.each(['cv.PDF', 'cv.doc', 'cv.docx', 'notes.txt', 'readme.md'])('accepts %s', (name) => {
    expect(checkDocuments([], [fakeFile(name, 10)]).accepted).toHaveLength(1);
  });

  it('rejects unsupported types', () => {
    const { accepted, rejections } = checkDocuments([], [fakeFile('setup.exe', 10)]);
    expect(accepted).toEqual([]);
    expect(rejections[0]).toMatch(/only PDF, DOC, DOCX, TXT or MD/);
  });

  it('rejects files over 10 MB', () => {
    const { rejections } = checkDocuments([], [fakeFile('big.pdf', 25 * 1024 * 1024)]);
    expect(rejections[0]).toMatch(/10 MB or smaller/);
    expect(checkDocuments([], [fakeFile('edge.pdf', MAX_DOCUMENT_BYTES)]).accepted).toHaveLength(1);
  });

  it('enforces the 3-document limit across existing and new files', () => {
    const existing = [existingDoc('a'), existingDoc('b')];
    const { accepted, rejections } = checkDocuments(existing, [
      fakeFile('c.pdf', 10),
      fakeFile('d.pdf', 10),
    ]);
    expect(accepted.map((d) => d.attachment.name)).toEqual(['c.pdf']);
    expect(rejections[0]).toMatch(/up to 3 documents/);
  });
});
