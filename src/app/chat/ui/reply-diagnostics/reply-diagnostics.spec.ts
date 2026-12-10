import { TestBed } from '@angular/core/testing';
import { ChatApiService } from '../../infrastructure/chat-api/chat-api.service';
import type { Message } from '../../models/chat.models';
import { ChatStore } from '../../state/chat-store';
import { flush, ManualChatApi } from '../../testing/manual-chat-api';
import { ChatThread } from '../chat-thread/chat-thread';
import { ReplyDiagnostics } from './reply-diagnostics';

const reply = (patch: Partial<Message>): Message => ({
  id: 'r1',
  role: 'assistant',
  content: 'Hi',
  status: 'done',
  createdAt: new Date(0),
  ...patch,
});

describe('ReplyDiagnostics', () => {
  async function render(message: Message) {
    const fixture = TestBed.createComponent(ReplyDiagnostics);
    fixture.componentRef.setInput('message', message);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector<HTMLButtonElement>('[data-testid="diagnostics-toggle"]')!;
    const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();
    return { fixture, el, toggle, text };
  }

  it('is collapsed by default and expands and collapses, exposing aria-expanded', async () => {
    const { fixture, el, toggle } = await render(reply({}));
    expect(toggle.textContent).toContain('Details');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('hlm-collapsible-content')?.getAttribute('data-state')).toBe('closed');
    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('hlm-collapsible-content')?.getAttribute('data-state')).toBe('open');
    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the trace id, model, latency and token usage the backend reported', async () => {
    const { text, el } = await render(
      reply({
        requestedModel: 'openai:gpt-5-mini',
        diagnostics: {
          traceId: 'tr_42',
          model: 'anthropic:claude-sonnet-5-5',
          inputTokens: 1200,
          outputTokens: 300,
          totalTokens: 1500,
          firstTokenMs: 420,
          totalMs: 2350,
        },
      }),
    );
    expect(text('trace-id')).toBe('tr_42');
    expect(text('model')).toBe('anthropic:claude-sonnet-5-5');
    expect(text('first-token')).toBe('420 ms');
    expect(text('total-time')).toBe('2.4 s');
    expect(text('tokens')).toBe('1,200 in / 300 out / 1,500 total');
    expect(el.querySelector('pk-usage-card')?.textContent).toContain('1,500');
  });

  it('shows the measured latency and requested model for a v1 backend, and — for the rest', async () => {
    const { text, el } = await render(reply({ requestedModel: 'openai:gpt-5-mini', diagnostics: { firstTokenMs: 80, totalMs: 300 } }));
    expect(text('trace-id')).toBe('—');
    expect(text('model')).toBe('openai:gpt-5-mini');
    expect(text('first-token')).toBe('80 ms');
    expect(text('tokens')).toBe('— in / — out / — total');
    expect(el.querySelector('button[aria-label="Copy trace ID"]')).toBeNull();
    expect(el.querySelector('pk-usage-card')).toBeNull();
  });

  it('copies the trace id and confirms it', async () => {
    const { fixture, el } = await render(reply({ diagnostics: { traceId: 'tr_42' } }));
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    el.querySelector<HTMLButtonElement>('button[aria-label="Copy trace ID"]')!.click();
    await flush();
    await fixture.whenStable();
    expect(write).toHaveBeenCalledWith('tr_42');
    expect(el.querySelector('button[aria-label="Copied"]')).toBeTruthy();
  });

  it('is hidden while the reply is pending or streaming', async () => {
    const api = new ManualChatApi();
    TestBed.configureTestingModule({ providers: [{ provide: ChatApiService, useValue: api }] });
    const store = TestBed.inject(ChatStore);
    const fixture = TestBed.createComponent(ChatThread);
    const el = fixture.nativeElement as HTMLElement;
    store.send('q');
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('app-reply-diagnostics')).toBeNull();
    api.push('Streaming');
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('app-reply-diagnostics')).toBeNull();
    api.end();
    await flush();
    await fixture.whenStable();
    expect(el.querySelector('app-reply-diagnostics')).toBeTruthy();
  });
});
