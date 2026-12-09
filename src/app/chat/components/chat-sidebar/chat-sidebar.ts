import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideScanSearch, lucideSquarePen } from '@ng-icons/lucide';
import { ConversationRename, PkConversationListImports } from '@prompt-kit/conversation-list';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { ChatStore } from '../../services/chat-store';

@Component({
  selector: 'app-chat-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmSidebarImports, PkConversationListImports, HlmButton, NgIcon],
  providers: [provideIcons({ lucideScanSearch, lucideSquarePen })],
  host: { class: 'contents' },
  template: `
    <div hlmSidebarHeader class="gap-3 px-3 pt-3">
      <div class="flex items-center gap-2 px-1 text-sm font-semibold">
        <ng-icon name="lucideScanSearch" class="text-base" aria-hidden="true" />
        Profile Lens
      </div>
      <button hlmBtn variant="outline" class="w-full justify-start gap-2" (click)="newChat()">
        <ng-icon name="lucideSquarePen" aria-hidden="true" />
        New chat
      </button>
    </div>
    <div hlmSidebarContent class="px-2 pb-3">
      <nav aria-label="Conversation history">
        <pk-conversation-list
          groupBy="date"
          [conversations]="store.conversations()"
          [activeId]="store.activeId()"
          (selected)="select($event)"
          (renamed)="rename($event)"
          (deleted)="store.delete($event)"
        >
          <p pkConversationListEmpty class="text-muted-foreground px-2.5 py-4 text-sm">
            No conversations yet.
          </p>
        </pk-conversation-list>
      </nav>
    </div>
  `,
})
export class ChatSidebar {
  protected readonly store = inject(ChatStore);
  private readonly sidebar = inject(HlmSidebarService);

  protected newChat(): void {
    this.store.newChat();
    this.closeOnMobile();
  }

  protected select(id: string): void {
    this.store.select(id);
    this.closeOnMobile();
  }

  protected rename(event: ConversationRename): void {
    this.store.rename(event.id, event.title);
  }

  private closeOnMobile(): void {
    if (this.sidebar.isMobile()) this.sidebar.setOpenMobile(false);
  }
}
