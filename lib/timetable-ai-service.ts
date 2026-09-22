import { simpleFreeAI } from "./simple-free-ai";

export interface ExtractedUnit {
  code: string;
  name: string;
  confidence: "high" | "medium" | "low";
  raw?: string; // original text if confidence is low
}

interface TimetableExtractionResult {
  units: ExtractedUnit[];
  rawResponse: string;
  error?: string;
}

const TEXT_EXTRACTION_PROMPT = `Analyze the following text extracted from a university document. Extract ONLY the units for ONE semester — the current/most recent semester shown.

STRICT RULES:
1. First, identify which semester/year the timetable is for (e.g., "Year 1 Semester 1"). Extract units ONLY from that one semester.
2. If the document contains units from multiple semesters or years, pick ONLY the first/current semester. Ignore all others.
3. Only extract entries that have a clear unit code matching the pattern: 2-5 letters followed by 2-4 digits (e.g., "MTH 301", "SCH 2102", "SMA 2101").
4. Each unit must have BOTH a code AND a name. Do NOT create entries with only a name.
5. Do NOT extract: course descriptions, prerequisites, lecturer names, department names, faculty names, room locations, time slots, or general information text.
6. If the same unit code appears multiple times (different days/times), include it ONLY ONCE.
7. A typical semester has 5-10 units. If you find more than 12, you are likely extracting from multiple semesters — stop and re-evaluate.
8. Return ONLY a valid JSON array, no other text. If no units are found, return [].

Example output:
[
  {"code": "MTH 301", "name": "Abstract Algebra", "confidence": "high"},
  {"code": "CSC 111", "name": "Introduction to Programming", "confidence": "high"}
]`;

/**
 * Extract units from pre-extracted text (e.g. from a PDF) using AI
 */
export async function extractUnitsFromText(
  text: string,
): Promise<TimetableExtractionResult> {
  try {
    const response = await simpleFreeAI.chatCompletion(
      [
        {
          role: "system",
          content:
            "You are a precise academic data extractor. Return only valid JSON.",
        },
        {
          role: "user",
          content: `${TEXT_EXTRACTION_PROMPT}\n\n--- DOCUMENT TEXT ---\n${text}`,
        },
      ],
      "general",
      {
        temperature: 0.1,
        maxTokens: 4096,
      },
    );

    const content: string =
      response?.choices?.[0]?.message?.content?.trim() ?? "";

    if (!content) {
      return {
        units: [],
        rawResponse: "",
        error: "AI returned empty response. Try a different document.",
      };
    }

    console.log("[TimetableAI] Text extraction response:", content);

    const units = parseExtractionResponse(content);

    return {
      units,
      rawResponse: content,
    };
  } catch (error: any) {
    console.error("[TimetableAI] Text extraction error:", error);
    return {
      units: [],
      rawResponse: "",
      error: error?.message || "Failed to analyze document text.",
    };
  }
}

const EXTRACTION_PROMPT = `Analyze this university timetable image. Extract ALL units/modules/courses shown.

For each unit, return:
- code: the unit code exactly as shown (e.g., "MTH 301", "CSC 111", "PHY 201")
- name: the full unit/module name exactly as shown
- confidence: "high" if you're certain, "medium" if mostly sure, "low" if guessing

IMPORTANT RULES:
1. Return ONLY a valid JSON array, no other text
2. If a unit has no code visible, use the name as code and mark confidence as "low"
3. If you can't read something clearly, make your best guess and mark as "low"
4. Do NOT include time slots, days, or room numbers — only unit code and name
5. Remove any duplicates

Example output:
[
  {"code": "MTH 301", "name": "Abstract Algebra", "confidence": "high"},
  {"code": "CSC 111", "name": "Introduction to Programming", "confidence": "high"},
  {"code": "PHY 201", "name": "Classical Mechanics", "confidence": "medium"}
]`;

/**
 * Extract units from a timetable image using AI vision
 */
