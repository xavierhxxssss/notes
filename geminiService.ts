
import { GoogleGenAI, Type } from "@google/genai";

const getAIClient = () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    throw new Error("API Key is missing");
  }
  return new GoogleGenAI({ apiKey });
};

/**
 * Chat with the assistant using Gemini 3 Pro for complex reasoning.
 */
export const sendChatMessage = async (
  history: { role: string; parts: { text: string }[] }[],
  newMessage: string
) => {
  try {
    const ai = getAIClient();
    const chat = ai.chats.create({
      model: 'gemini-3-pro-preview',
      history: history,
      config: {
        systemInstruction: "You are a helpful teaching assistant. Help the student understand their lecture notes and slides. Be concise and encouraging."
      }
    });

    const result = await chat.sendMessage({ message: newMessage });
    return {
      text: result.text || "I couldn't generate a response.",
    };
  } catch (error: any) {
    console.error("Chat Error:", error);
    throw new Error(error.message || "Failed to send message");
  }
};

/**
 * Uses Gemini 3 Flash with Google Search to verify or expand on information.
 */
export const searchAndVerify = async (query: string) => {
  try {
    const ai = getAIClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Find the most recent and accurate information about: ${query}. Provide a brief summary with sources.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    // Extract grounding chunks if available
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const urls = groundingChunks
      .map((chunk: any) => chunk.web ? { title: chunk.web.title, uri: chunk.web.uri } : null)
      .filter(Boolean);

    return {
      text: response.text || "No results found.",
      urls: urls,
    };
  } catch (error: any) {
    console.error("Search Error:", error);
    throw new Error("Search failed");
  }
};

/**
 * Enhances a specific note using the visual context of the slide.
 */
export const enhanceNoteWithSlide = async (currentNote: string, slideBase64: string) => {
  try {
    const ai = getAIClient();
    
    // Clean base64 string if it contains metadata prefix
    const cleanBase64 = slideBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, "");

    const prompt = `
      You are a precise text editor.
      
      Your Goal: Correct grammar/spelling and improve the structure of the user's notes using the slide as context.
      
      STRICT RULES:
      1. OUTPUT PLAIN TEXT ONLY. Do NOT use Markdown bolding (**text**) or headers (###). Use simple dashes (-) for bullet points.
      2. RETAIN THE EXACT LANGUAGE of the user's notes (e.g., if notes are German, output German).
      3. DO NOT add new facts or summaries from the slide. ONLY fix what the user wrote.
      4. DO NOT add conversational filler (e.g. "Here is the fixed version").
      
      USER NOTES: "${currentNote}"
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/png',
              data: cleanBase64
            }
          },
          { text: prompt }
        ]
      }
    });

    // Fallback: Manually strip markdown bolding if the model ignores the instruction
    let text = response.text || currentNote;
    text = text.replace(/\*\*/g, ""); // remove bold markers
    text = text.replace(/##/g, ""); // remove header markers
    
    return text;
  } catch (error: any) {
    console.error("Enhance Note Error:", error);
    throw new Error("Failed to enhance note");
  }
};

/**
 * Extracts a table from the slide image and converts it to HTML.
 */
export const extractTableFromSlide = async (slideBase64: string) => {
  try {
    const ai = getAIClient();
    const cleanBase64 = slideBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, "");

    const prompt = `
      Look at this slide image.
      1. Identify if there is a data table or structured list.
      2. If found, convert it into a clean HTML <table>.
      3. Use <thead> for headers and <tbody> for data.
      4. Inline CSS: Set <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">.
      5. Inline CSS: Set <th style="background-color: #f3f4f6; border: 1px solid #e5e7eb; padding: 8px; text-align: left;">.
      6. Inline CSS: Set <td style="border: 1px solid #e5e7eb; padding: 8px;">.
      7. Return ONLY the HTML code. No markdown formatting (no \`\`\`).
      8. If no table is visible, strictly return the string "NO_TABLE_FOUND".
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/png', data: cleanBase64 } },
          { text: prompt }
        ]
      }
    });

    let text = response.text || "NO_TABLE_FOUND";
    // Cleanup markdown if present
    text = text.replace(/```html/g, '').replace(/```/g, '').trim();
    
    return text;
  } catch (error: any) {
    console.error("Extract Table Error:", error);
    throw new Error("Failed to extract table");
  }
};

/**
 * Converts a cropped image selection into editable text or LaTeX.
 */
export const convertSelectionToText = async (imageBase64: string) => {
  try {
    const ai = getAIClient();
    const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, "");
    
    const prompt = `
      Analyze this image crop from a lecture slide.
      - If it is a mathematical formula, try to represent it using UNICODE mathematical symbols (e.g. ∑, ∫, ², ₍ₖ₎, →, ≠, ≈, α, β) so it is readable and editable as plain text. Do NOT use LaTeX unless strictly necessary for complex layouts.
      - If it is text, transcribe it exactly (preserve case and punctuation).
      - Return ONLY the text/string. Do not add conversational text.
    `;

    const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: {
            parts: [
                { inlineData: { mimeType: 'image/png', data: cleanBase64 } },
                { text: prompt }
            ]
        }
    });

    return response.text || "";
  } catch (error: any) {
    console.error("Transcribe Error:", error);
    throw new Error("Failed to transcribe selection");
  }
};
