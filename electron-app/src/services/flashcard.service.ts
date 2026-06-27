import { queryAI } from '@/lib/simple-free-ai'

export class FlashcardService {
  static async generateFlashcards(text: string, _deckName: string): Promise<string> {
    const prompt = `Generate flashcards from the following text. Return ONLY a valid JSON array of objects with "front" and "back" properties. No markdown, no code fences.

Text:
${text}

Example output format:
[{"front": "What is X?", "back": "X is ..."}]`
    return await queryAI(prompt)
  }

  static parseFlashcardResponse(response: string): Array<{ front: string; back: string }> {
    try {
      let cleaned = response.trim()
      if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/```(?:json)?\s*/g, '').trim()
      }
      const parsed = JSON.parse(cleaned)
      if (Array.isArray(parsed)) return parsed
      return []
    } catch {
      const results: Array<{ front: string; back: string }> = []
      const lines = response.split('\n')
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].match(/^Q\d*[\.:)]/i) || lines[i].match(/^Front\s*\d*[:.]/i)) {
          const front = lines[i].replace(/^Q\d*[\.:)]\s*/i, '').replace(/^Front\s*\d*[:.]\s*/i, '').trim()
          const back = lines[i + 1]?.replace(/^A\d*[\.:)]\s*/i, '').replace(/^Back\s*\d*[:.]\s*/i, '').trim() || ''
          if (front && back) results.push({ front, back })
          i++
        }
      }
      return results
    }
  }
}
