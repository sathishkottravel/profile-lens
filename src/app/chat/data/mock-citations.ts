import { Citation, displayUrl, ProfileSource } from '../models/chat.models';

/** Builds the citations a mock reply carries: one per profile source, in source order. */
export function citationsFor(sources: readonly ProfileSource[], replyId: string): Citation[] {
  return sources.map((source, i) =>
    source.kind === 'url'
      ? {
          id: `${replyId}-cite-${i}`,
          sourceId: source.id,
          kind: 'url',
          label: new URL(source.url).hostname.replace(/^www\./, ''),
          href: source.url,
          title: displayUrl(source.url),
          description: 'Public profile page provided for this conversation.',
        }
      : {
          id: `${replyId}-cite-${i}`,
          sourceId: source.id,
          kind: 'document',
          label: source.attachment.name,
          title: source.attachment.name,
          description: 'Attached CV, read in your browser only.',
        },
  );
}
