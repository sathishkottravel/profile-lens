import { ChatApiError, fromHttpStatus, isChatErrorCode, toChatApiError } from './errors';

describe('fromHttpStatus', () => {
  it.each([
    [400, 'invalid_request', false],
    [404, 'invalid_request', false],
    [413, 'invalid_request', false],
    [422, 'invalid_request', false],
    [429, 'rate_limited', true],
    [500, 'unavailable', true],
    [503, 'unavailable', true],
  ] as const)('classifies HTTP %i as %s (retryable: %s)', (status, code, retryable) => {
    const error = fromHttpStatus(status, 'body');
    expect(error.code).toBe(code);
    expect(error.retryable).toBe(retryable);
    expect(error.detail).toBe('body');
  });
});

describe('toChatApiError', () => {
  it('keeps a ChatApiError and wraps anything else as a retryable internal error', () => {
    const original = new ChatApiError('timeout', true);
    expect(toChatApiError(original)).toBe(original);
    const wrapped = toChatApiError(new Error('kaboom'));
    expect(wrapped).toMatchObject({ code: 'internal', retryable: true, detail: 'kaboom' });
  });
});

describe('isChatErrorCode', () => {
  it('recognises only known codes', () => {
    expect(isChatErrorCode('rate_limited')).toBe(true);
    expect(isChatErrorCode('nope')).toBe(false);
    expect(isChatErrorCode(42)).toBe(false);
  });
});
