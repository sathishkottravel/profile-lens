import { TestBed } from '@angular/core/testing';
import { documentCitation, urlCitation } from '../../testing/manual-assistant';
import { ReplySources } from './reply-sources';

describe('ReplySources', () => {
  async function render() {
    const fixture = TestBed.createComponent(ReplySources);
    fixture.componentRef.setInput('citations', [
      urlCitation('s1', 'https://www.linkedin.com/in/jane-doe'),
      documentCitation('s2', 'jane-cv.pdf'),
    ]);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('labels the row and shows one item per citation', async () => {
    const el = await render();
    expect(el.textContent).toContain('Sources');
    expect(el.querySelectorAll('[data-testid="url-citation"]')).toHaveLength(1);
    expect(el.querySelectorAll('[data-testid="document-citation"]')).toHaveLength(1);
  });

  it('links a URL citation to its page in a new tab with no referrer', async () => {
    const el = await render();
    const link = el.querySelector<HTMLAnchorElement>('[data-testid="url-citation"]')!;
    expect(link.getAttribute('href')).toBe('https://www.linkedin.com/in/jane-doe');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
    expect(link.rel).toContain('noreferrer');
    expect(link.textContent).toContain('www.linkedin.com');
  });

  it('focusing a URL citation opens a preview with its title and description', async () => {
    const el = await render();
    el.querySelector<HTMLAnchorElement>('[data-testid="url-citation"]')!.focus();
    await new Promise((r) => setTimeout(r, 800));
    const card = document.querySelector('[data-testid="citation-card"]');
    expect(card?.textContent).toContain('https://www.linkedin.com/in/jane-doe');
    expect(card?.textContent).toContain('Public profile page');
  });

  it('shows a document citation as a label, not a link', async () => {
    const el = await render();
    const doc = el.querySelector('[data-testid="document-citation"]')!;
    expect(doc.textContent).toContain('jane-cv.pdf');
    expect(doc.closest('a')).toBeNull();
    expect(doc.querySelector('a')).toBeNull();
  });

  it('renders no external images (no favicon or preview requests)', async () => {
    const el = await render();
    const external = [...el.querySelectorAll('img')].filter((img) =>
      /^https?:/.test(img.getAttribute('src') ?? ''),
    );
    expect(external).toEqual([]);
  });
});
