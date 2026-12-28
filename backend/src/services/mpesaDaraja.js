"use strict";

const crypto = require("crypto");
const { createSecretBox } = require("../utils/secretBox");

const box = createSecretBox({
  envKey: "MPESA_CREDENTIALS_KEY",
  salt: "picpeak-mpesa-daraja-v1",
  label: "mpesa credentials",
  memoize: true,
});

const BASE = {
  sandbox: "https://sandbox.safaricom.co.ke",
  live: "https://api.safaricom.co.ke",
};

function normalizeKenyaPhone(input) {
  const raw = String(input || "").trim().replace(/[\s\-()]/g, "");
  let digits = raw.replace(/^\+/, "");
  if (/^0(7|1)\d{8}$/.test(digits)) digits = "254" + digits.slice(1);
  if (/^(7|1)\d{8}$/.test(digits)) digits = "254" + digits;
  if (!/^254(7|1)\d{8}$/.test(digits)) {
    const err = new Error("Enter a valid Kenyan M-Pesa number (07/01, 2547/2541)");
    err.code = "INVALID_PHONE";
    throw err;
  }
  return digits;
}

function maskPhone(phone) {
  const p = String(phone || "");
  if (p.length < 6) return "****";
  return p.slice(0, 4) + "****" + p.slice(-2);
}

function timestampNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

function encSecret(plain) { return box.encryptSecret(String(plain)); }
function decSecret(stored) { return box.decryptSecret(String(stored)); }

async function darajaFetch(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = { _raw: text }; }
  if (!res.ok) {
    const err = new Error(json.errorMessage || json.error_description || json.ResponseDescription || `Daraja HTTP ${res.status}`);
    err.code = "DARAJA_HTTP";
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

async function getAccessToken(creds) {
  const base = BASE[creds.mode] || BASE.sandbox;
  const key = decSecret(creds.consumer_key_enc);
  const secret = decSecret(creds.consumer_secret_enc);
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");
  const json = await darajaFetch(`${base}/oauth/v1/generate?grant_type=client_credentials`, {
    method: "GET",
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!json.access_token) throw Object.assign(new Error("Daraja OAuth token missing"), { code: "DARAJA_AUTH" });
  return { token: json.access_token, base };
}

function buildPassword(shortcode, passkey, timestamp) {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");
}

async function stkPush({ creds, amount, phone, callbackUrl, accountReference, description }) {
  const { token, base } = await getAccessToken(creds);
  const timestamp = timestampNow();
  const passkey = decSecret(creds.passkey_enc);
  const shortcode = String(creds.shortcode);
  const partyB = String(creds.party_b || creds.shortcode);
  const body = {
    BusinessShortCode: shortcode,
    Password: buildPassword(shortcode, passkey, timestamp),
    Timestamp: timestamp,
    TransactionType: creds.transaction_type || "CustomerBuyGoodsOnline",
    Amount: Math.round(Number(amount)),
    PartyA: phone,
    PartyB: partyB,
    PhoneNumber: phone,
    CallBackURL: callbackUrl,
    AccountReference: String(accountReference || "PicPeak").slice(0, 12),
    TransactionDesc: String(description || "Gallery unlock").slice(0, 13),
  };
  const json = await darajaFetch(`${base}/mpesa/stkpush/v1/processrequest`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return json;
}

async function stkQuery({ creds, checkoutRequestId }) {
  const { token, base } = await getAccessToken(creds);
  const timestamp = timestampNow();
  const passkey = decSecret(creds.passkey_enc);
  const shortcode = String(creds.shortcode);
  const body = {
    BusinessShortCode: shortcode,
    Password: buildPassword(shortcode, passkey, timestamp),
    Timestamp: timestamp,
    CheckoutRequestID: checkoutRequestId,
  };
  const json = await darajaFetch(`${base}/mpesa/stkpushquery/v1/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return json;
}

function parseCallback(body) {
  const cb = body?.Body?.stkCallback || body?.stkCallback || {};
  const meta = {};
  for (const item of cb?.CallbackMetadata?.Item || []) {
    meta[item.Name] = item.Value;
  }
  return {
    merchantRequestId: cb.MerchantRequestID || null,
    checkoutRequestId: cb.CheckoutRequestID || null,
    resultCode: cb.ResultCode !== undefined && cb.ResultCode !== null ? String(cb.ResultCode) : null,
    resultDesc: cb.ResultDesc || null,
    amount: meta.Amount != null ? Number(meta.Amount) : null,
    receipt: meta.MpesaReceiptNumber || null,
    phone: meta.PhoneNumber != null ? String(meta.PhoneNumber) : null,
    transactionDate: meta.TransactionDate != null ? String(meta.TransactionDate) : null,
  };
}

function parseQueryResult(json) {
  // Query API: ResultCode 0 = paid. 1032 = cancelled by user. 1037 timeout (still processing sometimes) / other codes fail.
  // ResponseCode 0 means query accepted; ResultCode gives actual outcome.
  const resultCode = json?.ResultCode !== undefined && json?.ResultCode !== null ? String(json.ResultCode) : null;
  return {
    resultCode,
    resultDesc: json?.ResultDesc || json?.ResponseDescription || null,
    merchantRequestId: json?.MerchantRequestID || null,
    checkoutRequestId: json?.CheckoutRequestID || null,
    responseCode: json?.ResponseCode !== undefined && json?.ResponseCode !== null ? String(json.ResponseCode) : null,
  };
}

module.exports = {
  normalizeKenyaPhone,
  maskPhone,
  encSecret,
  decSecret,
  stkPush,
  stkQuery,
  parseCallback,
  parseQueryResult,
};
