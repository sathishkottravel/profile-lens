import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PkPromptSuggestion } from '@prompt-kit/prompt-suggestion';
import { SUGGESTED_PROMPTS } from '../../data/mock-replies';
import { ChatStore } from '../../services/chat-store';
import { ProfileSourceBar } from '../profile-source-bar/profile-source-bar';

@Component({
  selector: 'app-chat-welcome',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PkPromptSuggestion, ProfileSourceBar],
  host: { class: 'flex min-h-0 flex-1 flex-col overflow-y-auto' },
  template: `
    <div class="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-4 py-10">
      <div class="flex flex-col gap-2 text-center">
        <h2 class="text-2xl font-semibold tracking-tight sm:text-3xl">Who would you like to know about?</h2>
        <p class="text-muted-foreground text-sm">
          Add a website, a professional profile URL or a CV, then ask anything about the person.
        </p>
      </div>

      <app-profile-source-bar variant="prominent" />

      <div class="grid gap-2 sm:grid-cols-2" role="list" aria-label="Suggested questions">
        @for (prompt of prompts; track prompt) {
          <pk-prompt-suggestion
            role="listitem"
            variant="outline"
            class="h-auto w-full justify-start py-2.5 text-start whitespace-normal"
            [content]="prompt"
            (clicked)="store.send(prompt)"
          />
        }
      </div>
    </div>
  `,
})
export class ChatWelcome {
  protected readonly store = inject(ChatStore);
  protected readonly prompts = SUGGESTED_PROMPTS;
}
