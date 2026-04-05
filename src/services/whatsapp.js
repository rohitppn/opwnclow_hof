import axios from "axios";

const apiVersion = process.env.WHATSAPP_API_VERSION || "v22.0";
const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
const token = process.env.WHATSAPP_TOKEN;

function assertConfigured() {
  if (!phoneNumberId || !token) {
    throw new Error(
      "Missing WhatsApp configuration. Set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_TOKEN in .env."
    );
  }
}

export async function sendTextMessage({ to, body }) {
  assertConfigured();

  const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: {
      preview_url: false,
      body
    }
  };

  const response = await axios.post(url, payload, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    timeout: 15000
  });

  return response.data;
}
