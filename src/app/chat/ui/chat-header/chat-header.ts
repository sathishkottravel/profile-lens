import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMoon, lucidePanelLeft, lucideSquarePen, lucideSun } from '@ng-icons/lucide';
import { PkModelSelectorImports } from '@prompt-kit/model-selector';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { ChatStore } from '../../state/chat-store';
import { DEFAULT_MODEL_LABEL, ModelStore } from '../../state/model-store';
import { ThemeStore } from '../../state/theme-store';

@Component({
  selector: 'app-chat-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, NgIcon, PkModelSelectorImports],
  providers: [provideIcons({ lucidePanelLeft, lucideSquarePen, lucideSun, lucideMoon })],
  host: { class: 'flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:px-3' },
  template: `
    <button
      hlmBtn
      variant="ghost"
      size="icon"
      type="button"
      data-testid="sidebar-toggle"
      [attr.aria-expanded]="sidebarOpen()"
      [attr.aria-label]="sidebarOpen() ? 'Close sidebar' : 'Open sidebar'"
      (click)="sidebar.toggleSidebar()"
    >
      <ng-icon name="lucidePanelLeft" class="text-lg" />
    </button>
    @if (!sidebarOpen() || sidebar.isMobile()) {
      <button
        hlmBtn
        variant="ghost"
        size="icon"
        type="button"
        aria-label="New chat"
        (click)="store.newChat()"
      >
        <ng-icon name="lucideSquarePen" class="text-lg" />
      </button>
    }
    <h1 class="min-w-0 flex-1 truncate px-1 text-sm font-medium">{{ store.title() }}</h1>
    <pk-model-selector
      class="max-w-44 sm:max-w-60"
      data-testid="model-picker"
      title="Choose a model"
      [placeholder]="defaultModelLabel"
      [models]="models.models()"
      [value]="models.currentId()"
      (selected)="models.select($event)"
    />
    <button
      hlmBtn
      variant="ghost"
      size="icon"
      type="button"
      data-testid="theme-toggle"
      [attr.aria-label]="theme.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
      (click)="theme.toggle()"
    >
      <ng-icon [name]="theme.theme() === 'dark' ? 'lucideSun' : 'lucideMoon'" class="text-lg" />
    </button>
  `,
})
export class ChatHeader {
  protected readonly store = inject(ChatStore);
  protected readonly theme = inject(ThemeStore);
  protected readonly models = inject(ModelStore);
  protected readonly defaultModelLabel = DEFAULT_MODEL_LABEL;
  protected readonly sidebar = inject(HlmSidebarService);

  /** Desktop: the docked sidebar's state. Mobile: whether the drawer is open. */
  protected readonly sidebarOpen = computed(() =>
    this.sidebar.isMobile() ? this.sidebar.openMobile() : this.sidebar.open(),
  );
}
