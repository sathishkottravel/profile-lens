import { Conversation, Message, MOCK_BACKEND, ProfileSource, SourceIngestion } from '../models/chat.models';
import { citationsFor } from './mock-citations';
import { MOCK_REPLIES } from './mock-replies';

const DAY = 24 * 60 * 60 * 1000;

/** Sample URLs count as already read in mock mode, so they don't show "Reading…" when opened. */
const readByMock = (sourceId: string): SourceIngestion => ({ backend: MOCK_BACKEND, status: 'ready', sourceId });

function exchange(
  id: string,
  at: Date,
  question: string,
  reply: string,
  sources: readonly ProfileSource[],
): Message[] {
  return [
    { id: `${id}-q`, role: 'user', content: question, status: 'done', createdAt: at, sources },
    {
      id: `${id}-a`,
      role: 'assistant',
      content: reply,
      status: 'done',
      createdAt: at,
      citations: citationsFor(sources, `${id}-a`),
    },
  ];
}

function fill(template: string, label: string): string {
  return template.replaceAll('{{source}}', label);
}

/** Seeded sample history, dated relative to `now` so every recency group has entries. */
export function createMockConversations(now: Date = new Date()): Conversation[] {
  const ago = (ms: number) => new Date(now.getTime() - ms);

  const seeds: Array<{
    id: string;
    title: string;
    at: Date;
    sources: ProfileSource[];
    label: string;
    question: string;
    topic: keyof typeof MOCK_REPLIES;
  }> = [
    {
      id: 'seed-1',
      title: 'Key skills of Jane Doe',
      at: ago(2 * 60 * 60 * 1000),
      sources: [{ id: 'seed-src-1', kind: 'url', url: 'https://www.linkedin.com/in/jane-doe', ingestion: readByMock('seed-src-1') }],
      label: 'linkedin.com/in/jane-doe',
      question: 'What are their key skills?',
      topic: 'skills',
    },
    {
      id: 'seed-2',
      title: 'Career summary from CV',
      at: ago(5 * 60 * 60 * 1000),
      sources: [
        {
          id: 'seed-src-5',
          kind: 'document',
          attachment: {
            id: 'seed-doc-1',
            name: 'alex-morgan-cv.pdf',
            size: 248_000,
            mimeType: 'application/pdf',
          },
        },
      ],
      label: 'alex-morgan-cv.pdf',
      question: 'Summarize this person in a few lines',
      topic: 'summary',
    },
    {
      id: 'seed-3',
      title: 'Work history at Acme',
      at: ago(DAY + 3 * 60 * 60 * 1000),
      sources: [{ id: 'seed-src-2', kind: 'url', url: 'https://sam-lee.dev/', ingestion: readByMock('seed-src-2') }],
      label: 'sam-lee.dev',
      question: 'Walk me through their work experience',
      topic: 'experience',
    },
    {
      id: 'seed-4',
      title: 'Education background',
      at: ago(4 * DAY),
      sources: [{ id: 'seed-src-3', kind: 'url', url: 'https://github.com/priya-k', ingestion: readByMock('seed-src-3') }],
      label: 'github.com/priya-k',
      question: 'What is their educational background?',
      topic: 'education',
    },
    {
      id: 'seed-5',
      title: 'How to reach out',
      at: ago(20 * DAY),
      sources: [{ id: 'seed-src-4', kind: 'url', url: 'https://www.linkedin.com/in/chris-wu', ingestion: readByMock('seed-src-4') }],
      label: 'linkedin.com/in/chris-wu',
      question: 'How can I contact them?',
      topic: 'contact',
    },
  ];

  return seeds.map((s) => {
    const reply = fill(MOCK_REPLIES[s.topic], s.label);
    return {
      id: s.id,
      title: s.title,
      updatedAt: s.at,
      preview: s.question,
      sources: s.sources,
      messages: exchange(s.id, s.at, s.question, reply, s.sources),
    };
  });
}
