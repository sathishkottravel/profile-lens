import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronDown,
  lucideCircleAlert,
  lucideGlobe,
  lucideLink,
  lucideLoaderCircle,
  lucidePaperclip,
  lucideX,
} from '@ng-icons/lucide';
import { Attachment as PkAttachment, PkAttachmentPreviewImports } from '@prompt-kit/attachment-preview';
import { FILE_UPLOAD_STATE, PkFileUploadImports } from '@prompt-kit/file-upload';
import { buttonVariants, HlmButton } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInput } from '@spartan-ng/helm/input';
import { ChatStore } from '../../state/chat-store';
import { validateProfileUrl } from '../../utils/profile-url';
import { SAMPLE_PROFILES } from '../../utils/sample-profiles';

let nextId = 0;

/**
 * The person being asked about: a profile URL (chip or input) plus attached documents.
 * `prominent` is the welcome-screen form; `compact` sits above the composer's text box.
 */
@Component({
  selector: 'app-profile-source-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PkAttachmentPreviewImports, PkFileUploadImports, HlmButton, HlmDropdownMenuImports, HlmInput, NgIcon],
  providers: [
    provideIcons({
      lucideChevronDown,
      lucideCircleAlert,
      lucideGlobe,
      lucideLink,
      lucideLoaderCircle,
      lucidePaperclip,
      lucideX,
    }),
  ],
  host: { class: 'flex flex-col gap-2' },
  template: `
    @if (url(); as current) {
      <div
        class="bg-muted text-foreground inline-flex max-w-full items-center gap-2 self-start rounded-full py-1 ps-3 pe-1 text-sm"
        [class.ring-destructive]="ingestion() === 'failed'"
        [class.ring-1]="ingestion() === 'failed'"
        [attr.data-ingestion]="ingestion()"
        data-testid="profile-url-chip"
      >
        @switch (ingestion()) {
          @case ('ingesting') {
            <ng-icon name="lucideLoaderCircle" class="text-muted-foreground shrink-0 animate-spin" aria-hidden="true" />
          }
          @case ('failed') {
            <ng-icon name="lucideCircleAlert" class="text-destructive shrink-0" aria-hidden="true" />
          }
          @default {
            <ng-icon name="lucideGlobe" class="text-muted-foreground shrink-0" aria-hidden="true" />
          }
        }
        <span class="sr-only">Profile:</span>
        <span class="truncate">{{ label(current) }}</span>
        <span aria-live="polite" class="shrink-0 text-xs" data-testid="profile-url-status">
          @switch (ingestion()) {
            @case ('ingesting') {
              <span class="text-muted-foreground">Reading…</span>
            }
            @case ('failed') {
              <span class="text-destructive">Couldn't read</span>
            }
            @case ('ready') {
              <span class="sr-only">ready</span>
            }
          }
        </span>
        @if (ingestion() === 'failed') {
          <button
            hlmBtn
            variant="ghost"
            size="xs"
            type="button"
            class="rounded-full"
            data-testid="retry-ingestion"
            (click)="store.retryIngestion()"
          >
            Retry
          </button>
        }
        <button
          hlmBtn
          variant="ghost"
          size="icon-xs"
          type="button"
          class="rounded-full"
          aria-label="Remove profile URL"
          (click)="store.clearProfileUrl()"
        >
          <ng-icon name="lucideX" />
        </button>
      </div>
    } @else if (variant() === 'prominent' || editing()) {
      <form class="flex flex-col gap-1.5" novalidate (submit)="save($event)">
        <label [for]="inputId" class="sr-only">Website or profile URL</label>
        <div class="flex flex-wrap gap-2">
          <input
            hlmInput
            #urlInput
            type="url"
            inputmode="url"
            autocomplete="url"
            class="min-w-48 flex-1"
            placeholder="Paste a website or profile URL"
            [id]="inputId"
            [value]="draft()"
            [attr.aria-invalid]="error() ? true : null"
            [attr.aria-describedby]="error() ? errorId : null"
            (input)="onInput(urlInput.value)"
            (keydown.escape)="cancel()"
          />
          <button hlmBtn variant="secondary" type="submit">Add</button>
          @if (variant() === 'prominent') {
            <button
              hlmBtn
              variant="outline"
              type="button"
              data-testid="sample-profiles-trigger"
              [hlmDropdownMenuTrigger]="samplesMenu"
              align="end"
            >
              Try a sample
              <ng-icon name="lucideChevronDown" aria-hidden="true" />
            </button>
            <ng-template #samplesMenu>
              <hlm-dropdown-menu class="w-72" data-testid="sample-profiles-menu">
                @for (sample of samples; track sample.url) {
                  <button
                    hlmDropdownMenuItem
                    type="button"
                    class="flex-col items-start gap-0.5"
                    (triggered)="apply(sample.url)"
                  >
                    <span class="font-medium">{{ sample.name }}</span>
                    <span class="text-muted-foreground text-xs">{{ sample.description }}</span>
                  </button>
                }
              </hlm-dropdown-menu>
            </ng-template>
          }
          @if (variant() === 'prominent' && canAttach) {
            <pk-file-upload-trigger [class]="attachClass">
              <ng-icon name="lucidePaperclip" aria-hidden="true" />
              Attach CV
            </pk-file-upload-trigger>
          }
        </div>
        @if (error(); as message) {
          <p [id]="errorId" class="text-destructive text-xs" role="alert">{{ message }}</p>
        }
      </form>
    } @else {
      <button
        hlmBtn
        variant="ghost"
        size="sm"
        type="button"
        class="text-muted-foreground self-start"
        (click)="editing.set(true)"
      >
        <ng-icon name="lucideLink" aria-hidden="true" />
        Add profile URL
      </button>
    }

    @if (documents().length) {
      <pk-attachment-preview
        class="flex flex-wrap gap-2"
        [attachments]="documents()"
        (removed)="store.removeDocument($event)"
      />
      @if (store.mode === 'backend') {
        <p class="text-muted-foreground text-xs" data-testid="documents-local-note">
          {{ documents().length === 1 ? 'This document stays' : 'These documents stay' }} in your browser and
          {{ documents().length === 1 ? "isn't" : "aren't" }} used by the assistant.
        </p>
      }
    }
  `,
})
export class ProfileSourceBar {
  protected readonly store = inject(ChatStore);
  /** The Attach CV button needs an enclosing pk-file-upload (the chat shell provides one). */
  protected readonly canAttach = inject(FILE_UPLOAD_STATE, { optional: true }) !== null;

