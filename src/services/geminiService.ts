import { GoogleGenAI } from "@google/genai";
import { AppConfig, TranscriptLine } from "../types";

// Using the requested alias for high capability model
const MODEL_NAME = "gemini-3-pro-preview"; 

// VITE SPECIFIC CHANGE: Use import.meta.env instead of process.env
const apiKey = import.meta.env.VITE_API_KEY;

if (!apiKey) {
  console.error("API Key is missing! Please create a .env file with VITE_API_KEY=your_key");
}

const ai = new GoogleGenAI({ apiKey: apiKey || "MISSING_KEY" });

export const geminiService = {
  /**
   * Converts a File or Blob to a Base64 string suitable for Gemini
   */
  async fileToBase64(file: File | Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        // Remove the data URL prefix (e.g., "data:audio/mp3;base64,")
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = error => reject(error);
    });
  },

  /**
   * Generates the system instruction based on settings
   */
  getSystemInstruction(config: AppConfig): string {
    let instruction = `
You are a professional Cantonese transcription expert (廣東話速錄師).
Your task is to transcribe the audio verbatim into Traditional Chinese (Hong Kong standard).

CRITICAL RULES:
1. **Cantonese Orthography**: You MUST use proper Cantonese characters (正字) instead of written standard Chinese (SWC) where applicable.
   - Example: Use "喺" (at/in), "嘅" (possessive), "咁" (so/like this), "唔" (not), "係" (is/am/are).
   - Do NOT convert "佢" to "他", "冇" to "沒有". Keep it authentic.
2. **Code-Mixing**: Hong Kong speech often mixes English. Preserves all English words exactly as spoken.
   - Example: "我今日好 happy" -> Keep "happy", do not translate to "開心".
3. **Format**: Output strictly line by line.
   - Format: [MM:SS] SpeakerName: Content
   - If speaker is unknown, use "Speaker 1", "Speaker 2".
4. **Accuracy**: Do not summarize. Transcribe every word.
5. **No Markdown**: Do not use bold (**) or italic (*) formatting in your output. Just plain text.
`;

    if (config.enableDiarization && config.knownSpeakers) {
      instruction += `\n\nKNOWN SPEAKERS (Try to identify these voices): ${config.knownSpeakers}`;
    }

    return instruction.trim();
  },

  /**
   * Parses a raw line from Gemini into a structured object
   */
  parseLine(rawLine: string): TranscriptLine | null {
    // 1. Clean Markdown formatting first (e.g. **[00:12]** -> [00:12])
    const cleanLine = rawLine.replace(/\*\*/g, '').replace(/\*/g, '').trim();

    // 2. Regex to match: [00:12] Speaker: Content
    // Also handles occasional [0:12] or [00:12.5]
    const match = cleanLine.match(/^\[(\d{1,2}:\d{2}(?:\.\d{1,3})?)\]\s*(.*?):\s*(.*)/);
    
    if (!match) return null;

    const [_, timeStr, speaker, content] = match;
    
    // Convert MM:SS to seconds
    const parts = timeStr.split(':');
    const seconds = parseInt(parts[0]) * 60 + parseFloat(parts[1]);

    return {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: timeStr,
      seconds,
      speaker: speaker.trim(),
      content: content.trim()
    };
  },

  /**
   * Streaming transcription
   */
  async *transcribeStream(
    base64Data: string, 
    mimeType: string, 
    config: AppConfig
  ): AsyncGenerator<TranscriptLine[], void, unknown> {
    
    const instruction = this.getSystemInstruction(config);

    try {
      const responseStream = await ai.models.generateContentStream({
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType,
                data: base64Data
              }
            },
            {
              text: "Please transcribe this audio segment. Start timestamps from [00:00] relative to this file."
            }
          ]
        },
        config: {
          systemInstruction: instruction,
          temperature: 0.2, // Low temperature for factual transcription
          maxOutputTokens: 8192,
        }
      });

      let buffer = "";

      for await (const chunk of responseStream) {
        const chunkText = chunk.text || "";
        buffer += chunkText;

        // Split by newlines to process complete lines
        const lines = buffer.split('\n');
        
        // Keep the last incomplete line in the buffer
        buffer = lines.pop() || "";

        const parsedLines: TranscriptLine[] = [];
        for (const line of lines) {
            const parsed = this.parseLine(line);
            if (parsed) parsedLines.push(parsed);
        }

        if (parsedLines.length > 0) {
          yield parsedLines;
        }
      }

      // Process remaining buffer
      if (buffer.trim()) {
         const parsed = this.parseLine(buffer);
         if (parsed) yield [parsed];
      }

    } catch (error) {
      console.error("Gemini Transcription Error:", error);
      throw error;
    }
  }
};