/**
 * Guest-mode tutor replies — canned, offline-safe answers shared by the AI
 * Tutor screen and the unit-dashboard modal. Guests get product guidance
 * only; the full tutor (notes, files, class context, history) needs sign-in.
 */

export function buildGuestTutorResponse(content: string): string {
  const question = (content || '').toLowerCase();

  if (/\bhow (?:do|can) i use semestra\b|\bgetting started\b|\bwhere do i start\b|\bwhat is semestra\b/.test(question)) {
    return 'Start in the Study Hub. Open My Notes to add course material, then use the Make cards for Flashcards, Quiz, Mock Exam, or Notes Summary. Open AI Tutor to ask study questions. You can browse as a guest; create an account for the full account-backed AI Tutor, saved chat history, and synchronized work.';
  }

  if (/\b(price|plan|premium|pro|go|pay|subscription|cost)\b/.test(question)) {
    return 'Semestra has Free, Pro, and Premium plans. Free gives local study tools and limited AI. Pro adds cloud sync, sharing, unlimited quizzes/flashcards, transcription, Pomodoro, card view, bookmark tags, and Google Meet sessions. Premium adds mock exams, AI marking, weak-topic analysis, revision plans, blackboard tools, live study support, and priority AI.';
  }

  if (/\b(class|code|representative|rep|join|create)\b/.test(question)) {
    return 'You can use Semestra without a class. Class Management is optional: after signing in, use it only when you want to join a class with a code or create/manage a class.';
  }

  if (/\b(note|pdf|docx|upload|organize|organise)\b/.test(question)) {
    return 'Semestra notes are file-first. You upload PDFs or DOCX from your device. Free users organize locally on-device; Pro and Premium users can sync and share through the cloud.';
  }

  if (/\b(quiz|flashcard|exam|revise|study)\b/.test(question)) {
    return 'A strong revision flow is: identify examinable concepts, create flashcards, answer exam-style questions, mark weak areas, then revise those weak topics. Focus on definitions, formulas, comparisons, applications, and scenario questions.';
  }

  return 'I can help with Semestra questions and general study guidance in guest mode. Sign in to use the full AI Tutor with your notes, files, class context, and saved chat history.';
}
