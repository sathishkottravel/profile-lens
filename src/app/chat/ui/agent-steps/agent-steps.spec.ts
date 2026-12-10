import { TestBed } from '@angular/core/testing';
import type { Retrieval, ToolStep } from '../../models/chat.models';
import { AgentSteps, PREVIEW_CHARS } from './agent-steps';

const STEPS: ToolStep[] = [
  { id: 't1', name: 'search_profile', label: 'Searching the profile', state: 'done', input: { query: 'skills' }, output: { matches: 2 }, startedAt: 0, endedAt: 1500 },
  { id: 't2', name: 'fetch_page', state: 'error', errorText: 'Page not reachable', startedAt: 0, endedAt: 40 },
  { id: 't3', name: 'slow_tool', state: 'running', startedAt: 0 },
  { id: 't4', name: 'cut', state: 'stopped', startedAt: 0, endedAt: 10 },
];
const RETRIEVALS: Retrieval[] = [
  { sourceId: 's1', label: 'example.com/jane', snippet: 'Led the platform team', score: 0.82, location: '§2' },
  { sourceId: 's1', label: 'example.com/jane', snippet: 'Angular expert' },
];

describe('AgentSteps', () => {
  async function render(steps: ToolStep[] | undefined, retrievals?: Retrieval[]) {
    const fixture = TestBed.createComponent(AgentSteps);
    fixture.componentRef.setInput('steps', steps);
    fixture.componentRef.setInput('retrievals', retrievals);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const card = (el: HTMLElement, id: number) => el.querySelectorAll<HTMLElement>('[data-testid="tool-step"]')[id];

  it('shows one card per tool call with its label, state and duration', async () => {
    const { el } = await render(STEPS);
    expect(el.textContent).toContain('4 tool calls');
    expect([...el.querySelectorAll('[data-testid="tool-step-state"]')].map((s) => s.textContent?.trim())).toEqual([
      'Done',
      'Failed',
      'Running',
      'Stopped',
    ]);
    expect(card(el, 0).textContent).toContain('Searching the profile');
    expect(card(el, 0).textContent).toContain('1.5 s');
    expect(card(el, 1).textContent).toContain('fetch_page');
    expect(card(el, 2).querySelector('hlm-spinner')).toBeTruthy();
  });

  it('is collapsed by default and expands to the input and output, exposing aria-expanded', async () => {
    const { fixture, el } = await render(STEPS);
    const trigger = card(el, 0).querySelector<HTMLButtonElement>('pk-tool button')!;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    trigger.click();
    await fixture.whenStable();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const content = card(el, 0).textContent!;
    expect(content).toContain('query');
    expect(content).toContain('skills');
    expect(content).toContain('"matches": 2');
  });

  it('shows the error of a failed call when expanded', async () => {
    const { fixture, el } = await render(STEPS);
    card(el, 1).querySelector<HTMLButtonElement>('pk-tool button')!.click();
    await fixture.whenStable();
    expect(card(el, 1).textContent).toContain('Page not reachable');
  });

  it('uses a native button, so Enter and Space toggle a card', async () => {
    const { el } = await render(STEPS);
    const trigger = card(el, 0).querySelector('pk-tool button')!;
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.getAttribute('type') ?? 'button').toBe('button');
  });

  it('cuts off long values, with Show all', async () => {
    const long: ToolStep = { id: 'big', name: 'dump', state: 'done', output: { text: 'x'.repeat(PREVIEW_CHARS * 2) }, startedAt: 0, endedAt: 1 };
    const { fixture, el } = await render([long]);
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Show all'))!;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    card(el, 0).querySelector<HTMLButtonElement>('pk-tool button')!.click();
    await fixture.whenStable();
    const before = card(el, 0).querySelector('pre')!.textContent!.length;
    button.click();
    await fixture.whenStable();
    expect(card(el, 0).querySelector('pre')!.textContent!.length).toBeGreaterThan(before);
    expect(button.textContent).toContain('Show less');
  });

  it('lists retrieved passages behind a collapsed "Retrieved (n)" control', async () => {
    const { fixture, el } = await render(undefined, RETRIEVALS);
    const toggle = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Retrieved'))!;
    expect(toggle.textContent).toContain('Retrieved (2)');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelectorAll('[data-testid="retrieval"]')).toHaveLength(0);

    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const items = el.querySelectorAll('[data-testid="retrieval"]');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('example.com/jane');
    expect(items[0].textContent).toContain('Led the platform team');
    expect(items[0].textContent).toContain('score 0.82');
    expect(items[0].textContent).toContain('§2');
  });
});
