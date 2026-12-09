/** Stable failure codes shared by the wire protocol and the app. */
export const CHAT_ERROR_CODES = [
  'invalid_request',
  'source_unavailable',
  'rate_limited',
  'unavailable',
  'timeout',
  'internal',
  'protocol',
] as const;

export type ChatErrorCode = (typeof CHAT_ERROR_CODES)[number];

export function isChatErrorCode(value: unknown): value is ChatErrorCode {
  return typeof value === 'string' && (CHAT_ERROR_CODES as readonly string[]).includes(value);
}

/**
 * A classified chat API failure. `detail` is the backend's own message, for logs only: it is never
 * shown to the user.
 */
export class ChatApiError extends Error {
  constructor(
    readonly code: ChatErrorCode,
    readonly retryable: boolean,
    readonly detail?: string,
  ) {
    super(`Chat API error: ${code}${detail ? ` (${detail})` : ''}`);
    this.name = 'ChatApiError';
  }
}

/** Classifies an unsuccessful HTTP status. */
export function fromHttpStatus(status: number, detail?: string): ChatApiError {
  if (status === 429) return new ChatApiError('rate_limited', true, detail);
  if (status >= 500) return new ChatApiError('unavailable', true, detail);
  return new ChatApiError('invalid_request', false, detail);
}

/** Any thrown value as a `ChatApiError`; unknown failures are retryable `internal` errors. */
export function toChatApiError(error: unknown): ChatApiError {
  if (error instanceof ChatApiError) return error;
  return new ChatApiError('internal', true, error instanceof Error ? error.message : String(error));
}
