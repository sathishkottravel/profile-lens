import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  computed,
  createComponent,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  untracked,
} from '@angular/core';
import { BrnHoverCardContent } from '@spartan-ng/brain/hover-card';
import { HlmHoverCardImports } from '@spartan-ng/helm/hover-card';
import type { Citation } from '../../models/chat.models';
import { insertMarkerHosts, MARKER_HOST_ATTR } from '../../utils/citation-markers';

/**
 * An inline `[n]` citation chip in reply text. Hovering or focusing it previews the source;
 * a URL chip opens the source in a new tab, like the Sources row. Loads nothing from the network.
 *
 * Built on the Spartan hover card, like `app-reply-sources`, rather than prompt-kit's `pk-source`:
 * that one's trigger and content live in separate component views, so its card never opens, and
 * its preview loads favicons from a third-party service.
 */
@Component({
  selector: 'app-citation-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmHoverCardImports, BrnHoverCardContent],
  host: { class: 'inline-block align-baseline' },
  template: `
    @let c = citation();
    <hlm-hover-card>
      @if (c.kind === 'url' && c.href) {
        <a
          hlmHoverCardTrigger
          [href]="c.href"
          target="_blank"
          rel="noopener noreferrer"
          [attr.aria-label]="name()"
          [class]="chipClass"
          data-testid="citation-chip"
          >{{ c.marker }}</a
        >
      } @else {
        <span
          hlmHoverCardTrigger
          tabindex="0"
          role="note"
          [attr.aria-label]="name()"
          [class]="chipClass"
          data-testid="citation-chip"
          >{{ c.marker }}</span
        >
      }
      <div *brnHoverCardContent hlmHoverCardContent class="w-72 p-0 shadow-xs" data-testid="citation-chip-card">
        <div class="flex flex-col gap-1.5 p-3">
          <span class="text-primary truncate text-sm">{{ c.label }}</span>
          <span class="line-clamp-2 text-sm font-medium">{{ c.title }}</span>
          <span class="text-muted-foreground line-clamp-2 text-sm">{{ c.description }}</span>
        </div>
      </div>
    </hlm-hover-card>
  `,
})
export class CitationChip {
  public readonly citation = input.required<Citation>();

  protected readonly chipClass =
    'bg-muted text-muted-foreground hover:bg-muted-foreground/30 hover:text-primary focus-visible:ring-ring mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 align-[0.1em] text-[10px] font-medium tabular-nums no-underline transition-colors focus-visible:ring-2 focus-visible:outline-none';

  /** "Source 1: example.com". */
  protected readonly name = computed(() => `Source ${this.citation().marker}: ${this.citation().label}`);
}

/**
 * Turns `[n]` markers in the rendered reply under its host into citation chips, for citations that
 * carry marker `n`. Runs after every render of the Markdown (it is replaced while streaming) and
 * whenever the citations change.
 */
@Directive({ selector: '[appCitationMarkers]' })
export class CitationMarkers {
  public readonly citations = input<readonly Citation[] | undefined>(undefined, { alias: 'appCitationMarkers' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly chips: ComponentRef<CitationChip>[] = [];
  private readonly byMarker = computed(() => {
    const map = new Map<number, Citation>();
    for (const c of this.citations() ?? []) if (c.marker !== undefined && !map.has(c.marker)) map.set(c.marker, c);
    return map;
  });
  private readonly observer = new MutationObserver(() => this.process());

  constructor() {
    this.observer.observe(this.host, { childList: true, subtree: true, characterData: true });
    effect(() => {
      this.byMarker();
      untracked(() => this.process());
    });
    inject(DestroyRef).onDestroy(() => {
      this.observer.disconnect();
      for (const chip of this.chips.splice(0)) this.destroy(chip);
    });
  }

  private process(): void {
    // Chips whose text was replaced by a new render are gone.
    for (let i = this.chips.length - 1; i >= 0; i--) {
      if (!this.chips[i].location.nativeElement.isConnected) this.destroy(this.chips.splice(i, 1)[0]);
    }
    const byMarker = this.byMarker();
    // A citation may have arrived after its marker was rendered; refresh existing chips.
    for (const chip of this.chips) {
      const marker = Number((chip.location.nativeElement as HTMLElement).getAttribute(MARKER_HOST_ATTR));
      const citation = byMarker.get(marker);
      if (citation) chip.setInput('citation', citation);
    }
    this.observer.disconnect();
    try {
      for (const { host, marker } of insertMarkerHosts(this.host, new Set(byMarker.keys()))) {
        const chip = createComponent(CitationChip, { environmentInjector: this.injector, hostElement: host });
        chip.setInput('citation', byMarker.get(marker)!);
        this.appRef.attachView(chip.hostView);
        chip.changeDetectorRef.detectChanges();
        this.chips.push(chip);
      }
    } finally {
      this.observer.takeRecords();
      this.observer.observe(this.host, { childList: true, subtree: true, characterData: true });
    }
  }

  private destroy(chip: ComponentRef<CitationChip>): void {
    this.appRef.detachView(chip.hostView);
    chip.destroy();
  }
}
