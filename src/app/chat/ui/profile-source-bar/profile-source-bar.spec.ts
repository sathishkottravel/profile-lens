import { TestBed } from '@angular/core/testing';
import { ChatApiService } from '../../infrastructure/chat-api/chat-api.service';
import { ChatStore } from '../../state/chat-store';
import { flush, ManualChatApi } from '../../testing/manual-chat-api';
import { SAMPLE_PROFILES } from '../../utils/sample-profiles';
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

    expect(store.profileUrl()).toBe('https://linkedin.com/in/jane-doe');
    expect(el.querySelector('[data-testid="profile-url-chip"]')?.textContent).toContain(
      'linkedin.com/in/jane-doe',
    );
  });

  it.each(['not a url', 'javascript:alert(1)'])('rejects %j with an inline error', async (value) => {
    const { fixture, el, store } = await setup();
    await submitUrl(fixture, value);

    expect(store.profileUrl()).toBeNull();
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
    expect(store.profileUrl()).toBeNull();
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

    expect(store.documents()).toEqual([]);
    expect(el.querySelector('pk-attachment-chip')).toBeNull();
  });

  it('compact mode reveals the URL input on demand', async () => {
    const { fixture, el } = await setup('compact');
    expect(el.querySelector('input[type="url"]')).toBeNull();
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Add profile URL'))!.click();
    await fixture.whenStable();
    expect(el.querySelector('input[type="url"]')).toBeTruthy();
  });

  describe('reading the profile URL', () => {
    let api: ManualChatApi;

    beforeEach(() => {
      api = new ManualChatApi(null, 'backend');
      api.autoIngest = null;
      TestBed.configureTestingModule({ providers: [{ provide: ChatApiService, useValue: api }] });
    });

    const chip = (el: HTMLElement) => el.querySelector('[data-testid="profile-url-chip"]')!;
    const status = (el: HTMLElement) => el.querySelector('[data-testid="profile-url-status"]')!;

    it('shows the URL as being read, then as ready', async () => {
      const { fixture, el, store } = await setup('compact');
      store.setProfileUrl('https://jane.dev/');
      await fixture.whenStable();
      expect(chip(el).getAttribute('data-ingestion')).toBe('ingesting');
      expect(status(el).textContent?.trim()).toBe('Reading…');
      expect(status(el).getAttribute('aria-live')).toBe('polite');

      api.settleIngestion('ready');
      await flush();
      await fixture.whenStable();
      expect(chip(el).getAttribute('data-ingestion')).toBe('ready');
      expect(status(el).textContent?.trim()).toBe('ready');
      expect(el.querySelector('[data-testid="retry-ingestion"]')).toBeNull();
    });

    it("shows a URL that couldn't be read, with Retry", async () => {
      const { fixture, el, store } = await setup('compact');
      store.setProfileUrl('https://jane.dev/');
      api.settleIngestion('failed');
      await flush();
      await fixture.whenStable();
      expect(chip(el).getAttribute('data-ingestion')).toBe('failed');
      expect(status(el).textContent?.trim()).toBe("Couldn't read");

      el.querySelector<HTMLButtonElement>('[data-testid="retry-ingestion"]')!.click();
      await fixture.whenStable();
      expect(chip(el).getAttribute('data-ingestion')).toBe('ingesting');
      expect(api.ingested).toEqual(['https://jane.dev/', 'https://jane.dev/']);
    });

    it('says attached documents stay in the browser when a backend is configured', async () => {
      const { fixture, el, store } = await setup('compact');
      store.addDocuments([file('jane-cv.pdf')]);
      await fixture.whenStable();
      expect(el.querySelector('[data-testid="documents-local-note"]')?.textContent).toMatch(
        /stays in your browser and\s+isn't used by the assistant/,
      );
    });
  });

  it('does not add the browser-only note in mock mode', async () => {
    const { fixture, el, store } = await setup('compact');
    store.addDocuments([file('jane-cv.pdf')]);
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="documents-local-note"]')).toBeNull();
  });

  describe('Try a sample', () => {
    const trigger = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('[data-testid="sample-profiles-trigger"]');
    // The menu renders in a CDK overlay attached to document.body.
    const menuItems = () =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="sample-profiles-menu"] button'));

    it('is offered on the welcome form only', async () => {
      expect(trigger((await setup('prominent')).el)).not.toBeNull();

      const compact = await setup('compact');
      compact.el.querySelector<HTMLButtonElement>('button')!.click(); // "Add profile URL"
      await compact.fixture.whenStable();
      expect(compact.el.querySelector('input[type="url"]')).not.toBeNull();
      expect(trigger(compact.el)).toBeNull();
    });

    it('lists every sample by name', async () => {
      const { fixture, el } = await setup();
      trigger(el)!.click();
      await fixture.whenStable();

      const names = menuItems().map((b) => b.querySelector('.font-medium')?.textContent?.trim());
      expect(names).toEqual(SAMPLE_PROFILES.map((s) => s.name));
    });

    it('choosing a sample sets it as the profile URL and shows the chip', async () => {
      const { fixture, el, store } = await setup();
      trigger(el)!.click();
      await fixture.whenStable();

      menuItems()
        .find((b) => b.textContent?.includes('Guido van Rossum'))!
        .click();
      await fixture.whenStable();

      expect(store.profileUrl()).toBe('https://gvanrossum.github.io/');
      expect(el.querySelector('[data-testid="profile-url-chip"]')?.textContent).toContain('gvanrossum.github.io');
      expect(trigger(el)).toBeNull();
      expect(menuItems()).toHaveLength(0);
    });
  });
});
