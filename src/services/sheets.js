import { google } from "googleapis";

const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
const allowedSheets = new Set(
  (process.env.GOOGLE_SHEETS_ALLOWED_SHEETS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
);

let sheetsClient = null;

function normalizePrivateKey(value = "") {
  return value.replace(/\\n/g, "\n");
}

function getAuth() {
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY || "");

  if (!spreadsheetId || !clientEmail || !privateKey) {
    return null;
  }

  return new google.auth.GoogleAuth({
    credentials: {
      client_email: clientEmail,
      private_key: privateKey,
      project_id: process.env.GOOGLE_PROJECT_ID || undefined
    },
    scopes: ["https://www.googleapis.com/auth/spreadsheets"]
  });
}

async function getSheetsClient() {
  if (sheetsClient) {
    return sheetsClient;
  }

  const auth = getAuth();

  if (!auth) {
    return null;
  }

  const authClient = await auth.getClient();
  sheetsClient = google.sheets({
    version: "v4",
    auth: authClient
  });

  return sheetsClient;
}

function assertAllowedSheet(sheetName) {
  if (!sheetName) {
    throw new Error("Sheet name is required.");
  }

  if (allowedSheets.size > 0 && !allowedSheets.has(sheetName)) {
    throw new Error(`Sheet "${sheetName}" is not in GOOGLE_SHEETS_ALLOWED_SHEETS.`);
  }
}

function normalizeCellValue(value) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

async function getHeaderRow(sheets, sheetName) {
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetName}!1:1`
  });

  return response.data.values?.[0] || [];
}

export async function appendRow({ sheetName, row }) {
  const sheets = await getSheetsClient();

  if (!sheets) {
    return { skipped: true, reason: "Google Sheets is not configured." };
  }

  assertAllowedSheet(sheetName);

  const headers = await getHeaderRow(sheets, sheetName);

  if (headers.length === 0) {
    throw new Error(`Sheet "${sheetName}" must have a header row in row 1.`);
  }

  const values = headers.map((header) => normalizeCellValue(row[header]));

  const response = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheetName}!A:Z`,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      majorDimension: "ROWS",
      values: [values]
    }
  });

  return {
    type: "append_row",
    sheetName,
    updatedRange: response.data.updates?.updatedRange || null
  };
}

export async function updateRowByLookup({
  sheetName,
  lookupColumn,
  lookupValue,
  updates
}) {
  const sheets = await getSheetsClient();

  if (!sheets) {
    return { skipped: true, reason: "Google Sheets is not configured." };
  }

  assertAllowedSheet(sheetName);

  const headers = await getHeaderRow(sheets, sheetName);

  if (headers.length === 0) {
    throw new Error(`Sheet "${sheetName}" must have a header row in row 1.`);
  }

  const lookupIndex = headers.indexOf(lookupColumn);

  if (lookupIndex === -1) {
    throw new Error(`Lookup column "${lookupColumn}" was not found in "${sheetName}".`);
  }

  const valuesResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetName}!A2:Z`
  });

  const rows = valuesResponse.data.values || [];
  const targetRowIndex = rows.findIndex(
    (row) => String(row[lookupIndex] || "").trim() === String(lookupValue).trim()
  );

  if (targetRowIndex === -1) {
    return {
      type: "update_row",
      sheetName,
      updated: false,
      reason: `No row found where ${lookupColumn} equals ${lookupValue}.`
    };
  }

  const currentRow = rows[targetRowIndex];
  const nextRow = headers.map((header, index) => {
    if (Object.hasOwn(updates, header)) {
      return normalizeCellValue(updates[header]);
    }

    return normalizeCellValue(currentRow[index]);
  });

  const rowNumber = targetRowIndex + 2;

  const response = await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${sheetName}!A${rowNumber}:Z${rowNumber}`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      majorDimension: "ROWS",
      values: [nextRow]
    }
  });

  return {
    type: "update_row",
    sheetName,
    updated: true,
    updatedRange: response.data.updatedRange || null
  };
}
