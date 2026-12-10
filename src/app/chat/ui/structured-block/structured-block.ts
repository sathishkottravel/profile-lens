import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideCopy } from '@ng-icons/lucide';
import { PkCodeBlockImports } from '@prompt-kit/code-block';
import { HlmButton } from '@spartan-ng/helm/button';
import type { StructuredBlock } from '../../models/chat.models';
import { jsonOf } from '../../utils/structured';

/**
 * One structured block of a reply: a captioned table, a labelled list, or highlighted JSON with
 * Copy. Values are interpolated, never set as HTML, so they always render as text.
 */
@Component({
  selector: 'app-structured-block',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PkCodeBlockImports, HlmButton, NgIcon],
  providers: [provideIcons({ lucideCheck, lucideCopy })],
  host: { class: 'block', '[attr.data-kind]': 'block().kind', 'data-testid': 'structured-block' },
  template: `
    @let b = block();
    @switch (b.kind) {
      @case ('table') {
        <div class="border-border overflow-x-auto rounded-lg border" data-testid="table-scroll">
          <table class="w-full text-sm">
            @if (b.title) {
              <caption class="text-muted-foreground px-3 py-2 text-left text-xs font-medium">{{ b.title }}</caption>
            }
            <thead class="bg-muted/50">
              <tr>
                @for (column of b.columns; track $index) {
                  <th scope="col" class="px-3 py-2 text-left font-medium whitespace-nowrap">{{ column }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of b.rows; track $index) {
                <tr class="border-border border-t">
                  @for (value of row; track $index) {
                    <td class="px-3 py-2 align-top">{{ value }}</td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      @case ('key-value') {
        <div class="border-border rounded-lg border p-3">
          @if (b.title) {
            <p class="text-muted-foreground mb-2 text-xs font-medium">{{ b.title }}</p>
          }
          <dl class="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
            @for (item of b.items; track $index) {
              <dt class="text-muted-foreground">{{ item.label }}</dt>
              <dd class="min-w-0 break-words">{{ item.value }}</dd>
            }
          </dl>
        </div>
      }
      @case ('json') {
        <pk-code-block>
          <pk-code-block-group class="border-border border-b px-3 py-1.5">
            <span class="text-muted-foreground text-xs font-medium">{{ b.title || 'JSON' }}</span>
            <button
              hlmBtn
              variant="ghost"
              size="icon-sm"
              type="button"
              [attr.aria-label]="copied() ? 'Copied' : 'Copy JSON'"
              (click)="copy()"
            >
              <ng-icon [name]="copied() ? 'lucideCheck' : 'lucideCopy'" aria-hidden="true" />
            </button>
          </pk-code-block-group>
          <pk-code-block-code [code]="json()" language="json" />
        </pk-code-block>
      }
    }
  `,
})
export class StructuredBlockView {
  public readonly block = input.required<StructuredBlock>();

  protected readonly copied = signal(false);
  protected readonly json = computed(() => {
    const b = this.block();
    return b.kind === 'json' ? jsonOf(b.data) : '';
  });

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.json());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      // Clipboard blocked: nothing to confirm.
    }
  }
}
