import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFileUp, lucideX } from '@ng-icons/lucide';
import { PkComposerImports } from '@prompt-kit/composer';
import { PkFileUploadImports } from '@prompt-kit/file-upload';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import {
  HlmSidebarImports,
  HlmSidebarService,
  provideHlmSidebarConfig,
} from '@spartan-ng/helm/sidebar';
import { ChatHeader } from './ui/chat-header/chat-header';
import { ChatSidebar } from './ui/chat-sidebar/chat-sidebar';
import { ChatThread } from './ui/chat-thread/chat-thread';
import { ChatWelcome } from './ui/chat-welcome/chat-welcome';
import { ProfileSourceBar } from './ui/profile-source-bar/profile-source-bar';
import { AWAITING_APPROVAL_HINT, ChatStore } from './state/chat-store';
import { ThemeStore } from './state/theme-store';
import { DOCUMENT_ACCEPT } from './utils/document-rules';

/** The Profile Lens chat workspace: sidebar, header, conversation and composer. */
@Component({
  selector: 'app-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HlmSidebarImports,
    HlmAlertImports,
    HlmButton,
    PkComposerImports,
    PkFileUploadImports,
    NgIcon,
    ChatHeader,
    ChatSidebar,
    ChatThread,
    ChatWelcome,
    ProfileSourceBar,
  ],
  providers: [
    provideIcons({ lucideFileUp, lucideX }),
    // Scoped here (not app-wide) so the sidebar stays in the lazy chat chunk. Docked from 768px up;
    // spartan's default treats exactly 768px as mobile.
    provideHlmSidebarConfig({ mobileBreakpoint: '767.98px' }),
    HlmSidebarService,
  ],
  templateUrl: './chat.html',
})
export class Chat {
  protected readonly store = inject(ChatStore);
  protected readonly accept = DOCUMENT_ACCEPT;
  protected readonly draft = signal('');
  protected readonly awaitingApprovalHint = AWAITING_APPROVAL_HINT;

  constructor() {
    // Instantiating the service applies the saved or system theme.
    inject(ThemeStore);
  }

  protected send(text: string): void {
    this.store.send(text);
  }

  protected attach(files: File[]): void {
    this.store.addDocuments(files);
  }
}
