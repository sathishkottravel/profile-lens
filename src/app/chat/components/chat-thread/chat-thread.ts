import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowDown, lucideRefreshCw } from '@ng-icons/lucide';
import { PkChatContainerImports } from '@prompt-kit/chat-container';
import { PkChatTurnImports } from '@prompt-kit/chat-turn';
import { PkMarkdown } from '@prompt-kit/markdown';
import { MessageAction, PkMessageActionsBarImports } from '@prompt-kit/message-actions-bar';
import { HlmButton } from '@spartan-ng/helm/button';
import { ChatStore } from '../../services/chat-store';

const REGENERATE: readonly MessageAction[] = [
  { id: 'regenerate', label: 'Regenerate', icon: 'lucideRefreshCw' },
];

@Component({
  selector: 'app-chat-thread',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PkChatContainerImports,
    PkChatTurnImports,
    PkMarkdown,
    PkMessageActionsBarImports,
    HlmButton,
    NgIcon,
  ],
  providers: [provideIcons({ lucideArrowDown, lucideRefreshCw })],
  host: { class: 'relative flex min-h-0 flex-1 flex-col' },
  template: `
    <pk-chat-container-root #container class="min-h-0 flex-1" aria-label="Conversation">
      <pk-chat-container-content class="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6">
        @for (message of store.messages(); track message.id) {
          @if (message.role === 'user') {
            <pk-user-turn data-testid="user-turn">{{ message.content }}</pk-user-turn>
          } @else {
            <pk-assistant-turn
              data-testid="assistant-turn"
              [copyText]="message.content"
              [streaming]="message.status === 'streaming'"
            >
              <pk-markdown class="pl-markdown" linkPolicy="strict" [content]="message.content" />
              @if (message.status === 'stopped') {
                <p class="text-muted-foreground mt-2 text-xs">Response stopped.</p>
              }
              @if (message.id === store.regenerableId()) {
                <pk-message-actions-bar
                  pkAssistantTurnActions
                  visible="always"
                  [actions]="regenerateActions"
                  (actionPicked)="store.regenerate()"
                />
              }
            </pk-assistant-turn>
          }
        }
      </pk-chat-container-content>
      <pk-chat-container-scroll-anchor />
    </pk-chat-container-root>

    @if (!container.isAtBottom()) {
      <button
        hlmBtn
        variant="outline"
        size="icon"
        type="button"
        class="bg-background absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full"
        aria-label="Scroll to latest message"
        data-testid="scroll-to-latest"
        (click)="container.scrollToBottom()"
      >
        <ng-icon name="lucideArrowDown" />
      </button>
    }
  `,
})
export class ChatThread {
  protected readonly store = inject(ChatStore);
  protected readonly regenerateActions = REGENERATE;
}
