/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

// Load environment variables
dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini SDK server-side
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
} else {
  console.warn("WARNING: GEMINI_API_KEY environment variable is not set. AI features will be disabled.");
}

// Helper to check and return Gemini client
function getAI(): GoogleGenAI {
  if (!ai) {
    throw new Error("Gemini AI API Key is missing. Please set GEMINI_API_KEY in Settings > Secrets.");
  }
  return ai;
}

// API Routes

// 1. AI Wordle Coach Endpoint
app.post("/api/ai/coach", async (req, res) => {
  try {
    const { guesses, userMessage } = req.body;
    const client = getAI();

    // Construct a comprehensive prompt based on current Wordle board state
    let boardStateText = "The player has not made any guesses yet.";
    if (guesses && guesses.length > 0) {
      boardStateText = guesses.map((g: any, idx: number) => {
        // Result is expected as G (green), Y (yellow), X (gray)
        const feedback = g.result.split('').map((char: string) => {
          if (char === 'G') return "🟩 (Correct letter & position)";
          if (char === 'Y') return "🟨 (Correct letter, wrong position)";
          return "⬛ (Letter is not in word)";
        }).join(' ');
        return `Guess ${idx + 1}: "${g.word.toUpperCase()}" | Feedback: ${feedback}`;
      }).join("\n");
    }

    const systemInstruction = `You are the Wordle Wizard Coach, a world-class strategist for Wordle and 5-letter word games.
Your job is to provide brilliant game-theory advice, analyze the player's guesses, explain what information was gained, and recommend the best next steps.
Analyze word options based on letter frequency (E, A, R, O, T, L, I, S, N, etc.) and strategic eliminations.
Be encouraging, strategic, and sharp. Use markdown formatting. Keep your response within 200-300 words.`;

    const prompt = `Here is the current state of my Wordle game:
${boardStateText}

${userMessage ? `User query/comment: "${userMessage}"` : "Please analyze my game so far, tell me what letters I have confirmed, which letters are excluded, and what is the best strategic approach/candidate words for my next guess."}`;

    const response = await client.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction,
        temperature: 0.7,
      },
    });

    res.json({
      success: true,
      advice: response.text,
    });
  } catch (error: any) {
    console.error("Error in Wordle Coach:", error);
    res.status(500).json({
      success: false,
      error: error.message || "An error occurred with the AI Coach.",
    });
  }
});

// 2. AI Word Explainer Endpoint
app.post("/api/ai/explain", async (req, res) => {
  try {
    const { word } = req.body;
    if (!word || word.length !== 5) {
      return res.status(400).json({ success: false, error: "Please provide a valid 5-letter word." });
    }

    const client = getAI();
    const cleanWord = word.toUpperCase();

    const response = await client.models.generateContent({
      model: "gemini-3.5-flash",
      contents: `Analyze the 5-letter English word "${cleanWord}". Provide its definition, part of speech, Scrabble value breakdown, difficulty in a word game, a mnemonic to remember it, and 3 natural example sentences.`,
      config: {
        systemInstruction: "You are a professional dictionary assistant and word solver. You return information in a structured JSON format.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            word: { type: Type.STRING },
            partOfSpeech: { type: Type.STRING, description: "e.g., Noun, Verb, Adjective" },
            definition: { type: Type.STRING, description: "Clear, concise definition of the word." },
            scrabbleAnalysis: { type: Type.STRING, description: "Brief note about its Scrabble strategy or score." },
            mnemonic: { type: Type.STRING, description: "A clever mnemonic, fun origin, or tip to remember this word." },
            wordleDifficulty: { type: Type.STRING, description: "Easy, Medium, or Hard based on letter commonality" },
            sentences: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Three example sentences using the word."
            }
          },
          required: ["word", "partOfSpeech", "definition", "scrabbleAnalysis", "mnemonic", "wordleDifficulty", "sentences"]
        }
      }
    });

    const parsedData = JSON.parse(response.text || "{}");
    res.json({
      success: true,
      data: parsedData
    });
  } catch (error: any) {
    console.error("Error in Word Explainer:", error);
    res.status(500).json({
      success: false,
      error: error.message || "An error occurred explaining the word."
    });
  }
});

// Integration of Vite Dev Server / Static Assets
async function setupExpress() {
  if (process.env.NODE_ENV !== "production") {
    // Development mode
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production mode
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Wordle Wizard] Server running at http://localhost:${PORT}`);
  });
}

setupExpress();
