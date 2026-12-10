import { TestBed } from '@angular/core/testing';
import { HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { BROWSER_STORAGE } from '../../infrastructure/browser-storage';
import { ChatApiService } from '../../infrastructure/chat-api/chat-api.service';
import { ChatStore } from '../../state/chat-store';
import { flush, ManualChatApi } from '../../testing/manual-chat-api';
import { MemoryStorage } from '../../testing/memory-storage';
import { ChatSidebar } from './chat-sidebar';

describe('ChatSidebar', () => {
  async function setup() {
    const fixture = TestBed.createComponent(ChatSidebar);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, store: TestBed.inject(ChatStore) };
  }

  it('lists seeded history under recency groups', async () => {
    const { el } = await setup();
    const text = el.textContent ?? '';
    for (const label of ['Today', 'Yesterday', 'Previous 7 days', 'Older']) {
      expect(text).toContain(label);
    }
    expect(el.querySelectorAll('pk-conversation-item').length).toBeGreaterThanOrEqual(5);
  });

  it('selecting a conversation opens it and marks it active', async () => {
    const { fixture, el, store } = await setup();
    const target = store.conversations()[1];
    const button = [...el.querySelectorAll<HTMLButtonElement>('pk-conversation-item button')].find(
      (b) => b.textContent?.includes(target.title),
    )!;
    button.click();
    await fixture.whenStable();

    expect(store.activeId()).toBe(target.id);
    expect(button.getAttribute('aria-current')).toBe('page');
  });

  it('New chat returns to an empty draft', async () => {
    const { fixture, el, store } = await setup();
    store.select(store.conversations()[0].id);
    const newChat = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('New chat'))!;
    newChat.click();
    await fixture.whenStable();
    expect(store.activeId()).toBeNull();
  });

  it('closes the mobile drawer after selecting', async () => {
    const { fixture, el, store } = await setup();
    const sidebar = TestBed.inject(HlmSidebarService);
    vi.spyOn(sidebar, 'isMobile').mockReturnValue(true);
    const close = vi.spyOn(sidebar, 'setOpenMobile');

    el.querySelector<HTMLButtonElement>('pk-conversation-item button')!.click();
    await fixture.whenStable();
    expect(close).toHaveBeenCalledWith(false);
    expect(store.activeId()).not.toBeNull();
  });

  it('shows "No conversations yet" once the last conversation is deleted, until a new one starts', async () => {
    const { fixture, el, store } = await setup();
    expect(el.textContent).not.toContain('No conversations yet');
    for (const c of store.conversations()) store.delete(c.id);
    await fixture.whenStable();

    expect(el.textContent).toContain('No conversations yet');
    expect(el.querySelector('pk-conversation-item')).toBeNull();
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.includes('New chat'))).toBe(true);

    store.send('Who is this?');
    store.cancel();
    await fixture.whenStable();
    expect(el.textContent).not.toContain('No conversations yet');
    expect(el.querySelectorAll('pk-conversation-item')).toHaveLength(1);
  });

  describe('Clear history', () => {
    let storage: MemoryStorage;
    let api: ManualChatApi;

    beforeEach(() => {
      storage = new MemoryStorage();
      api = new ManualChatApi();
      TestBed.configureTestingModule({
        providers: [
          { provide: BROWSER_STORAGE, useValue: storage },
          { provide: ChatApiService, useValue: api },
        ],
      });
    });

    const action = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('[data-testid="clear-history"]');
    const dialog = () => document.querySelector<HTMLElement>('[data-testid="clear-history-dialog"]');

    async function open(fixture: { whenStable(): Promise<unknown> }, el: HTMLElement) {
      action(el)!.click();
      await fixture.whenStable();
      await flush();
    }

    afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

    it('asks for confirmation with the count, then deletes everything for good', async () => {
      const { fixture, el, store } = await setup();
      const count = store.conversations().length;
      await open(fixture, el);
      expect(dialog()?.textContent).toContain(`all ${count} conversations`);
      expect(dialog()?.textContent).toContain("can't be undone");

      dialog()!.querySelector<HTMLButtonElement>('[data-testid="clear-history-confirm"]')!.click();
      await fixture.whenStable();
      await flush();
      expect(store.conversations()).toEqual([]);
      expect(el.textContent).toContain('No conversations yet.');
      expect(action(el)).toBeNull();

      // A reload finds the empty history and does not bring the samples back.
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [{ provide: BROWSER_STORAGE, useValue: storage }] });
      expect(TestBed.inject(ChatStore).conversations()).toEqual([]);
    });

    it('cancelling keeps everything and returns focus to the action', async () => {
      const { fixture, el, store } = await setup();
      const count = store.conversations().length;
      action(el)!.focus();
      await open(fixture, el);
      dialog()!.querySelector<HTMLButtonElement>('[data-testid="clear-history-cancel"]')!.click();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 200));
      expect(store.conversations()).toHaveLength(count);
      expect(document.activeElement).toBe(action(el));
    });

    it('is not offered when the history is empty', async () => {
      const { fixture, el, store } = await setup();
      store.clearAll();
      await fixture.whenStable();
      expect(action(el)).toBeNull();
    });

    it('aborts a reply that is streaming', async () => {
      const { fixture, el, store } = await setup();
      store.send('hi');
      await flush();
      api.push('Partial');
      await flush();
      await fixture.whenStable();
      await open(fixture, el);
      dialog()!.querySelector<HTMLButtonElement>('[data-testid="clear-history-confirm"]')!.click();
      await fixture.whenStable();
      expect(api.signals.at(-1)?.aborted).toBe(true);
      expect(store.isGenerating()).toBe(false);
      expect(store.conversations()).toEqual([]);
    });
  });
});
