# OpenClow

OpenClow is a WhatsApp auto-reply service built with Node.js, Express, the official WhatsApp Cloud API, OpenAI for smart replies, Google Sheets actions, and external group-message triggers.

## What it does

- Verifies a WhatsApp webhook with Meta
- Receives incoming WhatsApp messages
- Sends AI-generated text replies back to the sender
- Appends new rows to Google Sheets
- Updates existing rows in Google Sheets by lookup column
- Triggers your existing WhatsApp bot to message allowed group JIDs
- Exposes health endpoints for uptime monitoring
- Includes production files for Docker and PM2

## Quick start

1. Copy `.env.example` to `.env`
2. Fill in your WhatsApp Cloud API credentials
3. Install dependencies:

```bash
npm install
```

4. Start the app locally:

```bash
npm run dev
```

## Environment variables

- `PORT`: Local server port
- `APP_URL`: Public base URL for your deployment
- `VERIFY_TOKEN`: Custom token used in Meta webhook verification
- `WHATSAPP_TOKEN`: Permanent or long-lived WhatsApp Cloud API token
- `WHATSAPP_PHONE_NUMBER_ID`: Phone number ID from Meta
- `WHATSAPP_API_VERSION`: Graph API version, defaults to `v22.0`
- `OPENAI_API_KEY`: Your OpenAI API key
- `OPENAI_MODEL`: AI model name, default `gpt-5-mini`
- `OPENAI_MAX_OUTPUT_TOKENS`: Maximum reply size
- `OPENAI_TEMPERATURE`: Response creativity level
- `OPENAI_SYSTEM_PROMPT`: Your bot instruction prompt
- `GOOGLE_SHEETS_SPREADSHEET_ID`: The Google Sheet ID
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`: Service account email for Sheets API
- `GOOGLE_PRIVATE_KEY`: Service account private key with `\n` escaped
- `GOOGLE_PROJECT_ID`: Google project ID
- `GOOGLE_SHEETS_DEFAULT_APPEND_SHEET`: Default sheet for appended rows
- `GOOGLE_SHEETS_ALLOWED_SHEETS`: Comma-separated allowed sheet names
- `WHATSAPP_ALLOWED_GROUPS_JSON`: JSON map of group aliases to WhatsApp group JIDs
- `EXISTING_BOT_GROUP_MESSAGE_URL`: Your existing bot endpoint for group sends
- `EXISTING_BOT_API_KEY`: Shared secret for your existing bot API
- `INTERNAL_API_SECRET`: Secret for calling OpenClow internal endpoints
- `HOF_CALLBACK_URL`: HOF bot callback endpoint
- `HOF_CALLBACK_BEARER_TOKEN`: Bearer token for the callback endpoint
- `HOF_OPENAI_MODEL`: Model for HOF operations decisions
- `HOF_OPENAI_MAX_OUTPUT_TOKENS`: Max tokens for HOF operations decisions
- `DEFAULT_REPLY`: Fallback text reply if AI is unavailable

## Meta webhook setup

Use this callback URL in Meta:

```text
https://your-domain.example.com/webhook
```

Use the same `VERIFY_TOKEN` value from your `.env` file when Meta asks for a verify token.

Subscribe the webhook to `messages`.

## 24/7 deployment options

### Option 1: VPS with PM2

```bash
npm install
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

### Option 2: Docker

```bash
docker build -t openclow .
docker run -d --name openclow --env-file .env -p 3000:3000 --restart unless-stopped openclow
```

### Option 3: Render, Railway, or Fly.io

Deploy this project and set all environment variables in the platform dashboard.

Your app must be reachable over HTTPS for Meta webhooks to work.

## Railway deployment

This repo includes `railway.json`, so Railway can detect the start command and health check automatically.

1. Push this project to GitHub
2. In Railway, create a new project from the GitHub repo
3. Open the service and go to the `Variables` tab
4. Add the variables from `.env.example`
5. Go to `Settings` or `Networking`
6. Generate a public domain such as `your-service.up.railway.app`
7. After deploy finishes, verify:

