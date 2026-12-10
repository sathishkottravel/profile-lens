import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideFileSearch, lucideWrench } from '@ng-icons/lucide';
import { PkStepsImports } from '@prompt-kit/steps';
import { PkTool, type ToolPart, type ToolState } from '@prompt-kit/tool';
import type { Retrieval, ToolStep } from '../../models/chat.models';

/** Tool input or output whose JSON is longer than this is shown cut off, with "Show all". */
export const PREVIEW_CHARS = 600;

const TOOL_STATE: Record<ToolStep['state'], ToolState> = {
  running: 'input-streaming',
  done: 'output-available',
  error: 'output-error',
  stopped: 'output-error',
};

const STATE_LABEL: Record<ToolStep['state'], string> = {
  running: 'Running',
  done: 'Done',
  error: 'Failed',
  stopped: 'Stopped',
};

let nextId = 0;

/** The JSON text of a value, or the value itself when it already is (cut-off) JSON text. */
function jsonText(value: unknown, alreadyText: boolean): string {
  if (alreadyText && typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

/** A tool input or output as the tool card shows it: an object, cut off unless `all`. */
function forCard(value: unknown, truncated: boolean, all: boolean): Record<string, unknown> {
  const isRecord = typeof value === 'object' && value !== null && !Array.isArray(value);
  const text = jsonText(value, truncated);
  if (!all && text.length > PREVIEW_CHARS) return { preview: `${text.slice(0, PREVIEW_CHARS)}…` };
  if (truncated) return { 'cut off at 4 KB': text };
  return isRecord ? (value as Record<string, unknown>) : { value };
}

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${Math.max(0, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/**
 * A reply's observable agent work: one prompt-kit tool card per tool call (collapsed, expandable
 * to its input and its output or error) and the passages it retrieved, grouped as "N steps".
 */
@Component({
  selector: 'app-agent-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PkStepsImports, PkTool, NgIcon],
  providers: [provideIcons({ lucideChevronDown, lucideFileSearch, lucideWrench })],
  host: { class: 'block', 'data-testid': 'agent-steps' },
  template: `
    <pk-steps>
      <pk-steps-trigger [leftIcon]="true">
        <ng-icon leftIcon name="lucideWrench" aria-hidden="true" />
        {{ summary() }}
      </pk-steps-trigger>
      <pk-steps-content>
        @for (step of cards(); track step.id) {
          <div data-testid="tool-step" [attr.data-state]="step.state">
            <pk-tool class="!mt-0" [toolPart]="step.part" />
            <p class="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
              <span data-testid="tool-step-state">{{ step.stateLabel }}</span>
              @if (step.duration) {
                <span aria-hidden="true">·</span><span>{{ step.duration }}</span>
              }
              @if (step.long) {
                <button
                  type="button"
                  class="hover:text-foreground underline underline-offset-2"
                  [attr.aria-pressed]="showAll().has(step.id)"
                  (click)="toggleAll(step.id)"
                >
                  {{ showAll().has(step.id) ? 'Show less' : 'Show all' }}
                </button>
              }
            </p>
          </div>
        }
        @if (retrievals()?.length) {
          <div data-testid="retrievals">
            <button
              type="button"
              class="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-sm"
              [attr.aria-expanded]="retrievedOpen()"
              [attr.aria-controls]="listId"
              (click)="retrievedOpen.set(!retrievedOpen())"
            >
              <ng-icon name="lucideFileSearch" aria-hidden="true" />
              Retrieved ({{ retrievals()!.length }})
              <ng-icon
                name="lucideChevronDown"
                class="transition-transform"
                [class.rotate-180]="retrievedOpen()"
                aria-hidden="true"
              />
            </button>
            @if (retrievedOpen()) {
              <ul [id]="listId" class="mt-2 space-y-2">
                @for (item of retrievals(); track $index) {
                  <li class="border-border rounded-md border p-2 text-sm" data-testid="retrieval">
                    <div class="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
                      <span class="text-foreground font-medium">{{ item.label }}</span>
                      @if (item.location) {
                        <span>{{ item.location }}</span>
                      }
                      @if (item.score !== undefined) {
                        <span>score {{ item.score.toFixed(2) }}</span>
                      }
                    </div>
                    <p class="mt-1">{{ item.snippet }}</p>
                  </li>
                }
              </ul>
            }
          </div>
        }
      </pk-steps-content>
    </pk-steps>
  `,
})
export class AgentSteps {
  public readonly steps = input<readonly ToolStep[] | undefined>(undefined);
  public readonly retrievals = input<readonly Retrieval[] | undefined>(undefined);

  protected readonly retrievedOpen = signal(false);
  protected readonly showAll = signal<ReadonlySet<string>>(new Set());
  protected readonly listId = `agent-retrievals-${nextId++}`;

  protected readonly summary = computed(() => {
    const tools = this.steps()?.length ?? 0;
    const passages = this.retrievals()?.length ?? 0;
    const parts = [];
    if (tools) parts.push(tools === 1 ? '1 tool call' : `${tools} tool calls`);
    if (passages) parts.push(passages === 1 ? '1 passage retrieved' : `${passages} passages retrieved`);
    return parts.join(', ');
  });

  protected readonly cards = computed(() =>
    (this.steps() ?? []).map((step) => {
      const all = this.showAll().has(step.id);
      const part: ToolPart = { type: step.label ?? step.name, state: TOOL_STATE[step.state], toolCallId: step.id };
      if (step.input !== undefined) part.input = forCard(step.input, !!step.inputTruncated, all);
      if (step.output !== undefined) part.output = forCard(step.output, !!step.outputTruncated, all);
      if (step.state === 'error') part.errorText = step.errorText ?? 'The tool failed.';
      if (step.state === 'stopped') part.errorText = 'Stopped before it finished.';
      const long = [
        step.input === undefined ? '' : jsonText(step.input, !!step.inputTruncated),
        step.output === undefined ? '' : jsonText(step.output, !!step.outputTruncated),
      ].some((t) => t.length > PREVIEW_CHARS);
      return {
        id: step.id,
        state: step.state,
        part,
        long,
        stateLabel: STATE_LABEL[step.state],
        duration: step.endedAt !== undefined ? formatDuration(step.endedAt - step.startedAt) : null,
      };
    }),
  );

  protected toggleAll(id: string): void {
    this.showAll.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
