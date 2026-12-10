import { computed, inject, Injectable, signal } from '@angular/core';
import type { SelectorModel } from '@prompt-kit/model-selector';
import { BROWSER_STORAGE, readItem, writeItem } from '../infrastructure/browser-storage';
import { ChatApiService } from '../infrastructure/chat-api/chat-api.service';
import { ModelList } from '../infrastructure/chat-api/protocol';

/** Where the chosen model id is remembered. */
export const MODEL_STORAGE_KEY = 'profile-lens.model';
export const DEFAULT_MODEL_LABEL = 'Default model';

const MAKERS: Record<string, string> = {
  google_genai: 'Google',
  google_vertexai: 'Google',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  mock: 'Mock',
};

/** The maker label of a `provider:name` model id. Ids are otherwise opaque. */
export function makerOf(id: string): string {
  const provider = id.includes(':') ? id.slice(0, id.indexOf(':')) : '';
  if (!provider) return 'Other';
  return MAKERS[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1);
}

/** A model of the list as the picker shows it; the backend's default is marked. */
export function toSelectorModel(model: ModelList['models'][number]): SelectorModel {
  const name = model.id.includes(':') ? model.id.slice(model.id.indexOf(':') + 1) : model.id;
  return {
    id: model.id,
    name,
    maker: makerOf(model.id),
    description: model.id,
    ...(model.default ? { capabilities: ['Default'] } : {}),
  };
}

/**
 * Which model answers new questions: the models the assistant offers, the user's remembered
 * choice, and the model id to send (none for the backend default).
 */
@Injectable({ providedIn: 'root' })
export class ModelStore {
  private readonly api = inject(ChatApiService);
  private readonly storage = inject(BROWSER_STORAGE);
  private readonly _list = signal<ModelList | null>(null);
  private readonly _chosen = signal<string | null>(readItem(this.storage, MODEL_STORAGE_KEY));
  private readonly _loaded = signal(false);

  /** Resolves when the model list has been requested (loaded or failed). */
  readonly ready: Promise<void>;

  /** The models to pick from; empty while loading or when the list is unavailable. */
  readonly models = computed<readonly SelectorModel[]>(() => this._list()?.models.map(toSelectorModel) ?? []);
  readonly defaultId = computed(() => this._list()?.default ?? null);
  /** Whether the model list has been requested (loaded or failed). */
  readonly loaded = this._loaded.asReadonly();
  /** The model to send with new questions: a chosen model the list offers, else none. */
  readonly requestModel = computed(() => {
    const chosen = this._chosen();
    const list = this._list();
    return chosen && list?.models.some((m) => m.id === chosen) ? chosen : null;
  });
  /** The model the picker shows as current; null shows "Default model". */
  readonly currentId = computed(() => this.requestModel() ?? this.defaultId());

  constructor() {
    this.ready = this.load();
  }

  /** Chooses a model for questions sent from now on, and remembers it. */
  select(id: string): void {
    if (!this._list()?.models.some((m) => m.id === id)) return;
    this._chosen.set(id);
    writeItem(this.storage, MODEL_STORAGE_KEY, id);
  }

  private async load(): Promise<void> {
    const list = await this.api.listModels(new AbortController().signal).catch(() => null);
    this._list.set(list);
    this._loaded.set(true);
    const chosen = this._chosen();
    if (list && chosen && !list.models.some((m) => m.id === chosen)) {
      // The backend no longer offers it: fall back to the default.
      this._chosen.set(null);
      try {
        this.storage?.removeItem(MODEL_STORAGE_KEY);
      } catch {
        // storage blocked: nothing to forget
      }
    }
  }
}
