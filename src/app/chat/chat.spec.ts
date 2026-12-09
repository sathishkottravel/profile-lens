import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PkComposer } from '@prompt-kit/composer';
import { Chat } from './chat';
import { ChatStore } from './services/chat-store';
import { ASSISTANT_CLIENT } from './services/mock-assistant';
import { flush, ManualAssistant } from './testing/manual-assistant';

function file(name: string, size = 1000): File {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('Chat workspace', () => {
  let fixture: ComponentFixture<Chat>;
  let el: HTMLElement;
  let store: ChatStore;
  let assistant: ManualAssistant;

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
    assistant = new ManualAssistant();
    TestBed.configureTestingModule({ providers: [{ provide: ASSISTANT_CLIENT, useValue: assistant }] });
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
