/**
 * Canned Markdown replies for the mock assistant. `{{source}}` is replaced with a label for the
 * conversation's profile sources. Sample content only: no real person is described.
 */
export type ReplyTopic =
  | 'summary'
  | 'skills'
  | 'experience'
  | 'education'
  | 'contact'
  | 'generic'
  | 'no-source';

export const TOPIC_KEYWORDS: ReadonlyArray<readonly [ReplyTopic, RegExp]> = [
  ['skills', /\b(skills?|tech(nologies|nical)?|stack|tools?|strengths?|expertise)\b/i],
  ['experience', /\b(experience|career|roles?|jobs?|work(ed)?|employ\w*|history|projects?)\b/i],
  ['education', /\b(educat\w*|degrees?|universit\w*|stud(y|ied)|certif\w*|school)\b/i],
  ['contact', /\b(contact|reach|email|hire|connect|links?)\b/i],
  ['summary', /\b(summar\w*|overview|who|about|introduc\w*|tell me|bio)\b/i],
];

export const MOCK_REPLIES: Readonly<Record<ReplyTopic, string>> = {
  summary: `Here's a quick overview based on **{{source}}**.

### Summary
A product-minded **senior software engineer** with around 9 years of experience building web platforms. Their work centers on front-end architecture, design systems and developer experience.

- Leads small, cross-functional teams
- Writes and speaks about accessible UI
- Recently focused on AI-assisted tooling

> _This is sample data from the mock assistant. Connect a backend to analyze the real profile._`,

  skills: `Based on **{{source}}**, these skills stand out:

| Area | Skills | Level |
| --- | --- | --- |
| Front end | Angular, TypeScript, RxJS, Signals | Expert |
| Styling | Tailwind CSS, design tokens, a11y | Advanced |
| Back end | Node.js, PostgreSQL, REST | Proficient |
| Practices | Testing, CI/CD, code review | Advanced |

A typical snippet from their public work:

\`\`\`ts
const fullName = computed(() => \`\${first()} \${last()}\`);
\`\`\`

> _Sample data from the mock assistant._`,

  experience: `Here is the career timeline I found in **{{source}}**:

1. **Staff Engineer**, Acme Analytics (2022 to present)
   - Led the migration to a signal-based component library
   - Cut page load time by 38%
2. **Senior Engineer**, Northwind Labs (2018 to 2022)
   - Built a design system used by 12 product teams
3. **Software Engineer**, Contoso (2015 to 2018)

> _Sample data from the mock assistant._`,

  education: `From **{{source}}**:

- **MSc Computer Science**, University of Somewhere (2015)
- **BSc Software Engineering**, Example Institute (2013)
- Certifications: *Web Accessibility Specialist*, *Cloud Practitioner*

> _Sample data from the mock assistant._`,

  contact: `**{{source}}** lists these public channels:

- Website: [example.com](https://example.com)
- Professional profile: [linkedin.com/in/example](https://www.linkedin.com/in/example)

I'd suggest reaching out with a short note that mentions a shared interest.

> _Sample data from the mock assistant._`,

  generic: `Good question. Looking at **{{source}}**, here's what I can tell:

- The profile emphasizes **front-end engineering** and **design systems**
- There's a consistent thread of mentoring and writing
- Recent activity points to interest in *AI-assisted developer tools*

Ask me about their **skills**, **experience**, **education** or **how to contact** them for more detail.

> _Sample data from the mock assistant._`,

  'no-source': `I don't know who to look at yet.

Add a **website or professional profile URL**, or **attach a CV** (PDF, DOC, DOCX, TXT or MD), and then ask your question again.`,
};

export const SUGGESTED_PROMPTS: readonly string[] = [
  'Summarize this person in a few lines',
  'What are their key skills?',
  'Walk me through their work experience',
  'What is their educational background?',
];
