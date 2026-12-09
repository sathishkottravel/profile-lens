import { TestBed } from '@angular/core/testing';
import { HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { ThemeService } from '../../services/theme';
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
    const theme = TestBed.inject(ThemeService);
    const button = el.querySelector<HTMLButtonElement>('[data-testid="theme-toggle"]')!;
    const start = theme.theme();

    button.click();
    await fixture.whenStable();
    expect(theme.theme()).not.toBe(start);
    expect(document.documentElement.classList.contains('dark')).toBe(theme.theme() === 'dark');
    expect(button.getAttribute('aria-label')).toContain(start === 'dark' ? 'dark' : 'light');
  });
});
