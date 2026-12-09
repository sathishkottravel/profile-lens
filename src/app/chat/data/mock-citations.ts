import { Citation, ProfileSource } from '../models/chat.models';
import { toCitation } from '../utils/citations';

/** Builds the citations a mock reply carries: one per profile source, in source order. */
export function citationsFor(sources: readonly ProfileSource[], replyId: string): Citation[] {
  return sources.map((source, i) => toCitation({ sourceId: source.id }, sources, `${replyId}-cite-${i}`)!);
}
