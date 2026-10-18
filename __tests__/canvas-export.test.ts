import { buildDocxBytes } from '@/lib/docx-export';

// NOTE: run with NODE_OPTIONS=--experimental-vm-modules — pptxgenjs uses an
// internal dynamic import() that stock jest CJS rejects. (App runtime is
// unaffected: Metro bundles it normally.)

describe('canvas exporters', () => {
  it('builds a non-empty .docx (ZIP magic)', async () => {
    const body = `# Title\n\nIntro paragraph with **bold**.\n\n## Section\n\n- one\n- two\n\n1. first\n2. second\n\n| A | B |\n|---|---|\n| 1 | 2 |\n`;
    const bytes = await buildDocxBytes('Test Doc', body);
    expect(bytes.length).toBeGreaterThan(2000);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 60000);
});
