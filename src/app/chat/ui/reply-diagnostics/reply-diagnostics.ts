import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideChevronDown, lucideCopy } from '@ng-icons/lucide';
import { PkUsageCard } from '@prompt-kit/usage-card';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import type { Message } from '../../models/chat.models';
import { formatDuration } from '../agent-steps/agent-steps';

export const UNKNOWN = '—';
const numbers = new Intl.NumberFormat('en-US');

/**
 * A reply's collapsed "Details": trace id (with copy), model, the latency the app measured and the
 * token usage the assistant reported. Unknown values show "—".
 */
@Component({
  selector: 'app-reply-diagnostics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmCollapsibleImports, HlmButton, PkUsageCard, NgIcon],
  providers: [provideIcons({ lucideCheck, lucideChevronDown, lucideCopy })],
  host: { class: 'block', 'data-testid': 'reply-diagnostics' },
  template: `
    <div hlmCollapsible [(expanded)]="open">
      <button
        hlmCollapsibleTrigger
        type="button"
        class="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs"
        data-testid="diagnostics-toggle"
      >
        Details
        <ng-icon name="lucideChevronDown" class="transition-transform" [class.rotate-180]="open()" aria-hidden="true" />
      </button>
      <hlm-collapsible-content>
        <div class="border-border mt-2 rounded-lg border p-3 text-xs" data-testid="diagnostics-panel">
          <dl class="grid grid-cols-[max-content_1fr] items-center gap-x-4 gap-y-1.5">
            <dt class="text-muted-foreground">Trace ID</dt>
            <dd class="flex min-w-0 items-center gap-1">
              <span class="truncate font-mono" data-testid="trace-id">{{ d().traceId ?? unknown }}</span>
              @if (d().traceId) {
                <button
                  hlmBtn
                  variant="ghost"
                  size="icon-xs"
                  type="button"
                  [attr.aria-label]="copied() ? 'Copied' : 'Copy trace ID'"
                  (click)="copyTraceId()"
                >
                  <ng-icon [name]="copied() ? 'lucideCheck' : 'lucideCopy'" aria-hidden="true" />
                </button>
              }
            </dd>
            <dt class="text-muted-foreground">Model</dt>
            <dd class="truncate font-mono" data-testid="model">{{ model() }}</dd>
            <dt class="text-muted-foreground">First token</dt>
            <dd data-testid="first-token">{{ ms(d().firstTokenMs) }}</dd>
            <dt class="text-muted-foreground">Total time</dt>
            <dd data-testid="total-time">{{ ms(d().totalMs) }}</dd>
            <dt class="text-muted-foreground">Tokens</dt>
            <dd data-testid="tokens">
              {{ count(d().inputTokens) }} in / {{ count(d().outputTokens) }} out / {{ count(d().totalTokens) }} total
            </dd>
          </dl>
          @if (d().totalTokens !== undefined) {
            <pk-usage-card
              class="mt-3"
              display="card"
              [used]="d().totalTokens!"
              [limit]="null"
              label="Total tokens"
              unit="tokens"
              locale="en-US"
            />
          }
        </div>
      </hlm-collapsible-content>
    </div>
  `,
})
export class ReplyDiagnostics {
  public readonly message = input.required<Message>();

  protected readonly open = signal(false);
  protected readonly copied = signal(false);
  protected readonly unknown = UNKNOWN;
  protected readonly d = computed(() => this.message().diagnostics ?? {});
  /** The model that answered, else the one that was asked for. */
  protected readonly model = computed(() => this.d().model ?? this.message().requestedModel ?? UNKNOWN);

  protected ms(value: number | undefined): string {
    return value === undefined ? UNKNOWN : formatDuration(value);
  }

  protected count(value: number | undefined): string {
    return value === undefined ? UNKNOWN : numbers.format(value);
  }

  protected async copyTraceId(): Promise<void> {
    const id = this.d().traceId;
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      // Clipboard blocked: nothing to confirm.
    }
  }
}
