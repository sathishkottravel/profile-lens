import { TestBed } from '@angular/core/testing';
import type { StructuredBlock } from '../../models/chat.models';
import { flush } from '../../testing/manual-chat-api';
import { blockToMarkdown, replyCopyText } from '../../utils/structured';
import { StructuredBlockView } from './structured-block';

const TABLE: StructuredBlock = {
  kind: 'table',
  title: 'Experience',
  columns: ['Company', 'Role', 'Years'],
  rows: [
    ['Acme', 'Lead', '3'],
    ['Northwind', 'Senior', '4'],
    ['Contoso', 'Engineer', '3'],
  ],
};
const KEY_VALUE: StructuredBlock = {
  kind: 'key-value',
  items: [
    { label: 'Location', value: 'Berlin' },
    { label: 'Languages', value: 'English, German' },
  ],
};
const JSON_BLOCK: StructuredBlock = { kind: 'json', title: 'Raw', data: { skills: ['Angular'], years: 9 } };

describe('StructuredBlockView', () => {
  async function render(block: StructuredBlock) {
    const fixture = TestBed.createComponent(StructuredBlockView);
    fixture.componentRef.setInput('block', block);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('renders a captioned table with header cells, in a horizontal scroller', async () => {
    const { el } = await render(TABLE);
    expect(el.querySelector('caption')?.textContent?.trim()).toBe('Experience');
    expect([...el.querySelectorAll('th')].map((th) => [th.textContent?.trim(), th.getAttribute('scope')])).toEqual([
      ['Company', 'col'],
      ['Role', 'col'],
      ['Years', 'col'],
    ]);
    expect(el.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(el.querySelector('[data-testid="table-scroll"]')?.className).toContain('overflow-x-auto');
  });

  it('renders a key-value block as a labelled list', async () => {
    const { el } = await render(KEY_VALUE);
    expect([...el.querySelectorAll('dt')].map((d) => d.textContent?.trim())).toEqual(['Location', 'Languages']);
    expect(el.querySelector('dd')?.textContent?.trim()).toBe('Berlin');
  });

  it('renders a JSON block as formatted JSON with Copy', async () => {
    const { fixture, el } = await render(JSON_BLOCK);
    expect(el.textContent).toContain('"skills"');
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    el.querySelector<HTMLButtonElement>('button[aria-label="Copy JSON"]')!.click();
    await flush();
    await fixture.whenStable();
    expect(write).toHaveBeenCalledWith(JSON.stringify(JSON_BLOCK.data, null, 2));
    expect(el.querySelector('button[aria-label="Copied"]')).toBeTruthy();
  });

  it('shows HTML in a cell as literal text', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    const { el } = await render({ kind: 'table', columns: ['A'], rows: [[evil]] });
    expect(el.querySelector('td')?.textContent).toBe(evil);
    expect(el.querySelector('img')).toBeNull();
  });
});

describe('blockToMarkdown', () => {
  it('copies a table as a Markdown table, escaping pipes', () => {
    expect(blockToMarkdown({ kind: 'table', columns: ['A', 'B'], rows: [['1', 'x|y']] })).toBe(
      '| A | B |\n| --- | --- |\n| 1 | x\\|y |',
    );
  });

  it('copies a key-value block as a list and JSON as a fenced block', () => {
    expect(blockToMarkdown(KEY_VALUE)).toBe('- **Location:** Berlin\n- **Languages:** English, German');
    expect(blockToMarkdown(JSON_BLOCK)).toBe(`**Raw**\n\n\`\`\`json\n${JSON.stringify(JSON_BLOCK.data, null, 2)}\n\`\`\``);
  });

  it('appends the blocks after the reply text', () => {
    expect(replyCopyText({ content: 'Text', blocks: [KEY_VALUE] })).toBe(`Text\n\n${blockToMarkdown(KEY_VALUE)}`);
    expect(replyCopyText({ content: 'Only text' })).toBe('Only text');
  });
});
