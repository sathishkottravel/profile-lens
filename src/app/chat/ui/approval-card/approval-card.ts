import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleCheck, lucideCircleX } from '@ng-icons/lucide';
import { PkApprovalImports } from '@prompt-kit/approval';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import type { Message } from '../../models/chat.models';
import { ChatStore } from '../../state/chat-store';

/**
 * The approval request a reply paused on. Undecided, it is prompt-kit's approval card with
 * Approve / Reject; once decided it shows the decision instead of the buttons, with a spinner
 * while the reply continues.
 */
@Component({
  selector: 'app-approval-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PkApprovalImports, HlmBadge, HlmSpinner, NgIcon],
  providers: [provideIcons({ lucideCircleCheck, lucideCircleX })],
  host: { class: 'block', 'data-testid': 'approval-card' },
  template: `
    @let a = message().approval!;
    @if (!a.decision) {
      <pk-approval
        [title]="a.title"
        [description]="a.description"
        [action]="a.action"
        [severity]="a.severity"
        [parameters]="a.parameters"
        [pending]="!canDecide()"
        (approved)="decide('approve')"
        (rejected)="decide('reject')"
      />
    } @else {
      <div class="border-border bg-card rounded-xl border p-4" data-testid="approval-decided">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="text-base leading-tight font-medium">{{ a.title }}</h3>
            @if (a.parameters.length) {
              <dl class="text-muted-foreground mt-2 grid grid-cols-[max-content_1fr] gap-x-3 text-xs">
                @for (p of a.parameters; track p.label) {
                  <dt>{{ p.label }}</dt>
                  <dd class="truncate font-mono">{{ p.value }}</dd>
                }
              </dl>
            }
          </div>
          <span hlmBadge [variant]="a.decision === 'approve' ? 'default' : 'secondary'" data-testid="approval-decision">
            <ng-icon [name]="a.decision === 'approve' ? 'lucideCircleCheck' : 'lucideCircleX'" aria-hidden="true" />
            {{ a.decision === 'approve' ? 'Approved' : 'Rejected' }}
          </span>
        </div>
        @if (sending()) {
          <p class="text-muted-foreground mt-3 flex items-center gap-2 text-xs" role="status">
            <hlm-spinner class="text-[length:--spacing(3)]" />
            Continuing with your decision…
          </p>
        }
      </div>
    }
  `,
})
export class ApprovalCard {
  public readonly message = input.required<Message>();

  private readonly store = inject(ChatStore);

  /** The buttons work only while this reply is the one waiting for a decision. */
  protected readonly canDecide = computed(() => this.store.awaitingApprovalId() === this.message().id);
  /** The decision went out and the reply is continuing. */
  protected readonly sending = computed(() => ['pending', 'streaming'].includes(this.message().status));

  constructor() {
    // pk-approval treats Enter anywhere inside the card as Approve, even on the Reject button.
    // On a button, let the button itself handle Enter.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      'keydown',
      (event: KeyboardEvent) => {
        if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) event.stopPropagation();
      },
      { capture: true },
    );
  }

  protected decide(decision: 'approve' | 'reject'): void {
    this.store.decide(this.message().id, decision);
  }
}
