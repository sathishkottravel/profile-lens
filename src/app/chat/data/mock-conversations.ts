import type { ChatConversation, ChatMessage, ProfileSources } from '../models/chat.models';
import { MOCK_REPLIES } from './mock-replies';

const DAY = 24 * 60 * 60 * 1000;

function exchange(
  id: string,
  at: Date,
  question: string,
  reply: string,
  sources: ProfileSources,
): ChatMessage[] {
  return [
    { id: `${id}-q`, role: 'user', content: question, status: 'done', createdAt: at, sources },
    { id: `${id}-a`, role: 'assistant', content: reply, status: 'done', createdAt: at },
  ];
}

function fill(template: string, label: string): string {
  return template.replaceAll('{{source}}', label);
}

/** Seeded sample history, dated relative to `now` so every recency group has entries. */
export function createMockConversations(now: Date = new Date()): ChatConversation[] {
  const ago = (ms: number) => new Date(now.getTime() - ms);

  const seeds: Array<{
    id: string;
    title: string;
    at: Date;
    sources: ProfileSources;
    label: string;
    question: string;
    topic: keyof typeof MOCK_REPLIES;
  }> = [
    {
      id: 'seed-1',
      title: 'Key skills of Jane Doe',
      at: ago(2 * 60 * 60 * 1000),
      sources: { url: 'https://www.linkedin.com/in/jane-doe', documents: [] },
      label: 'linkedin.com/in/jane-doe',
      question: 'What are their key skills?',
      topic: 'skills',
    },
    {
      id: 'seed-2',
      title: 'Career summary from CV',
      at: ago(5 * 60 * 60 * 1000),
      sources: {
        url: null,
        documents: [{ id: 'seed-doc-1', name: 'alex-morgan-cv.pdf', type: 'file', size: 248_000 }],
      },
      label: 'alex-morgan-cv.pdf',
      question: 'Summarize this person in a few lines',
      topic: 'summary',
    },
    {
      id: 'seed-3',
      title: 'Work history at Acme',
      at: ago(DAY + 3 * 60 * 60 * 1000),
      sources: { url: 'https://sam-lee.dev/', documents: [] },
      label: 'sam-lee.dev',
      question: 'Walk me through their work experience',
      topic: 'experience',
    },
    {
      id: 'seed-4',
      title: 'Education background',
      at: ago(4 * DAY),
      sources: { url: 'https://github.com/priya-k', documents: [] },
      label: 'github.com/priya-k',
      question: 'What is their educational background?',
      topic: 'education',
    },
    {
      id: 'seed-5',
      title: 'How to reach out',
      at: ago(20 * DAY),
      sources: { url: 'https://www.linkedin.com/in/chris-wu', documents: [] },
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