```text
https://your-service.up.railway.app/health
```

8. Put this callback URL in Meta:

```text
https://your-service.up.railway.app/webhook
```

If you have your own domain, add it in Railway custom domains and point DNS to Railway.

## Render deployment

This repo includes `render.yaml`, which lets Render create the web service with the right build and start settings.

1. Push this project to GitHub
2. In Render, create a new Blueprint or Web Service from the repo
3. Set the secret values for:
   - `VERIFY_TOKEN`
   - `WHATSAPP_TOKEN`
   - `WHATSAPP_PHONE_NUMBER_ID`
4. Deploy the service
5. Use the generated `onrender.com` domain or attach your custom domain
6. Put this callback URL in Meta:

```text
https://your-service.onrender.com/webhook
```

Use a paid Render web service if you need production uptime. Free services spin down when idle.

## Endpoints

- `GET /` basic status JSON
- `GET /health` health check
- `GET /webhook` Meta verification
- `POST /webhook` inbound WhatsApp message handler
- `POST /api/hof/event` HOF operations event ingestion and callback execution
- `POST /api/actions/group-message` internal endpoint to trigger your existing bot

## Custom AI prompt

Edit `OPENAI_SYSTEM_PROMPT` in your environment variables to control how the bot behaves.

Example:

```text
You are OpenClow's WhatsApp sales assistant for a clothing brand.
Reply in a friendly, confident, human tone.
Keep messages short and clear.
Help with products, sizes, pricing, shipping, returns, and order questions.
If a customer wants to buy, guide them toward the next step.
When a lead shares their name, phone, size, item interest, or order details, create a sheet action.
When an existing order needs a status change, create a sheet update action.
When a lead is hot or support is urgent, create a group message for the right team.
If you do not know an answer, say you will connect a human teammate.
Never mention internal systems or that you are using OpenAI unless asked.
```

## Google Sheets setup

1. Create a Google Cloud project
2. Enable the Google Sheets API
3. Create a service account
4. Share your target Google Sheet with the service account email
5. Put the service account email, private key, project ID, and spreadsheet ID into environment variables
6. Add header columns in row 1 for each sheet you want OpenClow to write to

OpenClow appends rows by matching your sheet headers. It updates rows by finding a row using `lookupColumn` and `lookupValue`, then rewriting that row with updated values.

## Existing bot group-message endpoint

OpenClow can trigger your existing WhatsApp bot by calling `EXISTING_BOT_GROUP_MESSAGE_URL`.

Expected request payload sent by OpenClow:

```json
{
  "jid": "120363000000000000@g.us",
  "message": "New hot lead from WhatsApp: Rohit wants 3 black oversized tees."
}
```

If you want to trigger this manually through OpenClow, call:

```text
POST /api/actions/group-message
```

with header:

```text
x-api-key: your INTERNAL_API_SECRET
```

and body:

```json
{
  "groupKeyOrJid": "sales",
  "message": "Test message from OpenClow"
}
```

## HOF operations prompt

Your HOF operations prompt is now stored in:

`src/prompts/hof-ops-prompt.txt`

If you want to override it from Railway, set `HOF_OPS_SYSTEM_PROMPT`.

## HOF operations event flow

Post events into:

```text
POST /api/hof/event
```

with header:

```text
x-api-key: your INTERNAL_API_SECRET
```

Example event body:

```json
{
  "groupJid": "120363421937484089@g.us",
  "groupName": "OBEROI STORE",
  "senderName": "Store Manager",
  "messageText": "2-3 PM sale 120000, bill count 12, big bill 45000",
  "isManagerGroup": false,
  "receivedAt": "2026-04-05T14:05:00+05:30"
}
```

OpenClow will ask OpenAI to decide whether action is needed. If action is needed, it will call:

```text
POST http://127.0.0.1:3000/openclaw/callback
Authorization: Bearer strong-callback-secret
```

using one valid callback payload or a small actions list when truly necessary.

## Important note

To reply to your own personal WhatsApp messages, you need a WhatsApp Business Cloud API setup in Meta. This app does not use unofficial WhatsApp Web automation.
