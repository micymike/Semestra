import { readFileSync } from 'fs';
import { join } from 'path';
import { ExamSimulatorService } from './exam-simulator.service';

describe('parseExamJson prod regression', () => {
  const svc = new ExamSimulatorService({} as any, {} as any, {} as any, {} as any);
  const content = readFileSync(join(__dirname, '__test-fixture.json'), 'utf8');

  it('parses the real prod response that failed with Bad escaped character', () => {
    const qs = (svc as any).parseExamJson(content, 5);
    expect(qs.length).toBeGreaterThanOrEqual(2);
    expect(qs[0].subParts.length).toBeGreaterThan(0);
  });
});
