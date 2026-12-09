import type { Attachment } from '@prompt-kit/attachment-preview';
import type { Conversation } from '@prompt-kit/conversation-list';

export type MessageRole = 'user' | 'assistant';

/** `streaming` while a reply is arriving, `stopped` if the user cut it short. */
export type MessageStatus = 'streaming' | 'done' | 'stopped';

/** A CV or other document attached in the browser. Never uploaded or parsed. */
export interface DocumentSource extends Attachment {
  /** The in-memory file, when attached in this session (seeded mock data has none). */
  file?: File;
}

/** Who the conversation is about. */
export interface ProfileSources {
  url: string | null;
  documents: readonly DocumentSource[];
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  /** Plain text for user messages, Markdown for assistant replies. */
  content: string;
  status: MessageStatus;
  createdAt: Date;
  /** Snapshot of the sources in effect when a user message was sent. */
  sources?: ProfileSources;
}

/** A conversation as shown in the history list, plus its thread and sources. */
export interface ChatConversation extends Conversation {
  updatedAt: Date;
  sources: ProfileSources;
  messages: readonly ChatMessage[];
}

/** What the assistant is asked to answer. */
export interface AssistantRequest {
  question: string;
  sources: ProfileSources;
  /** Earlier messages, oldest first, for context. */
  history: readonly ChatMessage[];
}

export const EMPTY_SOURCES: ProfileSources = { url: null, documents: [] };

/** Short human label for the sources, e.g. "linkedin.com/in/jane-doe and jane-cv.pdf". */
export function describeSources(sources: ProfileSources): string | null {
  const parts: string[] = [];
  if (sources.url) parts.push(sources.url.replace(/^https?:\/\//, '').replace(/\/$/, ''));
  parts.push(...sources.documents.map((d) => d.name));
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function hasSources(sources: ProfileSources): boolean {
  return !!sources.url || sources.documents.length > 0;
}
