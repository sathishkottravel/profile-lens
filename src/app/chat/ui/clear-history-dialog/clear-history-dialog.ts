import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmButton } from '@spartan-ng/helm/button';

/**
 * The "Clear history" action and its confirmation. The dialog says how many conversations go and
 * that it can't be undone; cancelling closes it and returns focus to the action.
 */
@Component({
  selector: 'app-clear-history-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmAlertDialogImports, HlmButton, NgIcon],
  providers: [provideIcons({ lucideTrash2 })],
  host: { class: 'block' },
  template: `
    <hlm-alert-dialog>
      <button
        hlmAlertDialogTrigger
        hlmBtn
        variant="ghost"
        size="sm"
        type="button"
        class="text-muted-foreground hover:text-destructive w-full justify-start gap-2"
        data-testid="clear-history"
      >
        <ng-icon name="lucideTrash2" aria-hidden="true" />
        Clear history
      </button>
      <hlm-alert-dialog-content *hlmAlertDialogPortal="let ctx" data-testid="clear-history-dialog">
        <hlm-alert-dialog-header>
          <h2 hlmAlertDialogTitle>Clear history?</h2>
          <p hlmAlertDialogDescription>{{ description() }}</p>
        </hlm-alert-dialog-header>
        <hlm-alert-dialog-footer>
          <button hlmAlertDialogCancel data-testid="clear-history-cancel">Cancel</button>
          <button
            hlmAlertDialogAction
            variant="destructive"
            data-testid="clear-history-confirm"
            (click)="confirmed.emit(); ctx.close()"
          >
            Delete all
          </button>
        </hlm-alert-dialog-footer>
      </hlm-alert-dialog-content>
    </hlm-alert-dialog>
  `,
})
export class ClearHistoryDialog {
  /** How many conversations would be deleted. */
  public readonly count = input.required<number>();
  public readonly confirmed = output<void>();

  protected readonly description = computed(() => {
    const n = this.count();
    const what = n === 1 ? '1 conversation' : `all ${n} conversations`;
    return `This deletes ${what} from this browser. This can't be undone.`;
  });
}
