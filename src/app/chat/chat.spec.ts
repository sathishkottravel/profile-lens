import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PkComposer } from '@prompt-kit/composer';
import { Chat } from './chat';
import { ChatStore } from './state/chat-store';
import { BROWSER_STORAGE } from './infrastructure/browser-storage';
import { ChatApiService } from './infrastructure/chat-api/chat-api.service';
import { MockChatApi } from './infrastructure/chat-api/mock-chat-api';
import { MemoryStorage } from './testing/memory-storage';
import { flush, ManualChatApi, urlCitation } from './testing/manual-chat-api';

function file(name: string, size = 1000): File {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('Chat workspace', () => {
  let fixture: ComponentFixture<Chat>;
  let el: HTMLElement;
  let store: ChatStore;
  let assistant: ManualChatApi;

  const sendButton = () => el.querySelector<HTMLButtonElement>('button[aria-label="Send message"]');
  const stopButton = () => el.querySelector<HTMLButtonElement>('button[aria-label="Stop generating"]');
  const composer = () => fixture.debugElement.query(By.directive(PkComposer)).componentInstance as PkComposer;

  async function typeAndSend(text: string) {
    composer().value.set(text);
    await fixture.whenStable();
    sendButton()!.click();
    await flush();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    assistant = new ManualChatApi();
    TestBed.configureTestingModule({ providers: [{ provide: ChatApiService, useValue: assistant }] });
    fixture = TestBed.createComponent(Chat);
    el = fixture.nativeElement as HTMLElement;
    store = TestBed.inject(ChatStore);
    await fixture.whenStable();
  });

  it('renders the shell: sidebar history, header, welcome screen and composer', () => {
    expect(el.querySelector('app-chat-sidebar pk-conversation-list')).toBeTruthy();
    expect(el.querySelector('app-chat-header')).toBeTruthy();
    expect(el.querySelector('app-chat-welcome')).toBeTruthy();
    expect(el.querySelector('pk-composer textarea')).toBeTruthy();
  });

  it('sending swaps the welcome screen for the thread', async () => {
    await typeAndSend('What are their key skills?');
    expect(el.querySelector('app-chat-welcome')).toBeNull();
    expect(el.querySelector('app-chat-thread [data-testid="user-turn"]')?.textContent).toContain(
      'What are their key skills?',
    );
  });

  it('shows thinking, then streaming, then the Sources row', async () => {
    store.setProfileUrl('https://example.com/jane');
    await typeAndSend('What are their key skills?');
    expect(el.querySelector('[data-testid="agent-status"][data-phase="thinking"]')).toBeTruthy();
    expect(stopButton()).toBeTruthy();

    assistant.push('Strong ');
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="agent-status"][data-phase="thinking"]')).toBeNull();
    expect(el.querySelector('[data-testid="reply-sources"]')).toBeNull();

    assistant.cite(urlCitation(store.sources()[0].id, 'https://example.com/jane'));
    assistant.end();
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="reply-sources"]')?.textContent).toContain('example.com');
    expect(sendButton()).toBeTruthy();
  });

  it('blocks the composer with a hint while the latest reply awaits approval', async () => {
    await typeAndSend('Draft an intro email');
    assistant.emit({ type: 'approval-request', request: { approvalId: 'apr_1', title: 'Send email' } });
    assistant.end('approval');
    await flush();
    await fixture.whenStable();

    const hint = el.querySelector('[data-testid="approval-hint"]')!;
    expect(hint.textContent).toContain('Approve or reject the pending request');
    composer().value.set('Another question');
    await fixture.whenStable();
    expect(sendButton()!.disabled).toBe(true);
    expect(el.querySelector('pk-composer textarea')?.getAttribute('aria-describedby')).toContain('approval-hint');

    [...el.querySelectorAll<HTMLButtonElement>('[data-testid="approval-card"] button')].find((b) => b.textContent?.trim() === 'Reject')!.click();
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="approval-hint"]')).toBeNull();
  });

  it('stop while thinking ends the reply with no text', async () => {
    await typeAndSend('question');
    stopButton()!.click();
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="agent-status"][data-phase="thinking"]')).toBeNull();
    expect(store.messages().at(-1)).toMatchObject({ status: 'stopped', content: '' });
    expect(sendButton()).toBeTruthy();
  });

  it('shows stop while generating; stop keeps the partial reply and restores send', async () => {
    await typeAndSend('question');
    assistant.push('Partial ');
    await flush();
    await fixture.whenStable();

    expect(sendButton()).toBeNull();
    stopButton()!.click();
    await flush();
    await fixture.whenStable();

    expect(stopButton()).toBeNull();
    expect(sendButton()).toBeTruthy();
    expect(store.messages().at(-1)).toMatchObject({ status: 'stopped', content: 'Partial ' });
    expect(el.textContent).toContain('Response stopped.');
  });

  it('blocks sending while a reply is generating', async () => {
    await typeAndSend('first');
    composer().value.set('second');
    await fixture.whenStable();

    const textarea = el.querySelector('pk-composer textarea')!;
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await flush();

    expect(store.messages().filter((m) => m.role === 'user')).toHaveLength(1);
    expect(assistant.requests).toHaveLength(1);
  });

  it('send is disabled for whitespace-only input', async () => {
    composer().value.set('   ');
    await fixture.whenStable();
    expect(sendButton()!.disabled).toBe(true);
  });

  it('files picked in the composer attach, and rejections show a dismissible alert', async () => {
    await typeAndSend('hi');
    assistant.end();
    await flush();

    composer().filesPicked.emit([file('jane-cv.pdf'), file('tool.exe')]);
    await fixture.whenStable();

    expect(el.querySelector('pk-composer pk-attachment-chip')?.textContent).toContain('jane-cv.pdf');
    const alert = el.querySelector('[data-testid="file-notices"]')!;
    expect(alert.textContent).toContain('tool.exe');

    alert.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="file-notices"]')).toBeNull();
  });
});

