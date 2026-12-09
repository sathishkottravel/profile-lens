import { TestBed } from '@angular/core/testing';
import { ChatStore } from '../../services/chat-store';
import { ProfileSourceBar } from './profile-source-bar';

function file(name: string, size = 1000): File {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('ProfileSourceBar', () => {
  async function setup(variant: 'prominent' | 'compact' = 'prominent') {
    const fixture = TestBed.createComponent(ProfileSourceBar);
    fixture.componentRef.setInput('variant', variant);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, store: TestBed.inject(ChatStore) };
  }

  async function submitUrl(fixture: Awaited<ReturnType<typeof setup>>['fixture'], value: string) {
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('input[type="url"]')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }

  it('saves a valid URL, normalized, and shows it as a chip', async () => {
    const { fixture, el, store } = await setup();
    await submitUrl(fixture, 'linkedin.com/in/jane-doe');

    expect(store.sources().url).toBe('https://linkedin.com/in/jane-doe');
    expect(el.querySelector('[data-testid="profile-url-chip"]')?.textContent).toContain(
      'linkedin.com/in/jane-doe',
    );
  });

  it.each(['not a url', 'javascript:alert(1)'])('rejects %j with an inline error', async (value) => {
    const { fixture, el, store } = await setup();
    await submitUrl(fixture, value);

    expect(store.sources().url).toBeNull();
    const input = el.querySelector('input[type="url"]')!;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/valid http or https URL/);
  });

  it('removing the URL chip clears the source', async () => {
    const { fixture, el, store } = await setup();
    store.setProfileUrl('https://jane.dev/');
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('button[aria-label="Remove profile URL"]')!.click();
    await fixture.whenStable();
    expect(store.sources().url).toBeNull();
  });

  it('shows attached documents and removes them', async () => {
    const { fixture, el, store } = await setup('compact');
    store.addDocuments([file('jane-cv.pdf', 240 * 1024)]);
    await fixture.whenStable();

    const chip = el.querySelector('pk-attachment-chip')!;
    expect(chip.textContent).toContain('jane-cv.pdf');
    const remove = chip.querySelector<HTMLButtonElement>('button[aria-label*="Remove"]')!;
    remove.click();
    await fixture.whenStable();

    expect(store.sources().documents).toEqual([]);
    expect(el.querySelector('pk-attachment-chip')).toBeNull();
  });

  it('compact mode reveals the URL input on demand', async () => {
    const { fixture, el } = await setup('compact');
    expect(el.querySelector('input[type="url"]')).toBeNull();
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Add profile URL'))!.click();
    await fixture.whenStable();
    expect(el.querySelector('input[type="url"]')).toBeTruthy();
  });
});
