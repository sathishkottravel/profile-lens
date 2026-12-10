import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PkModelSelector } from '@prompt-kit/model-selector';
import { HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { ChatApiService } from '../../infrastructure/chat-api/chat-api.service';
import { ChatStore } from '../../state/chat-store';
import { ModelStore } from '../../state/model-store';
import { ThemeStore } from '../../state/theme-store';
import { flush, ManualChatApi } from '../../testing/manual-chat-api';
import { ChatHeader } from './chat-header';

describe('ChatHeader', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  async function setup() {
    const fixture = TestBed.createComponent(ChatHeader);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el };
  }

  it('the sidebar toggle reports and flips the expanded state', async () => {
    const { fixture, el } = await setup();
    const sidebar = TestBed.inject(HlmSidebarService);
    const toggle = el.querySelector<HTMLButtonElement>('[data-testid="sidebar-toggle"]')!;

    expect(toggle.getAttribute('aria-expanded')).toBe(String(sidebar.open()));
    const before = sidebar.open();
    toggle.click();
    await fixture.whenStable();
    expect(sidebar.open()).toBe(!before);
    expect(toggle.getAttribute('aria-expanded')).toBe(String(!before));
  });

  it('shows the active conversation title', async () => {
    const { el } = await setup();
    expect(el.querySelector('h1')?.textContent).toContain('New chat');
  });

  it('the theme toggle switches themes and updates its label', async () => {
    const { fixture, el } = await setup();
    const theme = TestBed.inject(ThemeStore);
    const button = el.querySelector<HTMLButtonElement>('[data-testid="theme-toggle"]')!;
    const start = theme.theme();

    button.click();
    await fixture.whenStable();
    expect(theme.theme()).not.toBe(start);
    expect(document.documentElement.classList.contains('dark')).toBe(theme.theme() === 'dark');
    expect(button.getAttribute('aria-label')).toContain(start === 'dark' ? 'dark' : 'light');
  });

  describe('model picker', () => {
    let api: ManualChatApi;

    beforeEach(() => {
      api = new ManualChatApi();
      api.models = {
        default: 'google_genai:gemini-3.5-flash',
        models: [
          { id: 'google_genai:gemini-3.5-flash', default: true },
          { id: 'anthropic:claude-sonnet-5-5', default: false },
        ],
      };
      TestBed.configureTestingModule({ providers: [{ provide: ChatApiService, useValue: api }] });
    });

    const trigger = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('[data-testid="model-picker"] button')!;

    it('shows the current model', async () => {
      const { fixture, el } = await setup();
      await TestBed.inject(ModelStore).ready;
      await fixture.whenStable();
      expect(trigger(el).textContent).toContain('gemini-3.5-flash');
    });

    it('choosing a model updates the picker and the next request', async () => {
      const { fixture, el } = await setup();
      const models = TestBed.inject(ModelStore);
      await models.ready;
      await fixture.whenStable();

      const picker = fixture.debugElement.query(By.directive(PkModelSelector)).componentInstance as PkModelSelector;
      picker.selected.emit('anthropic:claude-sonnet-5-5');
      await fixture.whenStable();
      expect(models.requestModel()).toBe('anthropic:claude-sonnet-5-5');
      expect(trigger(el).textContent).toContain('claude-sonnet-5-5');

      const chat = TestBed.inject(ChatStore);
      chat.send('hi');
      await flush();
      expect(api.requests.at(-1)?.model).toBe('anthropic:claude-sonnet-5-5');
    });

    it('shows "Default model" when the list is unavailable', async () => {
      api.models = null;
      const { fixture, el } = await setup();
      await TestBed.inject(ModelStore).ready;
      await fixture.whenStable();
      expect(trigger(el).textContent).toContain('Default model');
    });
  });
});