  public readonly variant = input<'prominent' | 'compact'>('compact');

  protected readonly url = this.store.profileUrl;
  protected readonly ingestion = this.store.profileIngestion;
  /** Attached documents in the shape the preview component expects. */
  protected readonly documents = computed(() =>
    this.store.documents().map(
      ({ id, name, size, mimeType }): PkAttachment => ({ id, name, size, mimeType, type: 'file' }),
    ),
  );
  protected readonly samples = SAMPLE_PROFILES;
  protected readonly draft = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly editing = signal(false);

  protected readonly inputId = `profile-url-${nextId++}`;
  protected readonly errorId = `${this.inputId}-error`;
  protected readonly attachClass = buttonVariants({ variant: 'outline' });

  protected label(url: string): string {
    return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  }

  protected onInput(value: string): void {
    this.draft.set(value);
    if (this.error()) this.error.set(null);
  }

  protected save(event: Event): void {
    event.preventDefault();
    this.apply(this.draft());
  }

  /** Validates `value` and, if valid, sets it as the profile URL: shared by Add and the sample menu. */
  protected apply(value: string): void {
    const result = validateProfileUrl(value);
    if (!result.ok) {
      this.error.set(result.error);
      return;
    }
    this.store.setProfileUrl(result.url);
    this.draft.set('');
    this.error.set(null);
    this.editing.set(false);
  }

  protected cancel(): void {
    this.draft.set('');
    this.error.set(null);
    this.editing.set(false);
  }
}
