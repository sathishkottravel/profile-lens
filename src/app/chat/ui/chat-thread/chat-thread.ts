import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowDown, lucideCircleAlert, lucideRefreshCw } from '@ng-icons/lucide';
import { PkChatContainerImports } from '@prompt-kit/chat-container';
import { PkChatTurnImports } from '@prompt-kit/chat-turn';
import { PkMarkdown } from '@prompt-kit/markdown';
import { MessageAction, PkMessageActionsBarImports } from '@prompt-kit/message-actions-bar';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { ChatStore } from '../../state/chat-store';
import { ReplySources } from '../reply-sources/reply-sources';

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
    HlmAlertImports,
    HlmButton,
    NgIcon,
    ReplySources,
  ],
  providers: [provideIcons({ lucideArrowDown, lucideCircleAlert, lucideRefreshCw })],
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
              [streaming]="message.status === 'pending' || message.status === 'streaming'"
            >
              @if (message.status === 'pending') {
                <p
                  class="shimmer text-muted-foreground text-sm"
                  role="status"
                  data-testid="thinking"
                >
                  Thinking…
                </p>
              } @else if (message.content) {
                <pk-markdown class="pl-markdown" linkPolicy="strict" [content]="message.content" />
              }
              @if (store.activity(); as activity) {
                @if (activity.replyId === message.id) {
                  <p
                    class="text-muted-foreground mt-2 text-xs"
                    role="status"
                    aria-live="polite"
                    data-testid="activity"
                  >
                    {{ activity.text }}
                  </p>
                }
              }
              @if (message.status === 'stopped') {
                <p class="text-muted-foreground mt-2 text-xs">Response stopped.</p>
              }
              @if (message.status === 'error') {
                <div hlmAlert variant="destructive" class="mt-3" data-testid="reply-error">
                  <ng-icon name="lucideCircleAlert" aria-hidden="true" />
                  <p hlmAlertDescription>{{ message.error }}</p>
                  @if (message.id === store.retryableId()) {
                    <div hlmAlertAction>
                      <button hlmBtn variant="outline" size="sm" type="button" (click)="store.retry()">
                        <ng-icon name="lucideRefreshCw" aria-hidden="true" />
                        Retry
                      </button>
                    </div>
                  }
                </div>
              }
              @if (
                (message.status === 'done' || message.status === 'stopped') && message.citations?.length
              ) {
                <app-reply-sources class="mt-3" [citations]="message.citations!" />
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