describe('Chat workspace with the mock assistant and saved history', () => {
  let storage: MemoryStorage;

  async function open() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatApiService, useValue: new MockChatApi(0, 0, 0) },
        { provide: BROWSER_STORAGE, useValue: storage },
      ],
    });
    const fixture = TestBed.createComponent(Chat);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, store: TestBed.inject(ChatStore) };
  }

  async function settle(fixture: ComponentFixture<Chat>, store: ChatStore) {
    for (let i = 0; i < 2000 && store.isGenerating(); i++) await flush(1);
    await fixture.whenStable();
  }

  beforeEach(() => (storage = new MemoryStorage()));

  it('"simulate error" fails part-way, and Retry produces a complete cited reply', async () => {
    const { fixture, el, store } = await open();
    store.setProfileUrl('https://example.com/jane');
    store.send('What are their skills? simulate error');
    await settle(fixture, store);

    const error = el.querySelector('[data-testid="reply-error"]')!;
    expect(error).toBeTruthy();
    const partial = store.messages().at(-1)!.content;
    expect(partial.length).toBeGreaterThan(0);
    expect(el.querySelector('button[aria-label="Send message"]')).toBeTruthy();

    [...error.querySelectorAll('button')].find((b) => b.textContent?.includes('Retry'))!.click();
    await settle(fixture, store);

    const reply = store.messages().at(-1)!;
    expect(reply.status).toBe('done');
    expect(reply.content.length).toBeGreaterThan(partial.length);
    expect(el.querySelector('[data-testid="reply-error"]')).toBeNull();
    expect(el.querySelector('[data-testid="reply-sources"]')?.textContent).toContain('example.com');
  });

  it('history survives re-opening the app with the same storage', async () => {
    const first = await open();
    first.store.setProfileUrl('https://example.com/jane');
    first.store.send('Who is this person?');
    await settle(first.fixture, first.store);

    const second = await open();
    expect(second.el.textContent).toContain('Who is this person?');
    second.store.select(second.store.conversations()[0].id);
    await second.fixture.whenStable();
    expect(second.el.querySelector('[data-testid="reply-sources"]')?.textContent).toContain('example.com');
  });
});

describe('Chat disclaimer', () => {
  it.each([
    ['mock', 'Sample data. Answers are mocked and no files leave your browser.'],
    ['backend', 'Answers are AI-generated and may be inaccurate. Attached files stay in your browser.'],
  ] as const)('describes %s mode', async (mode, text) => {
    TestBed.configureTestingModule({ providers: [{ provide: ChatApiService, useValue: new ManualChatApi(null, mode) }] });
    const fixture = TestBed.createComponent(Chat);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="disclaimer"]')?.textContent?.trim()).toBe(text);
  });
});
