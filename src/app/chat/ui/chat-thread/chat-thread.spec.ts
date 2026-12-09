import { TestBed } from '@angular/core/testing';
import { ChatStore } from '../../state/chat-store';
import { ASSISTANT_CLIENT } from '../../infrastructure/mock-assistant';
import { flush, ManualAssistant, urlCitation } from '../../testing/manual-assistant';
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
  let assistant: ManualAssistant;

  async function setup(question: string) {
    TestBed.configureTestingModule({ providers: [{ provide: ASSISTANT_CLIENT, useValue: assistant }] });
    const store = TestBed.inject(ChatStore);
    store.setProfileUrl('https://example.com/jane');
    store.send(question);
    const fixture = TestBed.createComponent(ChatThread);
    await flush();
    await fixture.whenStable();
    return { fixture, store, el: fixture.nativeElement as HTMLElement };
  }

  it('renders the user message literally', async () => {
    assistant = new ManualAssistant('ok');
    const { el } = await setup('**bold** <b>tag</b>');
    const user = el.querySelector('[data-testid="user-turn"]')!;
    expect(user.textContent).toContain('**bold** <b>tag</b>');
    expect(user.querySelector('b, strong')).toBeNull();
  });

  it('renders assistant Markdown and strips unsafe markup', async () => {
    assistant = new ManualAssistant(RICH_REPLY);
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
    assistant = new ManualAssistant('Copy **me**');
    const { fixture, el } = await setup('q');
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    el.querySelector<HTMLButtonElement>('[data-testid="assistant-turn"] button[aria-label="Copy"]')!.click();
    await flush();
    await fixture.whenStable();

    expect(write).toHaveBeenCalledWith('Copy **me**');
    expect(el.querySelector('[aria-label="Copied"]')).toBeTruthy();
  });

  it('regenerate replaces the latest reply', async () => {
    assistant = new ManualAssistant('first answer');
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
    assistant = new ManualAssistant();
    const { fixture, el } = await setup('q');
    assistant.push('partial ');
    await flush();
    await fixture.whenStable();

    expect(el.querySelector('[data-testid="assistant-turn"]')?.textContent).toContain('partial');
    expect(el.querySelector('pk-message-actions-bar')).toBeNull();
    expect(el.querySelector('button[aria-label="Copy"]')).toBeNull();
  });

  it('shows a "Thinking…" status until the first text arrives', async () => {
    assistant = new ManualAssistant();
    const { fixture, el } = await setup('q');
    const thinking = el.querySelector('[data-testid="thinking"]')!;
    expect(thinking.textContent).toContain('Thinking…');
    expect(thinking.getAttribute('role')).toBe('status');

    assistant.push('First words');
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="thinking"]')).toBeNull();
    expect(el.querySelector('[data-testid="assistant-turn"]')?.textContent).toContain('First words');
  });

  it('shows sources only once the reply has finished', async () => {
    assistant = new ManualAssistant();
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
    assistant = new ManualAssistant();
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
    expect(el.querySelector('[data-testid="thinking"]')).toBeTruthy();
  });

  it('offers Retry only on the latest failed reply', async () => {
    assistant = new ManualAssistant();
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
});
