
import { GoogleGenAI, Type } from "@google/genai";
import { AIQuestionResponse } from "../types";

const SYSTEM_PROMPT_TEMPLATE = (count: number) => `You are a strict professor. Analyze the provided document/text. Create ${count} Multiple Choice Questions. The questions must be concept-based and difficult, requiring critical thinking, not just keyword matching. Avoid obvious answers. Format the output as a JSON array where each object has: 'question' (string), 'options' (array of exactly 4 strings), 'correct_answer_index' (0-3), and 'explanation' (string).`;

const RESPONSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      question: { type: Type.STRING },
      options: { 
        type: Type.ARRAY,
        items: { type: Type.STRING }
      },
      correct_answer_index: { type: Type.INTEGER },
      explanation: { type: Type.STRING }
    },
    required: ["question", "options", "correct_answer_index", "explanation"]
  }
};

export const generateQuestionsFromText = async (text: string, count: number = 10): Promise<AIQuestionResponse[]> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: text,
      config: {
        systemInstruction: SYSTEM_PROMPT_TEMPLATE(count),
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA
      }
    });

    if (response.text) {
      return JSON.parse(response.text) as AIQuestionResponse[];
    }
    return [];
  } catch (error) {
    console.error("AI Text Generation Error:", error);
    throw error;
  }
};

export const generateQuestionsFromPDF = async (base64Pdf: string | string[], count: number = 10): Promise<AIQuestionResponse[]> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  try {
    const pdfs = Array.isArray(base64Pdf) ? base64Pdf : [base64Pdf];
    const parts = pdfs.map(pdf => ({
      inlineData: {
        mimeType: "application/pdf",
        data: pdf
      }
    }));

    // Add prompt as the last part
    parts.push({
      text: "Generate hard questions based on these documents."
    } as any);

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: {
        parts: parts
      },
      config: {
        systemInstruction: SYSTEM_PROMPT_TEMPLATE(count),
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA
      }
    });

    if (response.text) {
      return JSON.parse(response.text) as AIQuestionResponse[];
    }
    return [];
  } catch (error) {
    console.error("AI PDF Generation Error:", error);
    throw error;
  }
};
