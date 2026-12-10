import { TestBed } from '@angular/core/testing';
import { BROWSER_STORAGE } from '../../infrastructure/browser-storage';
import { ChatApiService } from '../../infrastructure/chat-api/chat-api.service';
import { flush, ManualChatApi } from '../../testing/manual-chat-api';
import { MemoryStorage } from '../../testing/memory-storage';
import { ChatStore } from '../../state/chat-store';
import { ChatThread } from '../chat-thread/chat-thread';

describe('ApprovalCard', () => {
  let api: ManualChatApi;
  let storage: MemoryStorage;

  function boot() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatApiService, useValue: api },
        { provide: BROWSER_STORAGE, useValue: storage },
      ],
    });
    const store = TestBed.inject(ChatStore);
    const fixture = TestBed.createComponent(ChatThread);
    return { store, fixture, el: fixture.nativeElement as HTMLElement };
  }

  async function paused() {
    const ctx = boot();
    ctx.store.send('Draft an intro email');
    await flush();
    api.push('Here is a draft.');
    api.emit({
      type: 'approval-request',
      request: {
        approvalId: 'apr_1',
        title: 'Send outreach email',
        severity: 'warning',
        action: 'send_email',
        parameters: [
          { label: 'to', value: 'jane@example.com' },
          { label: 'subject', value: 'Hello' },
        ],
      },
    });
    api.end('approval');
    await flush();
    await ctx.fixture.whenStable();
    return ctx;
  }

  const button = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('[data-testid="approval-card"] button')].find((b) => b.textContent?.trim() === text);

  beforeEach(() => {
    storage = new MemoryStorage();
    api = new ManualChatApi();
  });

  it('shows the request with its parameters and Approve / Reject', async () => {
    const { el } = await paused();
    const card = el.querySelector('[data-testid="approval-card"]')!;
    expect(card.textContent).toContain('Send outreach email');
    expect(card.textContent).toContain('send_email');
    expect(
      [...card.querySelectorAll('pk-approval-parameter')].map((p) => [...p.children].map((c) => c.textContent?.trim())),
    ).toEqual([
      ['to', 'jane@example.com'],
      ['subject', 'Hello'],
    ]);
    expect(button(el, 'Approve')?.disabled).toBe(false);
    expect(button(el, 'Reject')?.disabled).toBe(false);
  });

  it.each([
    ['Approve', 'approve', 'Approved'],
    ['Reject', 'reject', 'Rejected'],
  ] as const)('%s sends the decision and replaces the buttons with it', async (label, decision, badge) => {
    const { el, store, fixture } = await paused();
    const decide = vi.spyOn(store, 'decide');
    button(el, label)!.click();
    await flush();
    await fixture.whenStable();
    expect(decide).toHaveBeenCalledWith(store.messages().at(-1)!.id, decision);
    expect(api.requests.at(-1)?.approval?.decision).toBe(decision);
    expect(button(el, 'Approve')).toBeUndefined();
    expect(button(el, 'Reject')).toBeUndefined();
    expect(el.querySelector('[data-testid="approval-decision"]')?.textContent).toContain(badge);
  });

  it('does not approve when Enter is pressed on Reject', async () => {
    const { el, store } = await paused();
    const decide = vi.spyOn(store, 'decide');
    const reject = button(el, 'Reject')!;
    reject.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(decide).not.toHaveBeenCalledWith(expect.anything(), 'approve');
  });

  it('is shown again with working buttons after a reload', async () => {
    await paused();
    const { store, fixture, el } = boot();
    store.select(store.conversations()[0].id);
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="approval-card"]')?.textContent).toContain('Send outreach email');
    expect(button(el, 'Approve')?.disabled).toBe(false);

    button(el, 'Approve')!.click();
    await flush();
    expect(api.requests.at(-1)?.approval).toEqual({ approvalId: 'apr_1', decision: 'approve' });
  });

  it('blocks new questions while the reply awaits a decision', async () => {
    const { store } = await paused();
    expect(store.awaitingApprovalId()).toBeTruthy();
    expect(store.send('another question')).toBe(false);
  });
});
