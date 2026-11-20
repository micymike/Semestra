/**
 * Curated, versioned product guidance for the help_semestra RAG tool.
 * Keep these passages aligned with real UI flows; the tutor must not invent
 * product steps when retrieval finds no matching guidance.
 */
export const SEMESTRA_HELP_KNOWLEDGE_VERSION = '2026-11-19.1';

export interface SemestraHelpPassage {
  id: string;
  title: string;
  keywords: string[];
  content: string;
}

export const SEMESTRA_HELP_PASSAGES: SemestraHelpPassage[] = [
  {
    id: 'getting-started',
    title: 'Getting started in Semestra',
    keywords: ['start', 'study hub', 'home', 'navigation', 'begin', 'first steps', 'dashboard'],
    content:
      'Semestra is a study app for organizing course material and studying with it. The Study Hub is the main starting screen. Its Make section links to Flashcards, Quiz, Mock Exam, Notes Summary, AI Tutor, and Visuals. The My Notes section opens the student’s notes library. A student can browse as a guest, but an account is needed for account-backed AI use, saved chat history, and synchronized personal work. A practical first session is: open My Notes and add course material, then return to the Study Hub to make flashcards or a quiz, or open AI Tutor and ask a question about the material.',
  },
  {
    id: 'my-notes-and-uploads',
    title: 'My Notes and importing course material',
    keywords: ['notes', 'upload', 'import', 'pdf', 'docx', 'google drive', 'organize', 'organise', 'vault'],
    content:
      'Open My Notes from the Study Hub to manage personal study material. The notes organizer is where students add and organize their own files. The My Notes screen can also show an Import from Google Drive option when that integration is enabled. Supported AI study flows work with uploaded course material such as PDFs and DOCX files. Students can then select material for tools such as Notes Summary, Quiz, Mock Exam, and Flashcards. Do not promise that every file type or every Google Drive integration is available to every account; describe only controls the student says they can see.',
  },
  {
    id: 'ai-tutor-basics',
    title: 'Using the AI Tutor',
    keywords: ['ai tutor', 'ask', 'question', 'explain', 'study help', 'chat', 'mode', 'model', 'auto'],
    content:
      'Open AI Tutor from the Study Hub’s Make section. Type a question and send it; the tutor can explain academic topics, work through problems, and use course context and notes that are supplied to it. The Mode control changes the kind of help, with options such as Normal, Deep Thinking, Human-like, Essay Writer, and Image, although some options may require an eligible plan. The model picker can select a named model or Auto. Auto uses the backend’s configured default tutor model and provider fallback chain; it does not currently promise to choose a different model for every task. If an answer should use a particular saved note, attach it or reference it with @ when it appears in the note picker.',
  },
  {
    id: 'ai-tutor-attachments',
    title: 'Attaching photos and files in AI Tutor',
    keywords: ['camera', 'photo', 'picture', 'image', 'file', 'attach', 'attachment', 'pdf', 'docx', 'paperclip'],
    content:
      'In AI Tutor, use the plus attachment button beside the message composer. The menu offers Take Photo, Photos, and File. Take Photo captures a new image; Photos selects an existing image; File selects a PDF or DOCX for document text extraction. After attaching, ask a specific question about the image or document and send the message. On web, the attachment menu may also offer Notes to open saved notes beside the chat. If a control is absent from the student’s app version, do not claim it is available—ask what options they see.',
  },
  {
    id: 'study-hub-tools',
    title: 'Flashcards, quizzes, mock exams, and summaries',
    keywords: ['flashcards', 'flash card', 'quiz', 'mock exam', 'summary', 'summarize', 'revise', 'practice', 'study hub'],
    content:
      'The Study Hub’s Make section contains Flashcards, Quiz, Mock Exam, and Notes Summary. These tools use course material selected through their source picker. Flashcards create a deck for review; Quiz creates practice questions; Mock Exam creates timed exam practice; Notes Summary condenses selected notes. Start from the relevant card on the Study Hub, choose the source material when prompted, and follow the generated study flow. If the exact button or entitlement differs in the student’s version, ask them to describe the screen rather than guessing.',
  },
];
