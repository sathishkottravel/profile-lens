/*
 * Chat feature models, shared by the ui, state and infrastructure layers.
 * Plain readonly data only: everything here can be saved to and restored from browser storage
 * (except `Attachment.file`, which is never stored).
 */

export type MessageRole = 'user' | 'assistant';

/**
 * Lifecycle of a message. User messages are always `done`. An assistant reply starts `pending`
 * (no text yet), becomes `streaming` when text arrives, and ends `done`, `stopped` (cancelled by
 * the user or interrupted by a reload) or `error`. A reply paused on an approval request is
 * `awaiting-approval` until the user decides; the decision resumes the same reply.
 */
export type MessageStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error' | 'awaiting-approval';

/**
 * A document attached in the browser. Its contents are never uploaded, parsed or stored.
 * `file` exists only for documents attached during this visit; restored documents are metadata.
 */
export interface Attachment {
  id: string;
  name: string;
  /** Size in bytes. */
  size: number;
  mimeType?: string;
  file?: File;
}

/** The `SourceIngestion.backend` of sources read in mock mode. */
export const MOCK_BACKEND = 'mock';

/** Progress of reading a profile URL for the assistant. */
export type IngestionProgress = 'ingesting' | 'ready' | 'failed';

/**
 * How far the assistant got reading a profile URL. Tied to the backend that read it (`'mock'` or the
 * backend URL): with a different backend the URL counts as not read yet.
 */
export interface SourceIngestion {
  backend: string;
  status: IngestionProgress;
  /** The backend's id for the source, once it has issued one. */
  sourceId?: string;
}

/** Something the conversation is about: a profile URL or an attached document. */
export type ProfileSource =
  | { id: string; kind: 'url'; url: string; ingestion?: SourceIngestion }
  | { id: string; kind: 'document'; attachment: Attachment };

export type UrlSource = Extract<ProfileSource, { kind: 'url' }>;
export type DocumentSource = Extract<ProfileSource, { kind: 'document' }>;

/**
 * A profile source that a reply draws on. Self-contained (it copies label and link), so it keeps
 * naming the source after the source is removed from the conversation.
 */
export interface Citation {
  id: string;
  sourceId: string;
  kind: ProfileSource['kind'];
  /** Short text shown in the Sources row: the domain or the file name. */
  label: string;
  /** Link target, for URL citations only. */
  href?: string;
  title: string;
  description: string;
  /** The `[n]` marker the reply text uses for this citation. */
  marker?: number;
}

// --- Agent details of a reply (observable execution events only, never model reasoning) ---------

export type ToolStepState = 'running' | 'done' | 'error' | 'stopped';

/** One tool call of a reply. `input` and `output` are JSON values, or a cut-off JSON string. */
export interface ToolStep {
  id: string;
  name: string;
  label?: string;
  state: ToolStepState;
  input?: unknown;
  output?: unknown;
  /** Set when `input` or `output` was too long and is kept as a cut-off JSON string. */
  inputTruncated?: boolean;
  outputTruncated?: boolean;
  errorText?: string;
  /** Epoch milliseconds. */
  startedAt: number;
  endedAt?: number;
}

/** A passage the agent retrieved from one of the conversation's sources. */
export interface Retrieval {
  sourceId: string;
  /** The source's label when the passage was retrieved. */
  label: string;
  snippet: string;
  score?: number;
  location?: string;
}

export type StructuredBlock =
  | { kind: 'table'; title?: string; columns: string[]; rows: string[][] }
  | { kind: 'key-value'; title?: string; items: { label: string; value: string }[] }
  | { kind: 'json'; title?: string; data: unknown };

export type ApprovalSeverity = 'info' | 'warning' | 'destructive';
export type ApprovalDecisionValue = 'approve' | 'reject';

/** An action the agent asked to take; `decision` is set once the user approves or rejects it. */
export interface ApprovalRequest {
  id: string;
  title: string;
  description?: string;
  action?: string;
  severity: ApprovalSeverity;
  parameters: { label: string; value: string }[];
  decision?: ApprovalDecisionValue;
}

/** How a reply was produced. Latencies are measured by the app; the rest is reported by the backend. */
export interface Diagnostics {
  traceId?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  /** Milliseconds from sending the request to the first text. */
  firstTokenMs?: number;
  /** Milliseconds from sending the request to the end of the stream. */
  totalMs?: number;
}

export interface Message {
  id: string;
  role: MessageRole;
  /** Plain text for user messages, Markdown for assistant replies. */
  content: string;
  status: MessageStatus;
  createdAt: Date;
  /** Snapshot of the sources in effect when a user message was sent. */
  sources?: readonly ProfileSource[];
  /** Sources an assistant reply draws on, set when the reply has finished. */
  citations?: readonly Citation[];
  /** User-facing reason, when `status` is `error`. */
  error?: string;
  /** Whether retrying a failed reply can help. A failed reply without it counts as retryable. */
  retryable?: boolean;
  /** Tool calls of an assistant reply, in the order they started. */
  steps?: readonly ToolStep[];
  /** Passages the reply's agent retrieved. */
  retrievals?: readonly Retrieval[];
  /** Structured output (tables, key-value lists, JSON), in the order received. */
  blocks?: readonly StructuredBlock[];
  /** The approval request the reply paused on, with its decision once made. */
  approval?: ApprovalRequest;
  diagnostics?: Diagnostics;
  /** The model id the reply was requested with; absent for the backend default. */
  requestedModel?: string;
}

/** A conversation with its sources and thread. */
export interface Conversation {
  id: string;
  title: string;
  /** Last user question, shown under the title in the history list. */
  preview: string;
  updatedAt: Date;
  sources: readonly ProfileSource[];
  messages: readonly Message[];
}

export const NO_SOURCES: readonly ProfileSource[] = [];

export function profileUrlOf(sources: readonly ProfileSource[]): string | null {
  return sources.find((s): s is UrlSource => s.kind === 'url')?.url ?? null;
}

export function documentsOf(sources: readonly ProfileSource[]): Attachment[] {
  return sources.filter((s): s is DocumentSource => s.kind === 'document').map((s) => s.attachment);
}

/** The backend id of a URL source that `backend` has finished reading, else null. */
export function readySourceId(source: ProfileSource, backend: string): string | null {
  if (source.kind !== 'url') return null;
  const ingestion = source.ingestion;
  return ingestion?.backend === backend && ingestion.status === 'ready' ? (ingestion.sourceId ?? null) : null;
}

export function hasSources(sources: readonly ProfileSource[]): boolean {
  return sources.length > 0;
}

/** A URL without its scheme and trailing slash, e.g. "linkedin.com/in/jane-doe". */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}

/** Short label for a source: its display URL or its file name. */
export function sourceLabel(source: ProfileSource): string {
  return source.kind === 'url' ? displayUrl(source.url) : source.attachment.name;
}

/** Human label for the sources, URL first, e.g. "linkedin.com/in/jane-doe and jane-cv.pdf". */
export function describeSources(sources: readonly ProfileSource[]): string | null {
  const parts = [...sources]
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'url' ? -1 : 1))
    .map(sourceLabel);
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
