import { TestBed } from '@angular/core/testing';
import { BROWSER_STORAGE } from '../infrastructure/browser-storage';
import { ChatApiService } from '../infrastructure/chat-api/chat-api.service';
import { ModelList } from '../infrastructure/chat-api/protocol';
import { ManualChatApi } from '../testing/manual-chat-api';
import { MemoryStorage } from '../testing/memory-storage';
import { makerOf, MODEL_STORAGE_KEY, ModelStore, toSelectorModel } from './model-store';

const BACKEND: ModelList = {
  default: 'google_genai:gemini-3.5-flash',
  models: [
    { id: 'google_genai:gemini-3.5-flash', default: true },
    { id: 'openai:gpt-5-mini', default: false },
    { id: 'anthropic:claude-sonnet-5-5', default: false },
  ],
};

describe('ModelStore', () => {
  let api: ManualChatApi;
  let storage: MemoryStorage;

  async function create(): Promise<ModelStore> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatApiService, useValue: api },
        { provide: BROWSER_STORAGE, useValue: storage },
      ],
    });
    const store = TestBed.inject(ModelStore);
    await store.ready;
    return store;
  }

  beforeEach(() => {
    api = new ManualChatApi(null, 'backend');
    api.models = BACKEND;
    storage = new MemoryStorage();
  });

  it('lists the backend models with their maker, marks the default, and sends no model by default', async () => {
    const store = await create();
    expect(store.models().map((m) => [m.id, m.maker, m.capabilities ?? []])).toEqual([
      ['google_genai:gemini-3.5-flash', 'Google', ['Default']],
      ['openai:gpt-5-mini', 'OpenAI', []],
      ['anthropic:claude-sonnet-5-5', 'Anthropic', []],
    ]);
    expect(store.currentId()).toBe('google_genai:gemini-3.5-flash');
    expect(store.requestModel()).toBeNull();
  });

  it('remembers a choice and restores it on the next visit', async () => {
    let store = await create();
    store.select('openai:gpt-5-mini');
    expect(store.requestModel()).toBe('openai:gpt-5-mini');
    expect(storage.getItem(MODEL_STORAGE_KEY)).toBe('openai:gpt-5-mini');

    store = await create();
    expect(store.currentId()).toBe('openai:gpt-5-mini');
    expect(store.requestModel()).toBe('openai:gpt-5-mini');
  });

  it('drops a remembered model the backend no longer offers', async () => {
    storage.setItem(MODEL_STORAGE_KEY, 'openai:gpt-4-retired');
    const store = await create();
    expect(store.currentId()).toBe('google_genai:gemini-3.5-flash');
    expect(store.requestModel()).toBeNull();
    expect(storage.getItem(MODEL_STORAGE_KEY)).toBeNull();
  });

  it('falls back to "Default model" and sends no model when the list fails, keeping the choice', async () => {
    storage.setItem(MODEL_STORAGE_KEY, 'openai:gpt-5-mini');
    api.models = null;
    const store = await create();
    expect(store.loaded()).toBe(true);
    expect(store.models()).toEqual([]);
    expect(store.currentId()).toBeNull();
    expect(store.requestModel()).toBeNull();
    expect(storage.getItem(MODEL_STORAGE_KEY)).toBe('openai:gpt-5-mini');
  });

  it('ignores a choice the list does not offer', async () => {
    const store = await create();
    store.select('nope:x');
    expect(store.requestModel()).toBeNull();
  });

  it('derives maker labels from the provider prefix only', () => {
    expect(makerOf('mock:fast')).toBe('Mock');
    expect(makerOf('mistralai:large')).toBe('Mistralai');
    expect(makerOf('plain')).toBe('Other');
    expect(toSelectorModel({ id: 'anthropic:claude-sonnet-5-5', default: false }).name).toBe('claude-sonnet-5-5');
  });
});