export async function extractUnitsFromTimetable(
  imageBase64: string,
  imageMimeType: string = "image/jpeg"
): Promise<TimetableExtractionResult> {
  try {
    const sizeKb = (imageBase64.length / 1024).toFixed(0);
    console.log(
      `[TimetableAI] Sending image for extraction... mime=${imageMimeType} base64=${sizeKb}KB startsWithDataUrl=${imageBase64.startsWith(
        "data:"
      )}`
    );

    const response = await simpleFreeAI.visionCompletion(
      EXTRACTION_PROMPT,
      imageBase64,
      imageMimeType,
      "You are a precise academic data extractor. Return only valid JSON.",
      {
        temperature: 0.1, // Low temperature for accuracy
        maxTokens: 4096,
      }
    );

    const text: string =
      response?.choices?.[0]?.message?.content?.trim() ?? "";

    if (!text) {
      return {
        units: [],
        rawResponse: "",
        error: "AI returned empty response. Try a clearer image.",
      };
    }

    console.log("[TimetableAI] Raw response:", text);

    // Parse the JSON response
    const units = parseExtractionResponse(text);

    return {
      units,
      rawResponse: text,
    };
  } catch (error: any) {
    console.error("[TimetableAI] Extraction error:", error);
    const raw: string = error?.rawBody || "";
    const message = error?.message || "Failed to analyze timetable image.";
    // Attach the raw backend body so the screen can show exactly what came back
    const err: any = new Error(raw ? `${message} — ${raw.slice(0, 600)}` : message);
    err.rawBody = raw;
    return {
      units: [],
      rawResponse: "",
      error: err.message,
    };
  }
}

/**
 * Parse the AI response into structured units
 */
function parseExtractionResponse(text: string): ExtractedUnit[] {
  try {
    // Strip markdown code fences
    let jsonStr = text
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "")
      .trim();

    // Extract JSON array using bracket-depth counting
    const arrayStr = extractJsonArray(jsonStr);
    if (arrayStr) {
      jsonStr = arrayStr;
    }

    // Sanitize common AI output issues
    const sanitized = jsonStr
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/,\s*([\]}])/g, "$1");

    const parsed = JSON.parse(sanitized);

    if (!Array.isArray(parsed)) {
      console.warn("[TimetableAI] Response is not an array:", typeof parsed);
      return [];
    }

    // Validate, clean, and deduplicate each unit
    const seen = new Set<string>();
    return parsed
      .filter((item: any) => item && (item.code || item.name))
      .map((item: any) => ({
        code: String(item.code || "").trim().toUpperCase(),
        name: String(item.name || "").trim(),
        confidence: validateConfidence(item.confidence),
        raw: item.raw || undefined,
      }))
      .filter((unit: ExtractedUnit) => {
        if (!unit.code || !unit.name) return false;
        const key = unit.code.replace(/\s+/g, "");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  } catch (error) {
    console.error("[TimetableAI] JSON parse error:", error);

    // Fallback: try to extract unit codes and names from plain text
    return extractFromPlainText(text);
  }
}

/** Find the outermost JSON array using bracket-depth counting. */
function extractJsonArray(text: string): string | null {
  const start = text.indexOf("[");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (ch === "\\" && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) return text.substring(start, i + 1);
    }
  }
  return text.substring(start);
}

function validateConfidence(conf: string): "high" | "medium" | "low" {
  if (conf === "high" || conf === "medium" || conf === "low") return conf;
  return "medium";
}

/**
 * Fallback: extract units from plain text if JSON parsing fails
 */
function extractFromPlainText(text: string): ExtractedUnit[] {
  const units: ExtractedUnit[] = [];
  // Match patterns like "MTH 301 - Abstract Algebra" or "CSC111 Introduction to Programming"
  const lineRegex = /([A-Z]{2,4}\s*\d{3})\s*[-–—]?\s*(.+?)(?:\n|$)/gi;
  let match;

  while ((match = lineRegex.exec(text)) !== null) {
    units.push({
      code: match[1].trim().toUpperCase(),
      name: match[2].trim(),
      confidence: "medium",
    });
  }

  return units;
}
