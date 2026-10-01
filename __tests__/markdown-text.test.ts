import { parseBlocks } from '@/components/markdown-text';

const brokenTable = `Here you go, buddy.

### Part (a) – Brief definitions (≈ 3 marks each)

| # | Term | Definition & key equation | Physical meaning |
|---|------|---------------------------|------------------|
| i | Steady flow | All flow variables are **independent of time**:

(∂/∂t)(ρ, V, p, T,...)=0.

In the continuity equation this reduces to ∇·(ρV)=0. | The flow pattern does not change as you watch it; streamlines are fixed. |
| ii | Surface tension γ | Force per unit length along a free surface: | Balloons, capillary rise, droplet pressure. |`;

describe('markdown table parsing', () => {
  it('does not create phantom empty columns from leading/trailing pipes', () => {
    const blocks = parseBlocks('| # | Term |\n|---|------|\n| i | Steady flow |');
    const table = blocks.find((b) => b.type === 'table');
    expect(table).toBeDefined();
    if (table?.type !== 'table') return;
    expect(table.rows[0]).toEqual(['#', 'Term']);
    expect(table.rows[1]).toEqual(['i', 'Steady flow']);
  });

  it('keeps multi-line, unterminated rows inside the table block', () => {
    const blocks = parseBlocks(brokenTable);
    const table = blocks.find((b) => b.type === 'table');
    expect(table).toBeDefined();
    if (table?.type !== 'table') return;

    // Header: 4 columns, no phantom empties
    expect(table.rows[0]).toEqual(['#', 'Term', 'Definition & key equation', 'Physical meaning']);

    // Both data rows are inside the table (not dumped as raw text)
    expect(table.rows).toHaveLength(3);

    // Row 1: cell content spanning blank lines stays in its cell
    const row1 = table.rows[1];
    expect(row1[0]).toBe('i');
    expect(row1[1]).toBe('Steady flow');
    expect(row1[2]).toContain('independent of time');
    expect(row1[2]).toContain('∇·(ρV)=0');
    expect(row1[3]).toContain('streamlines are fixed');
    expect(row1).toHaveLength(4);

    // Row 2 parsed normally
    const row2 = table.rows[2];
    expect(row2[0]).toBe('ii');
    expect(row2[1]).toContain('Surface tension');
    expect(row2).toHaveLength(4);
  });

  it('still parses a clean table', () => {
    const blocks = parseBlocks('| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |');
    const table = blocks.find((b) => b.type === 'table');
    expect(table).toBeDefined();
    if (table?.type !== 'table') return;
    expect(table.rows).toEqual([
      ['A', 'B'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('does not swallow following text after the table', () => {
    const blocks = parseBlocks('| A | B |\n|---|---|\n| 1 | 2 |\n\nDone.');
    const table = blocks.find((b) => b.type === 'table');
    expect(table?.type).toBe('table');
    const text = blocks.find((b) => b.type === 'text');
    expect(text).toBeDefined();
    if (text?.type !== 'text') return;
    expect(text.lines.join('\n')).toContain('Done.');
  });
});
