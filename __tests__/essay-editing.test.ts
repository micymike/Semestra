import { applyEssayEdits, parseEssayEditResponse, parseEssayEdits } from '@/lib/essay-editing';

describe('essay editing protocol', () => {
  it('accepts edits wrapped in explanatory text', () => {
    expect(parseEssayEdits('Here are the edits:\n[{"action":"edit","paragraph":2,"text":"Revised paragraph."}]'))
      .toEqual([{ action: 'edit', paragraph: 2, text: 'Revised paragraph.' }]);
  });

  it('accepts an object with an edits array and a title action', () => {
    expect(parseEssayEdits('{"edits":[{"action":"title","text":"A Better Title"}]}'))
      .toEqual([{ action: 'title', text: 'A Better Title' }]);
  });

  it('keeps the model-written follow-up message with the edits', () => {
    expect(parseEssayEditResponse('{"edits":[{"action":"add","text":"A new conclusion."}],"message":"I added a conclusion. Would you like me to review the introduction too?"}'))
      .toEqual({
        edits: [{ action: 'add', text: 'A new conclusion.' }],
        message: 'I added a conclusion. Would you like me to review the introduction too?',
      });
  });

  it('does not turn malformed or unsafe responses into changes', () => {
    expect(parseEssayEdits('[{"action":"edit","text":"Missing paragraph"}]')).toEqual([]);
    expect(parseEssayEdits('Please change the essay')).toEqual([]);
  });

  it('adds, replaces, and updates the title without changing invalid paragraphs', () => {
    const result = applyEssayEdits('Original title', 'First paragraph.\n\nSecond paragraph.', [
      { action: 'title', text: 'New title' },
      { action: 'add', paragraph: 1, text: 'Inserted paragraph.' },
      { action: 'edit', paragraph: 2, text: 'Revised second paragraph.' },
      { action: 'edit', paragraph: 9, text: 'Must not be applied.' },
    ]);

    expect(result.title).toBe('New title');
    expect(result.bodyText).toBe('First paragraph.\n\nInserted paragraph.\n\nRevised second paragraph.');
    expect(result.applied).toHaveLength(3);
    expect(result.highlightedParagraphs).toEqual([2, 3]);
    expect(result.titleChanged).toBe(true);
  });
});
