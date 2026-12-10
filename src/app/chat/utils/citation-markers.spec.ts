import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PkMarkdown } from '@prompt-kit/markdown';
import type { Citation } from '../models/chat.models';
import { flush } from '../testing/manual-chat-api';
import { CitationMarkers } from '../ui/citation-chip/citation-chip';
import { insertMarkerHosts, MARKER_HOST_ATTR } from './citation-markers';

const JANE: Citation = {
  id: 'c1',
  sourceId: 's1',
  kind: 'url',
  label: 'example.com',
  href: 'https://example.com/jane',
  title: 'Jane Doe',
  description: 'Public profile',
  marker: 1,
};

function dom(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
}

describe('insertMarkerHosts', () => {
  it('replaces a matching marker with a chip host and keeps the text around it', () => {
    const root = dom('<p>Jane leads the team [1]. Done.</p>');
    const hosts = insertMarkerHosts(root, new Set([1]));
    expect(hosts.map((h) => h.marker)).toEqual([1]);
    expect(root.querySelector(`[${MARKER_HOST_ATTR}="1"]`)).toBeTruthy();
    expect(root.textContent).toBe('Jane leads the team . Done.');
  });

  it('leaves a marker without a citation as text', () => {
    const root = dom('<p>See [3] and [1].</p>');
    expect(insertMarkerHosts(root, new Set([1])).map((h) => h.marker)).toEqual([1]);
    expect(root.textContent).toContain('[3]');
  });

  it('never converts markers inside code, pre or links', () => {
    const root = dom('<p><code>arr[1]</code></p><pre><code>x[1]</code></pre><a href="#">[1]</a>');
    expect(insertMarkerHosts(root, new Set([1]))).toEqual([]);
    expect(root.textContent).toBe('arr[1]x[1][1]');
  });

  it('works on text only, so markup-like text stays text', () => {
    const root = dom('<p>&lt;img src=x onerror=alert(1)&gt; [1]</p>');
    insertMarkerHosts(root, new Set([1]));
    expect(root.querySelector('img')).toBeNull();
  });
});

@Component({
  imports: [PkMarkdown, CitationMarkers],
  template: `<pk-markdown [content]="content()" [appCitationMarkers]="citations()" />`,
})
class Host {
  readonly content = signal('');
  readonly citations = signal<Citation[]>([JANE]);
}

describe('CitationMarkers', () => {
  async function render(content: string) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.content.set(content);
    await fixture.whenStable();
    await flush();
    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  const chips = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[data-testid="citation-chip"]')];

  it('turns a matching marker into a chip that opens the source in a new tab', async () => {
    const { el } = await render('Jane leads the platform team [1].');
    const [chip] = chips(el);
    expect(chip.tagName).toBe('A');
    expect(chip.textContent?.trim()).toBe('1');
    expect(chip.getAttribute('aria-label')).toBe('Source 1: example.com');
    expect(chip.getAttribute('href')).toBe('https://example.com/jane');
    expect(chip.getAttribute('target')).toBe('_blank');
    expect(chip.getAttribute('rel')).toContain('noopener');
  });

  it('leaves unmatched markers and code untouched', async () => {
    const { el } = await render('Plain [3], code `arr[1]`.');
    expect(chips(el)).toHaveLength(0);
    expect(el.textContent).toContain('[3]');
    expect(el.querySelector('code')?.textContent).toBe('arr[1]');
  });

  it('converts a marker split across two streamed deltas once it is complete', async () => {
    const { fixture, host, el } = await render('Jane leads [');
    expect(chips(el)).toHaveLength(0);
    host.content.set('Jane leads [1] the team.');
    await fixture.whenStable();
    await flush();
    expect(chips(el)).toHaveLength(1);
    expect(el.textContent).not.toContain('[1]');
  });

  it('converts markers when their citation arrives after the text', async () => {
    const { fixture, host, el } = await render('Jane [1].');
    host.citations.set([]);
    await fixture.whenStable();
    host.content.set('Jane [1]. More.');
    await fixture.whenStable();
    await flush();
    expect(chips(el)).toHaveLength(0);
    host.citations.set([JANE]);
    await fixture.whenStable();
    await flush();
    expect(chips(el)).toHaveLength(1);
  });

  it('gives document citations a focusable chip with the same name', async () => {
    const { fixture, host, el } = await render('From the CV [1].');
    host.citations.set([{ ...JANE, kind: 'document', href: undefined, label: 'jane-cv.pdf' }]);
    await fixture.whenStable();
    await flush();
    const [chip] = chips(el);
    expect(chip.tagName).toBe('SPAN');
    expect(chip.getAttribute('tabindex')).toBe('0');
    expect(chip.getAttribute('aria-label')).toBe('Source 1: jane-cv.pdf');
  });
});
