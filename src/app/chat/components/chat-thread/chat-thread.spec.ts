import { TestBed } from '@angular/core/testing';
import { ChatStore } from '../../services/chat-store';
import { ASSISTANT_CLIENT } from '../../services/mock-assistant';
import { flush, ManualAssistant } from '../../testing/manual-assistant';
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
});
