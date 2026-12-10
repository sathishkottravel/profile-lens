import { TestBed } from '@angular/core/testing';
import { ChatStore } from '../../state/chat-store';
import { ChatApiService } from '../../infrastructure/chat-api/chat-api.service';
import { flush, ManualChatApi, urlCitation } from '../../testing/manual-chat-api';
import { ChatThread } from './chat-thread';

const RICH_REPLY = `Intro paragraph.

- one
- two

| A | B |
| --- | --- |
| 1 | 2 |

\`\`\`ts
const x = 1;
\`\`\`

<script>window.__pwned = true</script><img src="x" onerror="window.__pwned = true">

[site](https://example.com)`;

describe('ChatThread', () => {
  let assistant: ManualChatApi;

  async function setup(question: string) {
    TestBed.configureTestingModule({ providers: [{ provide: ChatApiService, useValue: assistant }] });
    const store = TestBed.inject(ChatStore);
    store.setProfileUrl('https://example.com/jane');
    store.send(question);
    const fixture = TestBed.createComponent(ChatThread);
    await flush();
    await fixture.whenStable();
    return { fixture, store, el: fixture.nativeElement as HTMLElement };
  }

  it('renders the user message literally', async () => {
    assistant = new ManualChatApi('ok');
    const { el } = await setup('**bold** <b>tag</b>');
    const user = el.querySelector('[data-testid="user-turn"]')!;
    expect(user.textContent).toContain('**bold** <b>tag</b>');
    expect(user.querySelector('b, strong')).toBeNull();
  });

  it('renders assistant Markdown and strips unsafe markup', async () => {
    assistant = new ManualChatApi(RICH_REPLY);
    const { el } = await setup('tell me');
    const reply = el.querySelector('[data-testid="assistant-turn"] .pl-markdown')!;

    expect(reply.querySelector('ul li')).toBeTruthy();
    expect(reply.querySelector('table td')?.textContent).toBe('1');
    expect(reply.querySelector('pre code')?.textContent).toContain('const x = 1;');
    expect(reply.querySelector('script')).toBeNull();
    expect(reply.querySelector('[onerror]')).toBeNull();
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();

    const link = reply.querySelector('a[href^="https://example.com"]')!;
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('copy puts the reply Markdown on the clipboard', async () => {
    assistant = new ManualChatApi('Copy **me**');
    const { fixture, el } = await setup('q');
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    el.querySelector<HTMLButtonElement>('[data-testid="assistant-turn"] button[aria-label="Copy"]')!.click();
    await flush();
    await fixture.whenStable();

    expect(write).toHaveBeenCalledWith('Copy **me**');
    expect(el.querySelector('[aria-label="Copied"]')).toBeTruthy();
  });

  it('regenerate replaces the latest reply', async () => {
    assistant = new ManualChatApi('first answer');
    const { fixture, el, store } = await setup('q');
    const firstId = store.messages()[1].id;

    el.querySelector<HTMLButtonElement>('pk-message-actions-bar button[aria-label="Regenerate"]')!.click();
    await flush();
    await fixture.whenStable();

    expect(store.messages()).toHaveLength(2);
    expect(store.messages()[1].id).not.toBe(firstId);
    expect(assistant.requests).toHaveLength(2);
    expect(el.querySelectorAll('[data-testid="assistant-turn"]')).toHaveLength(1);
  });

  it('hides actions while a reply streams', async () => {
    assistant = new ManualChatApi();
    const { fixture, el } = await setup('q');
    assistant.push('partial ');
    await flush();
    await fixture.whenStable();

    expect(el.querySelector('[data-testid="assistant-turn"]')?.textContent).toContain('partial');
    expect(el.querySelector('pk-message-actions-bar')).toBeNull();
    expect(el.querySelector('button[aria-label="Copy"]')).toBeNull();
  });

  it('shows a "Thinking…" status until the first text arrives', async () => {
    assistant = new ManualChatApi();
    const { fixture, el } = await setup('q');
    const thinking = el.querySelector('[data-testid="agent-status"][data-phase="thinking"]')!;
    expect(thinking.textContent).toContain('Thinking…');
    expect(thinking.getAttribute('role')).toBe('status');

    assistant.push('First words');
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="agent-status"][data-phase="thinking"]')).toBeNull();
    expect(el.querySelector('[data-testid="assistant-turn"]')?.textContent).toContain('First words');
  });

  it('shows sources only once the reply has finished', async () => {
    assistant = new ManualChatApi();
    const { fixture, el, store } = await setup('q');
    assistant.push('Answer ');
    assistant.cite(urlCitation(store.sources()[0].id, 'https://example.com/jane'));
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="reply-sources"]')).toBeNull();

    assistant.end();
    await flush();
    await fixture.whenStable();
    const sources = el.querySelector('[data-testid="reply-sources"]')!;
    expect(sources.textContent).toContain('Sources');
    expect(sources.querySelector('a')?.getAttribute('href')).toBe('https://example.com/jane');
  });

  it('a failed reply keeps its text and offers Retry, which starts a new reply', async () => {
    assistant = new ManualChatApi();
    const { fixture, el, store } = await setup('q');
    assistant.push('Partial ');
    assistant.fail();
    await flush();
    await fixture.whenStable();

    const turn = el.querySelector('[data-testid="assistant-turn"]')!;
    expect(turn.textContent).toContain('Partial');
    const error = turn.querySelector('[data-testid="reply-error"]')!;
    expect(error.textContent).toContain('Something went wrong');
    expect(el.querySelector('pk-message-actions-bar')).toBeNull();

    [...error.querySelectorAll('button')].find((b) => b.textContent?.includes('Retry'))!.click();
    await flush();
    await fixture.whenStable();
    expect(assistant.requests.map((r) => r.attempt)).toEqual([1, 2]);
    expect(store.messages()).toHaveLength(2);
    expect(el.querySelector('[data-testid="reply-error"]')).toBeNull();
    expect(el.querySelector('[data-testid="agent-status"][data-phase="thinking"]')).toBeTruthy();
  });

  it('offers Retry only on the latest failed reply', async () => {
    assistant = new ManualChatApi();
    const { fixture, el, store } = await setup('q');
    assistant.fail();
    await flush();
    store.send('again');
    assistant.push('fine');
    assistant.end();
    await flush();
    await fixture.whenStable();

    const errors = el.querySelectorAll('[data-testid="reply-error"]');
    expect(errors).toHaveLength(1);
    expect(errors[0].textContent).not.toContain('Retry');
  });

  it('shows what the assistant is doing under the reply, then removes it', async () => {
    assistant = new ManualChatApi();
    const { fixture, el } = await setup('q');
    assistant.toolStart('t1', 'Reading example.com');
    await flush();
    await fixture.whenStable();
    const activity = el.querySelector('[data-testid="assistant-turn"] [data-testid="agent-status"]')!;
    expect(activity.textContent?.trim()).toBe('Calling a tool · Reading example.com…');
    expect(activity.getAttribute('data-phase')).toBe('calling-tool');
    expect(activity.getAttribute('role')).toBe('status');
    expect(activity.getAttribute('aria-live')).toBe('polite');

    assistant.toolEnd('t1');
    assistant.push('Answer');
    assistant.end();
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="agent-status"]')).toBeNull();
  });

  it('a non-retryable failure shows its message without Retry', async () => {
    assistant = new ManualChatApi();
    const { fixture, el } = await setup('q');
    assistant.fail('invalid_request', false);
    await flush();
    await fixture.whenStable();
    const error = el.querySelector('[data-testid="reply-error"]')!;
    expect(error.textContent).toContain("The assistant couldn't handle this request.");
    expect(error.textContent).not.toContain('Retry');
  });

  describe('execution status', () => {
    const status = (el: HTMLElement) => el.querySelector('[data-testid="agent-status"]');

    it('follows the phases: Retrieving, Calling a tool with its label, Writing, then is gone', async () => {
      assistant = new ManualChatApi();
      const { fixture, el } = await setup('q');
      const seen: (string | null | undefined)[] = [];
      const step = async (fn: () => void) => {
        fn();
        await flush();
        await fixture.whenStable();
        seen.push(status(el)?.textContent?.trim());
      };
      await step(() => assistant.emit({ type: 'status', status: 'retrieving' }));
      await step(() => assistant.emit({ type: 'tool-start', toolCallId: 't1', name: 'search_profile', label: 'Searching the profile' }));
      await step(() => assistant.emit({ type: 'tool-end', toolCallId: 't1', status: 'ok' }));
      await step(() => assistant.push('Answer'));
      expect(seen).toEqual(['Retrieving…', 'Calling a tool · Searching the profile…', 'Retrieving…', 'Writing…']);
      expect(status(el)?.getAttribute('aria-live')).toBe('polite');

      assistant.end();
      await flush();
      await fixture.whenStable();
      expect(status(el)).toBeNull();
    });

    it('falls back to Thinking, then Writing, for a v1 backend', async () => {
      assistant = new ManualChatApi();
      const { fixture, el } = await setup('q');
      expect(status(el)?.textContent?.trim()).toBe('Thinking…');
      assistant.push('Hi');
      await flush();
      await fixture.whenStable();
      expect(status(el)?.textContent?.trim()).toBe('Writing…');
    });
  });

  it('shows the agent details of a finished reply: steps, blocks, Details and an inline chip', async () => {
    assistant = new ManualChatApi();
    const { fixture, el, store } = await setup('q');
    const sourceId = store.sources()[0].id;
    assistant.emit(
      { type: 'tool-start', toolCallId: 't1', name: 'search_profile', input: { query: 'skills' } },
      { type: 'tool-end', toolCallId: 't1', status: 'ok', output: { matches: 1 } },
      { type: 'retrieval', references: [{ sourceId, snippet: 'Angular expert' }] },
    );
    assistant.push('Jane knows Angular [1]. See `arr[1]`.');
    assistant.emit(
      { type: 'citation', citation: { sourceId, title: 'Jane', marker: 1 } },
      { type: 'structured', block: { kind: 'key-value', title: 'Facts', items: [{ label: 'Location', value: 'Berlin' }] } },
      { type: 'diagnostics', traceId: 'tr_9' },
    );
    assistant.end();
    await flush();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));

    const turn = el.querySelector('[data-testid="assistant-turn"]')!;
    expect(turn.querySelector('[data-testid="agent-steps"]')?.textContent).toContain('search_profile');
    expect(turn.querySelector('[data-testid="structured-block"] dl')?.textContent).toContain('Berlin');
    expect(turn.querySelector('[data-testid="reply-diagnostics"]')).toBeTruthy();
    const chip = turn.querySelector('[data-testid="citation-chip"]')!;
    expect(chip.getAttribute('aria-label')).toBe('Source 1: example.com');
    expect(turn.querySelector('.pl-markdown code')?.textContent).toBe('arr[1]');
  });

  it('copies the reply text followed by its structured blocks', async () => {
    assistant = new ManualChatApi();
    const { fixture, el } = await setup('q');
    assistant.push('Roles:');
    assistant.emit({ type: 'structured', block: { kind: 'table', columns: ['Company', 'Role'], rows: [['Acme', 'Lead']] } });
    assistant.end();
    await flush();
    await fixture.whenStable();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    el.querySelector<HTMLButtonElement>('[data-testid="assistant-turn"] button[aria-label="Copy"]')!.click();
    await flush();
    expect(write).toHaveBeenCalledWith('Roles:\n\n| Company | Role |\n| --- | --- |\n| Acme | Lead |');
  });
});
