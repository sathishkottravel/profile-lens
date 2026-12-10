import type { Message, StructuredBlock } from '../models/chat.models';

/** A cell for a Markdown table: one line, with pipes escaped. */
function cell(text: string): string {
  return text.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

/** Pretty JSON of a block's data. */
export function jsonOf(data: unknown): string {
  try {
    return JSON.stringify(data, null, 2) ?? String(data);
  } catch {
    return String(data);
  }
}

/** A structured block as Markdown: a table, a list of labelled values, or a fenced JSON block. */
export function blockToMarkdown(block: StructuredBlock): string {
  const title = block.title ? `**${block.title}**\n\n` : '';
  switch (block.kind) {
    case 'table': {
      const width = Math.max(block.columns.length, ...block.rows.map((r) => r.length), 1);
      const pad = (row: readonly string[]) => Array.from({ length: width }, (_, i) => cell(row[i] ?? ''));
      const lines = [
        `| ${pad(block.columns).join(' | ')} |`,
        `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
        ...block.rows.map((row) => `| ${pad(row).join(' | ')} |`),
      ];
      return title + lines.join('\n');
    }
    case 'key-value':
      return title + block.items.map(({ label, value }) => `- **${label}:** ${value}`).join('\n');
    case 'json':
      return `${title}\`\`\`json\n${jsonOf(block.data)}\n\`\`\``;
  }
}

/** What Copy puts on the clipboard for a reply: its text, then its structured blocks. */
export function replyCopyText(message: Pick<Message, 'content' | 'blocks'>): string {
  const blocks = message.blocks ?? [];
  if (!blocks.length) return message.content;
  return [message.content.trimEnd(), ...blocks.map(blockToMarkdown)].filter(Boolean).join('\n\n');
}
