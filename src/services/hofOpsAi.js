import fs from "fs";
import path from "path";
import OpenAI from "openai";
import { fileURLToPath } from "url";

const model = process.env.HOF_OPENAI_MODEL || process.env.OPENAI_MODEL || "gpt-5-mini";
const maxOutputTokens = Number(process.env.HOF_OPENAI_MAX_OUTPUT_TOKENS || 500);

let client = null;
let cachedPrompt = null;

function getClient() {
  if (!process.env.OPENAI_API_KEY) {
    return null;
  }

  if (!client) {
    client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY
    });
  }

  return client;
}

function getDefaultPrompt() {
  if (cachedPrompt) {
    return cachedPrompt;
  }

  const filename = fileURLToPath(import.meta.url);
  const dirname = path.dirname(filename);
  const promptPath = path.resolve(dirname, "../prompts/hof-ops-prompt.txt");
  cachedPrompt = fs.readFileSync(promptPath, "utf8");
  return cachedPrompt;
}

function parseJsonOutput(text) {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");

  return JSON.parse(cleaned);
}

export async function decideHofOpsAction(event) {
  const openai = getClient();

  if (!openai) {
    return { shouldAct: false, reason: "OPENAI_API_KEY is not configured." };
  }

  const instructions = process.env.HOF_OPS_SYSTEM_PROMPT || getDefaultPrompt();

  const response = await openai.responses.create({
    model,
    instructions,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(event, null, 2)
          }
        ]
      }
    ],
    max_output_tokens: maxOutputTokens
  });

  const outputText = response.output_text?.trim();

  if (!outputText) {
    return { shouldAct: false };
  }

  return parseJsonOutput(outputText);
}
