import { TestBed } from '@angular/core/testing';
import { SUGGESTED_PROMPTS } from '../../data/mock-replies';
import { ChatStore } from '../../state/chat-store';
import { ChatApiService } from '../../infrastructure/chat-api/chat-api.service';
import { flush, ManualChatApi } from '../../testing/manual-chat-api';
import { ChatWelcome } from './chat-welcome';

describe('ChatWelcome', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: ChatApiService, useValue: new ManualChatApi('Here is a **summary**.') }],
    });
  });

  it('shows a heading, the source form and at least four suggestions', async () => {
    const fixture = TestBed.createComponent(ChatWelcome);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h2')?.textContent).toContain('Who would you like to know about');
    expect(el.querySelector('input[type="url"]')).toBeTruthy();
    expect(el.querySelectorAll('pk-prompt-suggestion').length).toBeGreaterThanOrEqual(4);
  });

  it('selecting a suggestion sends it and gets an assistant reply', async () => {
    const fixture = TestBed.createComponent(ChatWelcome);
    await fixture.whenStable();
    const store = TestBed.inject(ChatStore);

    const first = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'pk-prompt-suggestion button',
    )!;
    first.click();
    await flush();

    expect(store.isEmpty()).toBe(false);
    expect(store.messages()[0]).toMatchObject({ role: 'user', content: SUGGESTED_PROMPTS[0] });
    expect(store.messages()[1]).toMatchObject({ role: 'assistant', content: 'Here is a **summary**.' });
  });
});
