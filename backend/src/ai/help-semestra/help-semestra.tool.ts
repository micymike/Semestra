import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { HelpSemestraService } from './help-semestra.service';

export const HELP_SEMESTRA_TOOL_NAME = 'help_semestra';
export const HELP_SEMESTRA_TOOL_DESCRIPTION =
  'Search official Semestra product help when a student asks how to use Semestra, navigate a feature, attach notes/files, or use a study tool. Do not use for academic subject questions. Return only retrieved guidance; if no relevant guidance is found, say so instead of inventing steps.';

export const HELP_SEMESTRA_TOOL_SCHEMA = {
  type: 'function' as const,
  function: {
    name: HELP_SEMESTRA_TOOL_NAME,
    description: HELP_SEMESTRA_TOOL_DESCRIPTION,
    parameters: {
      type: 'object' as const,
      properties: {
        question: {
          type: 'string' as const,
          minLength: 3,
          maxLength: 500,
          description: 'The student’s Semestra product-use question, rewritten as a concise search query.',
        },
      },
      required: ['question'],
      additionalProperties: false,
    },
  },
};

export function createHelpSemestraTool(service: HelpSemestraService) {
  return new DynamicStructuredTool({
    name: HELP_SEMESTRA_TOOL_NAME,
    description: HELP_SEMESTRA_TOOL_DESCRIPTION,
    schema: z.object({ question: z.string().trim().min(3).max(500) }).strict(),
    func: ({ question }) => service.search(question),
  });
}

export function anthropicHelpSemestraToolDefinition() {
  return {
    name: HELP_SEMESTRA_TOOL_NAME,
    description: HELP_SEMESTRA_TOOL_DESCRIPTION,
    input_schema: HELP_SEMESTRA_TOOL_SCHEMA.function.parameters,
  };
}
