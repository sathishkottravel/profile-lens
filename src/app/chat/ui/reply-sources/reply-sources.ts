import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFileText } from '@ng-icons/lucide';
import { BrnHoverCardContent } from '@spartan-ng/brain/hover-card';
import { HlmHoverCardImports } from '@spartan-ng/helm/hover-card';
import type { Citation } from '../../models/chat.models';

/**
 * The "Sources" row under a reply. URL citations are links with a Spartan hover card giving the
 * title and description; nothing here loads favicons or previews, so showing a citation makes no
 * network request. Document citations are plain labels: files are never uploaded.
 *
 * Not prompt-kit's `pk-source`: its trigger and content live in separate component views, so
 * the hover card's content query never links them and the card never opens.
 */
@Component({
  selector: 'app-reply-sources',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmHoverCardImports, BrnHoverCardContent, NgIcon],
  providers: [provideIcons({ lucideFileText })],
  host: { class: 'flex flex-wrap items-center gap-1.5', 'data-testid': 'reply-sources' },
  template: `
    <span class="text-muted-foreground me-0.5 text-xs font-medium">Sources</span>
    @for (citation of citations(); track citation.id) {
      @if (citation.kind === 'url' && citation.href) {
        <hlm-hover-card>
          <a
            hlmHoverCardTrigger
            [href]="citation.href"
            target="_blank"
            rel="noopener noreferrer"
            class="bg-muted text-muted-foreground hover:bg-muted-foreground/30 hover:text-primary inline-flex h-5 max-w-40 items-center rounded-full px-2 text-xs no-underline transition-colors"
            data-testid="url-citation"
          >
            <span class="truncate">{{ citation.label }}</span>
          </a>
          <div *brnHoverCardContent hlmHoverCardContent class="w-72 p-0 shadow-xs" data-testid="citation-card">
            <a
              [href]="citation.href"
              target="_blank"
              rel="noopener noreferrer"
              class="flex flex-col gap-1.5 p-3"
            >
              <span class="text-primary truncate text-sm">{{ citation.label }}</span>
              <span class="line-clamp-2 text-sm font-medium">{{ citation.title }}</span>
              <span class="text-muted-foreground line-clamp-2 text-sm">{{ citation.description }}</span>
            </a>
          </div>
        </hlm-hover-card>
      } @else {
        <span
          class="bg-muted text-muted-foreground inline-flex h-5 max-w-40 items-center gap-1 rounded-full px-2 text-xs"
          [title]="citation.description"
          data-testid="document-citation"
        >
          <ng-icon name="lucideFileText" class="shrink-0" size="12" aria-hidden="true" />
          <span class="truncate">{{ citation.label }}</span>
        </span>
      }
    }
  `,
})
export class ReplySources {
  public readonly citations = input.required<readonly Citation[]>();
}
