/**
 * Browser APIs that jsdom lacks but the chat UI uses. Each stub is installed only if missing,
 * so tests can still replace them with spies.
 */
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
} as unknown as typeof ResizeObserver;

Element.prototype.scrollTo ??= function (): void {};
Element.prototype.scrollIntoView ??= function (): void {};

window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia;

if (!navigator.clipboard) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => Promise.resolve(), readText: () => Promise.resolve('') },
  });
}

// Chat history and theme persist to localStorage; start every test from a clean browser.
beforeEach(() => localStorage.clear());
