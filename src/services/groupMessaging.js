import axios from "axios";

const internalApiSecret = process.env.INTERNAL_API_SECRET;

function getAllowedGroups() {
  const raw = process.env.WHATSAPP_ALLOWED_GROUPS_JSON || "{}";

  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function resolveJid(groupKeyOrJid) {
  const groups = getAllowedGroups();
  return groups[groupKeyOrJid] || groupKeyOrJid;
}

export function assertInternalAccess(req) {
  if (!internalApiSecret) {
    throw new Error("INTERNAL_API_SECRET is not configured.");
  }

  const token = req.header("x-api-key");

  if (token !== internalApiSecret) {
    const error = new Error("Unauthorized");
    error.statusCode = 401;
    throw error;
  }
}

export async function triggerExistingBotGroupMessage({ groupKeyOrJid, message }) {
  const url = process.env.EXISTING_BOT_GROUP_MESSAGE_URL;
  const apiKey = process.env.EXISTING_BOT_API_KEY;
  const jid = resolveJid(groupKeyOrJid);

  if (!url) {
    return {
      skipped: true,
      reason: "EXISTING_BOT_GROUP_MESSAGE_URL is not configured."
    };
  }

  const response = await axios.post(
    url,
    { jid, message },
    {
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
      },
      timeout: 15000
    }
  );

  return {
    delivered: true,
    jid,
    status: response.status,
    data: response.data
  };
}
