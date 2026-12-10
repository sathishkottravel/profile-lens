import type { ReplyEvent } from '../infrastructure/chat-api/chat-api.service';
import type { AgentPhase } from '../infrastructure/chat-api/protocol';
import {
  Citation,
  Message,
  ProfileSource,
  Retrieval,
  sourceLabel,
  ToolStep,
} from '../models/chat.models';
import { toCitation } from '../utils/citations';

/** Saved tool inputs and outputs longer than this (as JSON) are kept cut off. */
export const MAX_TOOL_JSON = 4096;
/** At most this many retrieved passages are kept per reply. */
export const MAX_RETRIEVALS = 10;

/** The live execution status of a reply. Never saved. */
export interface LiveStatus {
  phase: AgentPhase;
  label?: string;
}

/** What the reducer needs besides the reply. */
export interface ReducerContext {
  /** The conversation's sources when the question was sent. */
  sources: readonly ProfileSource[];
  /** Current time, epoch milliseconds. */
  now: number;
}

/** A reply as it streams: the message plus the last explicit `status`, if any. */
export interface ReplyState {
  reply: Message;
  /** Set by a `status` event; cleared when text arrives. */
  explicit: LiveStatus | null;
}

export const PHASE_LABELS: Record<AgentPhase, string> = {
  thinking: 'Thinking',
  retrieving: 'Retrieving',
  'calling-tool': 'Calling a tool',
  'awaiting-approval': 'Awaiting approval',
  writing: 'Writing',
};

/** Starts the state of a reply (fresh, or one being continued after an approval decision). */
export function initialState(reply: Message): ReplyState {
  return { reply, explicit: null };
}

/**
 * The live status shown for a reply. A running tool wins; otherwise the last `status` event, and
 * for backends without `status` events: Thinking until text arrives, then Writing.
 */
export function liveStatus(state: ReplyState): LiveStatus {
  const running = state.reply.steps?.filter((s) => s.state === 'running').at(-1);
  if (running) return { phase: 'calling-tool', label: running.label ?? `Using ${running.name}` };
  if (state.explicit) return state.explicit;
  return { phase: state.reply.content ? 'writing' : 'thinking' };
}

/** A JSON value, or (when longer than the limit) its JSON text cut off at the limit. */
export function capJson(value: unknown): { value: unknown; truncated: boolean } {
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    return { value: String(value), truncated: false };
  }
  if (text === undefined || text.length <= MAX_TOOL_JSON) return { value, truncated: false };
  return { value: `${text.slice(0, MAX_TOOL_JSON)}…`, truncated: true };
}

/** Applies one reply event. Pure: returns new objects and never mutates its inputs. */
export function applyEvent(state: ReplyState, event: ReplyEvent, ctx: ReducerContext): ReplyState {
  const reply = state.reply;
  const set = (patch: Partial<Message>, explicit = state.explicit): ReplyState => ({
    reply: { ...reply, ...patch },
    explicit,
  });

  switch (event.type) {
    case 'text-delta':
      return set({ status: 'streaming', content: reply.content + event.delta }, null);

    case 'citation': {
      const citations = reply.citations ?? [];
      const existing = citations.find((c) => c.sourceId === event.citation.sourceId);
      if (existing) {
        // A repeat may add the marker the first mention lacked.
        if (existing.marker !== undefined || event.citation.marker === undefined) return state;
        return set({
          citations: citations.map((c) => (c === existing ? { ...c, marker: event.citation.marker } : c)),
        });
      }
      const citation = toCitation(event.citation, ctx.sources, `${reply.id}-cite-${citations.length}`);
      if (!citation) return state;
      const withMarker: Citation =
        event.citation.marker === undefined ? citation : { ...citation, marker: event.citation.marker };
      return set({ citations: [...citations, withMarker] });
    }

    case 'tool-start': {
      const steps = reply.steps ?? [];
      if (steps.some((s) => s.id === event.toolCallId)) return state;
      const step: ToolStep = { id: event.toolCallId, name: event.name, state: 'running', startedAt: ctx.now };
      if (event.label !== undefined) step.label = event.label;
      if (event.input !== undefined) {
        const { value, truncated } = capJson(event.input);
        step.input = value;
        if (truncated) step.inputTruncated = true;
      }
      return set({ steps: [...steps, step] });
    }

    case 'tool-end': {
      const steps = reply.steps ?? [];
      if (!steps.some((s) => s.id === event.toolCallId)) return state;
      return set({
        steps: steps.map((s) => {
          if (s.id !== event.toolCallId) return s;
          const ended: ToolStep = { ...s, state: event.status === 'ok' ? 'done' : 'error', endedAt: ctx.now };
          if (event.output !== undefined) {
            const { value, truncated } = capJson(event.output);
            ended.output = value;
            if (truncated) ended.outputTruncated = true;
          }
          if (event.errorText !== undefined) ended.errorText = event.errorText;
          return ended;
        }),
      });
    }

    case 'status':
      return set({}, event.label === undefined ? { phase: event.status } : { phase: event.status, label: event.label });

    case 'retrieval': {
      const kept = [...(reply.retrievals ?? [])];
      for (const ref of event.references) {
        if (kept.length >= MAX_RETRIEVALS) break;
        const source = ctx.sources.find((s) => s.id === ref.sourceId);
        if (!source) continue;
        const retrieval: Retrieval = { sourceId: source.id, label: sourceLabel(source), snippet: ref.snippet };
        if (ref.score !== undefined) retrieval.score = ref.score;
        if (ref.location !== undefined) retrieval.location = ref.location;
        kept.push(retrieval);
      }
      return kept.length === (reply.retrievals?.length ?? 0) ? state : set({ retrievals: kept });
    }

    case 'approval-request': {
      const r = event.request;
      return set({
        approval: {
          id: r.approvalId,
          title: r.title,
          ...(r.description !== undefined ? { description: r.description } : {}),
          ...(r.action !== undefined ? { action: r.action } : {}),
          severity: r.severity ?? 'info',
          parameters: r.parameters ?? [],
        },
      });
    }

    case 'structured':
      return set({ blocks: [...(reply.blocks ?? []), event.block] });

    case 'diagnostics': {
      const diagnostics = { ...reply.diagnostics };
      if (event.traceId !== undefined) diagnostics.traceId = event.traceId;
      if (event.model !== undefined) diagnostics.model = event.model;
      const usage = event.usage;
      if (usage?.inputTokens !== undefined) diagnostics.inputTokens = usage.inputTokens;
      if (usage?.outputTokens !== undefined) diagnostics.outputTokens = usage.outputTokens;
      if (usage?.totalTokens !== undefined) diagnostics.totalTokens = usage.totalTokens;
      else if (usage?.inputTokens !== undefined && usage.outputTokens !== undefined) {
        diagnostics.totalTokens = usage.inputTokens + usage.outputTokens;
      }
      return set({ diagnostics });
    }

    case 'done':
      return state;
  }
}

/** Marks tool calls still running as stopped (the reply was stopped, failed or interrupted). */
export function stopRunningSteps(reply: Message, now?: number): Message {
  if (!reply.steps?.some((s) => s.state === 'running')) return reply;
  return {
    ...reply,
    steps: reply.steps.map((s) =>
      s.state === 'running' ? { ...s, state: 'stopped', ...(now !== undefined ? { endedAt: now } : {}) } : s,
    ),
  };
}
