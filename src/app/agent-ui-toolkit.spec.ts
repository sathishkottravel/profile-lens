import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PkApprovalImports } from '@prompt-kit/approval';
import { PkCodeBlockImports } from '@prompt-kit/code-block';
import { PkModelSelectorImports, type SelectorModel } from '@prompt-kit/model-selector';
import { PkSourceImports } from '@prompt-kit/source';
import { PkStepsImports } from '@prompt-kit/steps';
import { PkTool, type ToolPart } from '@prompt-kit/tool';
import { PkUsageCard } from '@prompt-kit/usage-card';
import { HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';

/**
 * Smoke test for the agent UI toolkit (openspec change: agentic-chat-ui).
 * Proves the generated prompt-kit components and the Spartan helms they need
 * resolve through their path aliases and render. Not an application feature.
 */
@Component({
  selector: 'app-agent-toolkit-host',
  imports: [
    PkApprovalImports,
    PkCodeBlockImports,
    PkModelSelectorImports,
    PkSourceImports,
    PkStepsImports,
    PkTool,
    PkUsageCard,
    HlmAlertDialogImports,
    HlmCollapsibleImports,
  ],
  template: `
    <pk-tool [toolPart]="tool" />
    <pk-approval title="Send email" [parameters]="[{ label: 'to', value: 'a@b.c' }]" />
    <pk-source href="https://example.com/jane"><pk-source-trigger [label]="1" /></pk-source>
    <pk-steps><pk-steps-trigger>2 steps</pk-steps-trigger><pk-steps-content>x</pk-steps-content></pk-steps>
    <pk-code-block><pk-code-block-code code="{}" language="json" /></pk-code-block>
    <pk-model-selector [models]="models" [(value)]="model" />
    <pk-usage-card display="card" [used]="1500" [limit]="null" label="Total tokens" locale="en-US" />
  `,
})
class AgentToolkitHost {
  readonly tool: ToolPart = { type: 'search_profile', state: 'output-available', input: { q: 'x' } };
  readonly models: SelectorModel[] = [{ id: 'mock:fast', name: 'Fast', maker: 'Mock' }];
  readonly model = signal<string | null>('mock:fast');
}

describe('agent UI toolkit', () => {
  let fixture: ComponentFixture<AgentToolkitHost>;
  let el: HTMLElement;

  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    } as unknown as typeof ResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AgentToolkitHost] }).compileComponents();
    fixture = TestBed.createComponent(AgentToolkitHost);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('renders every generated agent component', () => {
    expect(el.querySelector('pk-tool')?.textContent).toContain('search_profile');
    expect(el.querySelector('pk-approval')?.textContent).toContain('Send email');
    expect(el.querySelector('pk-source-trigger a')?.getAttribute('href')).toBe(
      'https://example.com/jane',
    );
    expect(el.querySelector('pk-steps')).toBeTruthy();
    expect(el.querySelector('pk-code-block')).toBeTruthy();
    expect(el.querySelector('pk-model-selector button')?.textContent).toContain('Fast');
    expect(el.querySelector('pk-usage-card')?.textContent).toContain('1,500');
  });
});
