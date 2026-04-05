import OpenAI from "openai";

const model = process.env.OPENAI_MODEL || "gpt-5-mini";
const maxOutputTokens = Number(process.env.OPENAI_MAX_OUTPUT_TOKENS || 250);
const temperature = Number(process.env.OPENAI_TEMPERATURE || 0.7);
const systemPrompt =
  process.env.OPENAI_SYSTEM_PROMPT ||
  "You are OpenClow's WhatsApp assistant. Be helpful, concise, and professional.";

const fallbackReply =
  process.env.DEFAULT_REPLY ||
  "Thanks for messaging OpenClow. Our team will get back to you shortly.";

let client = null;

function getAllowedGroupsText() {
  return process.env.WHATSAPP_ALLOWED_GROUPS_JSON || "{}";
}

function buildInstructions() {
  return [
    systemPrompt,
    "",
    "Return valid JSON only.",
    'Use this shape: {"replyText":"string","sheetAppends":[],"sheetUpdates":[],"groupMessages":[]}.',
    "sheetAppends items must be objects like {\"sheetName\":\"Leads\",\"row\":{\"Name\":\"value\",\"Phone\":\"value\"}}.",
    "sheetUpdates items must be objects like {\"sheetName\":\"Orders\",\"lookupColumn\":\"Order ID\",\"lookupValue\":\"123\",\"updates\":{\"Status\":\"Paid\"}}.",
    "groupMessages items must be objects like {\"groupKeyOrJid\":\"sales\",\"message\":\"text\"}.",
    "Only create sheet actions when the customer message clearly provides data that should be saved or updated.",
    "Only create groupMessages for escalation, urgent support, high-intent sales leads, or explicit manual handoff.",
    `Allowed WhatsApp groups: ${getAllowedGroupsText()}`,
    "Keep replyText natural and customer-friendly."
  ].join("\n");
}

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

function parseJsonOutput(text) {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");

  return JSON.parse(cleaned);
}

export async function generateReply({
  userText,
  phoneNumber,
  userName = "Customer"
}) {
  const openai = getClient();

  if (!openai) {
    return {
      replyText: fallbackReply,
      sheetAppends: [],
      sheetUpdates: [],
      groupMessages: []
    };
  }

  const response = await openai.responses.create({
    model,
    instructions: buildInstructions(),
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: [
              `Customer name: ${userName}`,
              `Customer phone: ${phoneNumber}`,
              "Customer message:",
              userText
            ].join("\n")
          }
        ]
      }
    ],
    max_output_tokens: maxOutputTokens,
    temperature
  });

  const outputText = response.output_text?.trim();

  if (!outputText) {
    return {
      replyText: fallbackReply,
      sheetAppends: [],
      sheetUpdates: [],
      groupMessages: []
    };
  }

  try {
    const parsed = parseJsonOutput(outputText);

    return {
      replyText: parsed.replyText?.trim() || fallbackReply,
      sheetAppends: Array.isArray(parsed.sheetAppends) ? parsed.sheetAppends : [],
      sheetUpdates: Array.isArray(parsed.sheetUpdates) ? parsed.sheetUpdates : [],
      groupMessages: Array.isArray(parsed.groupMessages) ? parsed.groupMessages : []
    };
  } catch {
    return {
      replyText: outputText || fallbackReply,
      sheetAppends: [],
      sheetUpdates: [],
      groupMessages: []
    };
  }
}
