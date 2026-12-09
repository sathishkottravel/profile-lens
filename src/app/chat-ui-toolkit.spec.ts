import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PkChatContainerImports } from '@prompt-kit/chat-container';
import { PkChatTurnImports } from '@prompt-kit/chat-turn';
import { PkComposer, PkComposerImports } from '@prompt-kit/composer';
import { HlmButton } from '@spartan-ng/helm/button';

/**
 * Smoke test for the chat UI toolkit (openspec change: setup-prompt-kit).
 * Proves the generated ngx-prompt-kit components and Spartan helm primitives
 * resolve through their path aliases, render as standalone components, and
 * work with signal-based two-way binding. Not an application feature.
 */
@Component({
  selector: 'app-toolkit-host',
  imports: [PkChatContainerImports, PkChatTurnImports, PkComposerImports, HlmButton],
  template: `
    <pk-chat-container-root class="h-64">
      <pk-chat-container-content>
        <pk-user-turn>Hello</pk-user-turn>
      </pk-chat-container-content>
      <pk-chat-container-scroll-anchor />
    </pk-chat-container-root>
    <pk-composer [(value)]="draft" (submitted)="sent.set($event)" />
    <button hlmBtn type="button">Plain helm button</button>
  `,
})
class ToolkitHost {
  readonly draft = signal('');
  readonly sent = signal<string | null>(null);
}

describe('chat UI toolkit', () => {
  let fixture: ComponentFixture<ToolkitHost>;
  let host: ToolkitHost;
  let el: HTMLElement;

  beforeAll(() => {
    // jsdom lacks ResizeObserver and Element.scrollTo, which the chat container
    // uses to follow new content.
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    } as unknown as typeof ResizeObserver;
    Element.prototype.scrollTo ??= function (): void {};
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ToolkitHost] }).compileComponents();
    fixture = TestBed.createComponent(ToolkitHost);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('renders the chat container, a user turn and the composer', () => {
    expect(el.querySelector('pk-chat-container-root')).toBeTruthy();
    expect(el.querySelector('pk-user-turn')?.textContent).toContain('Hello');
    expect(el.querySelector('pk-composer textarea')).toBeTruthy();
  });

  it('applies the themed helm button classes', () => {
    const button = el.querySelector('button[hlmBtn]') as HTMLButtonElement;
    expect(button.className).toContain('bg-primary');
  });

  it('two-way binds the composer draft and emits the trimmed value on send', async () => {
    host.draft.set('  hi there  ');
    await fixture.whenStable();

    const textarea = el.querySelector('pk-composer textarea') as HTMLTextAreaElement;
    expect(textarea.value).toBe('  hi there  ');

    const send = el.querySelector('button[aria-label="Send message"]') as HTMLButtonElement;
    send.click();
    await fixture.whenStable();

    expect(host.sent()).toBe('hi there');
    expect(host.draft()).toBe('');
  });

  it('uses signal-based inputs (no NgModule needed)', () => {
    const composer = fixture.debugElement.query((d) => d.componentInstance instanceof PkComposer)
      .componentInstance as PkComposer;
    expect(typeof composer.value).toBe('function');
    expect(typeof composer.placeholder).toBe('function');
  });
});
