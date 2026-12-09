import { Citation, displayUrl, ProfileSource } from '../models/chat.models';

/** What an assistant says about a source it drew on: its id plus optional preview text. */
export interface CitedSource {
  sourceId: string;
  title?: string;
  snippet?: string;
}

export const URL_CITATION_DESCRIPTION = 'Public profile page provided for this conversation.';
export const DOCUMENT_CITATION_DESCRIPTION = 'Attached CV, read in your browser only.';

/**
 * Builds a reply's citation of one of the conversation's sources. The label and link always come
 * from the source itself, never from the assistant. Returns null for an unknown source.
 */
export function toCitation(
  cited: CitedSource,
  sources: readonly ProfileSource[],
  id: string,
): Citation | null {
  const source = sources.find((s) => s.id === cited.sourceId);
  if (!source) return null;
  if (source.kind === 'url') {
    return {
      id,
      sourceId: source.id,
      kind: 'url',
      label: new URL(source.url).hostname.replace(/^www\./, ''),
      href: source.url,
      title: cited.title || displayUrl(source.url),
      description: cited.snippet || URL_CITATION_DESCRIPTION,
    };
  }
  return {
    id,
    sourceId: source.id,
    kind: 'document',
    label: source.attachment.name,
    title: cited.title || source.attachment.name,
    description: cited.snippet || DOCUMENT_CITATION_DESCRIPTION,
  };
}
