import type { Attachment, DocumentSource } from '../models/chat.models';

export const MAX_DOCUMENTS = 3;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'txt', 'md'] as const;
/** For `<input type="file" accept>`. */
export const DOCUMENT_ACCEPT = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(',');

export interface DocumentCheck {
  accepted: DocumentSource[];
  rejections: string[];
}

let nextId = 0;

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/**
 * Applies the type, size and count rules to newly picked files. Nothing is read or uploaded.
 * `existing` are the documents already attached to the conversation.
 */
export function checkDocuments(
  existing: readonly Attachment[],
  incoming: readonly File[],
): DocumentCheck {
  const accepted: DocumentSource[] = [];
  const rejections: string[] = [];

  for (const file of incoming) {
    if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) {
      rejections.push(`${file.name}: only PDF, DOC, DOCX, TXT or MD files can be attached.`);
    } else if (file.size > MAX_DOCUMENT_BYTES) {
      rejections.push(`${file.name}: files must be 10 MB or smaller.`);
    } else if (existing.length + accepted.length >= MAX_DOCUMENTS) {
      rejections.push(`${file.name}: you can attach up to ${MAX_DOCUMENTS} documents.`);
    } else {
      const id = `doc-${Date.now().toString(36)}-${nextId++}`;
      accepted.push({
        id: `src-${id}`,
        kind: 'document',
        attachment: { id, name: file.name, size: file.size, mimeType: file.type || undefined, file },
      });
    }
  }
  return { accepted, rejections };
}
