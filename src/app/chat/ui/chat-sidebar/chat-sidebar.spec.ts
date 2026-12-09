import { TestBed } from '@angular/core/testing';
import { HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { ChatStore } from '../../state/chat-store';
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
});
