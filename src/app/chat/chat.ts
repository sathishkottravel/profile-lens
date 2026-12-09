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
import { ChatHeader } from './components/chat-header/chat-header';
import { ChatSidebar } from './components/chat-sidebar/chat-sidebar';
import { ChatThread } from './components/chat-thread/chat-thread';
import { ChatWelcome } from './components/chat-welcome/chat-welcome';
import { ProfileSourceBar } from './components/profile-source-bar/profile-source-bar';
import { ChatStore } from './services/chat-store';
import { ThemeService } from './services/theme';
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

  constructor() {
    // Instantiating the service applies the saved or system theme.
    inject(ThemeService);
  }

  protected send(text: string): void {
    this.store.send(text);
  }

  protected attach(files: File[]): void {
    this.store.addDocuments(files);
  }
}
