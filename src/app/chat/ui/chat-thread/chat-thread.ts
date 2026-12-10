import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowDown,
  lucideBrain,
  lucideCircleAlert,
  lucideHand,
  lucidePenLine,
  lucideRefreshCw,
  lucideSearch,
  lucideWrench,
} from '@ng-icons/lucide';
import { PkChatContainerImports } from '@prompt-kit/chat-container';
import { PkChatTurnImports } from '@prompt-kit/chat-turn';
import { PkMarkdown } from '@prompt-kit/markdown';
import { MessageAction, PkMessageActionsBarImports } from '@prompt-kit/message-actions-bar';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import type { AgentPhase } from '../../infrastructure/chat-api/protocol';
import type { Message } from '../../models/chat.models';
import { ChatStore } from '../../state/chat-store';
import { PHASE_LABELS } from '../../state/reply-reducer';
import { replyCopyText } from '../../utils/structured';
import { AgentSteps } from '../agent-steps/agent-steps';
import { ApprovalCard } from '../approval-card/approval-card';
import { CitationMarkers } from '../citation-chip/citation-chip';
import { ReplyDiagnostics } from '../reply-diagnostics/reply-diagnostics';
import { ReplySources } from '../reply-sources/reply-sources';
import { StructuredBlockView } from '../structured-block/structured-block';

const PHASE_ICONS: Record<AgentPhase, string> = {
  thinking: 'lucideBrain',
  retrieving: 'lucideSearch',
  'calling-tool': 'lucideWrench',
  'awaiting-approval': 'lucideHand',
  writing: 'lucidePenLine',
};

/** Replies in these states can show their Details. */
const SETTLED = new Set<Message['status']>(['done', 'stopped', 'error', 'awaiting-approval']);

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
    AgentSteps,
    ApprovalCard,
    CitationMarkers,
    ReplyDiagnostics,
    ReplySources,
    StructuredBlockView,
  ],
  providers: [
    provideIcons({
      lucideArrowDown,
      lucideBrain,
      lucideCircleAlert,
      lucideHand,
      lucidePenLine,
      lucideRefreshCw,
      lucideSearch,
      lucideWrench,
    }),
  ],
  host: { class: 'relative flex min-h-0 flex-1 flex-col' },
  template: `
    <pk-chat-container-root #container class="min-h-0 flex-1" aria-label="Conversation">
      <pk-chat-container-content class="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6">
        @for (message of store.messages(); track message.id) {
          @if (message.role === 'user') {
            <pk-user-turn data-testid="user-turn">{{ message.content }}</pk-user-turn>
          } @else {
            @let live = store.liveStatus()?.replyId === message.id ? store.liveStatus() : null;
            <pk-assistant-turn
              data-testid="assistant-turn"
              [copyText]="copyText(message)"
              [streaming]="message.status === 'pending' || message.status === 'streaming'"
            >
              @if (message.steps?.length || message.retrievals?.length) {
                <app-agent-steps class="mb-3" [steps]="message.steps" [retrievals]="message.retrievals" />
              }
              @if (message.status === 'pending' && !live) {
                <p
                  class="shimmer text-muted-foreground text-sm"
                  role="status"
                  data-testid="thinking"
                >
                  Thinking…
                </p>
              } @else if (message.content) {
                <pk-markdown
                  class="pl-markdown"
                  linkPolicy="strict"
                  [content]="message.content"
                  [appCitationMarkers]="message.citations"
                />
              }
              @for (block of message.blocks; track $index) {
                <app-structured-block class="mt-3" [block]="block" />
              }
              @if (message.approval) {
                <app-approval-card class="mt-3" [message]="message" />
              }
              @if (live) {
                <p
                  class="text-muted-foreground mt-2 flex items-center gap-1.5 text-xs"
                  [class.shimmer]="live.phase === 'thinking'"
                  role="status"
                  aria-live="polite"
                  data-testid="agent-status"
                  [attr.data-phase]="live.phase"
                >
                  <ng-icon [name]="phaseIcons[live.phase]" aria-hidden="true" />
                  <span>{{ statusText(live.phase, live.label) }}</span>
                </p>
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
              @if (settled.has(message.status)) {
                <app-reply-diagnostics class="mt-2" [message]="message" />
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
  protected readonly phaseIcons = PHASE_ICONS;
  protected readonly settled = SETTLED;
  protected readonly copyText = replyCopyText;

  /** "Thinking…", or "Calling a tool · Reading example.com…" with a label. */
  protected statusText(phase: AgentPhase, label?: string): string {
    return label ? `${PHASE_LABELS[phase]} · ${label.replace(/(…|\.\.\.)$/, '')}…` : `${PHASE_LABELS[phase]}…`;
  }
}
