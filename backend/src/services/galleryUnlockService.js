"use strict";

const { db } = require("../database/db");
const logger = require("../utils/logger");
const {
  normalizeKenyaPhone,
  maskPhone,
  encSecret,
  decSecret,
  stkPush,
  stkQuery,
  parseCallback,
  parseQueryResult,
} = require("./mpesaDaraja");

class GalleryUnlockError extends Error {
  constructor(message, code, status = 400, extra = {}) {
    super(message);
    this.name = "GalleryUnlockError";
    this.code = code;
    this.status = status;
    Object.assign(this, extra);
  }
}

function now() { return new Date(); }
function isSqlite() { const c = db?.client?.config?.client; return c === "sqlite3" || c === "better-sqlite3"; }

async function getEventBySlug(slug) {
  return db("events").where({ slug }).first();
}

async function getPhotographerCreds(adminUserId) {
  if (!adminUserId) return null;
  return db("photographer_mpesa_credentials").where({ admin_user_id: adminUserId, enabled: true }).first();
}

async function getActivePendingAttempt(eventId) {
  return db("gallery_unlock_attempts")
    .where({ event_id: eventId, status: "pending" })
    .orderBy("created_at", "desc")
    .first();
}

function publicState(event) {
  const state = event?.unlock_state || "free";
  if (state === "paid") return "paid";
  if (state === "pending") return "pending";
  if (state === "unpaid") return "unpaid";
  return "free";
}

function isUnlocked(event) {
  return publicState(event) === "free" || publicState(event) === "paid";
}

async function setEventState(eventId, state) {
  await db("events").where({ id: eventId }).update({ unlock_state: state, unlock_updated_at: now() });
}

async function initiateUnlock({ slug, phone, callbackBaseUrl }) {
  const normalizedPhone = normalizeKenyaPhone(phone);

  const lock = await db.transaction(async (trx) => {
    const event = await trx("events").where({ slug }).forUpdate?.().first() ?? await trx("events").where({ slug }).first();
    if (!event) throw new GalleryUnlockError("Gallery not found", "NOT_FOUND", 404);
    if (event.is_active === false || event.is_archived) throw new GalleryUnlockError("Gallery not available", "GALLERY_UNAVAILABLE", 404);

    const state = publicState(event);
    if (state === "free" || state === "paid") {
      return { early: { ok: true, state, alreadyUnlocked: true } };
    }
    if (!event.unlock_price_amount || Number(event.unlock_price_amount) <= 0) {
      throw new GalleryUnlockError("Gallery price is not configured", "PRICE_NOT_CONFIGURED", 409);
    }

    const existing = await trx("gallery_unlock_attempts")
      .where({ event_id: event.id, status: "pending" })
      .orderBy("created_at", "desc")
      .first();
    if (existing) {
      return {
        early: {
          ok: true,
          state: "pending",
          pending: true,
          attemptId: existing.id,
          checkoutRequestId: existing.checkout_request_id,
          message: "A payment prompt is already pending. Confirm it on your phone or wait for confirmation.",
        },
      };
    }

    const ownerId = event.created_by || event.admin_id || event.owner_id || null;
    const creds = await trx("photographer_mpesa_credentials").where({ admin_user_id: ownerId, enabled: true }).first();
    if (!creds) throw new GalleryUnlockError("M-Pesa is not configured for this gallery", "MPESA_NOT_CONFIGURED", 409);

    const amount = Math.round(Number(event.unlock_price_amount)); // server-set amount only
    const currency = event.unlock_currency || "KES";
    if (currency !== "KES") throw new GalleryUnlockError("Only KES M-Pesa is supported", "UNSUPPORTED_CURRENCY", 409);

    const row = {
      event_id: event.id,
      photographer_id: ownerId,
      gallery_slug: event.slug,
      amount_minor: amount,
      currency,
      phone_masked: maskPhone(normalizedPhone),
      phone_e164: normalizedPhone,
      status: "pending",
      requested_at: now(),
      created_at: now(),
      updated_at: now(),
    };
    let inserted;
    if (isSqlite()) {
      const [id] = await trx("gallery_unlock_attempts").insert(row);
      inserted = id;
    } else {
      const rows = await trx("gallery_unlock_attempts").insert(row).returning("id");
      inserted = Array.isArray(rows) ? (rows[0]?.id ?? rows[0]) : (rows?.id ?? rows);
    }
    await trx("events").where({ id: event.id }).update({ unlock_state: "pending", unlock_updated_at: now() });
    return { event, creds, amount, currency, ownerId, attemptId: inserted };
  });

  if (lock.early) return lock.early;
  const { event, creds, amount, attemptId } = lock;
  const reference = `GP${event.id}`.slice(0, 12);
  const callbackUrl = `${String(callbackBaseUrl).replace(/\/$/, "")}/api/public/galleries/${encodeURIComponent(event.slug)}/unlock/callback`;

  try {
    const resp = await stkPush({
      creds,
      amount,
      phone: normalizedPhone,
      callbackUrl,
      accountReference: reference,
      description: `Gallery ${event.id}`.slice(0, 13),
    });
    const merchantRequestId = resp.MerchantRequestID || resp.merchantRequestID || null;
    const checkoutRequestId = resp.CheckoutRequestID || resp.checkoutRequestID || null;
    if (!checkoutRequestId) {
      await db("gallery_unlock_attempts").where({ id: attemptId }).update({
        status: "failed", result_desc: "STK push did not return CheckoutRequestID", completed_at: now(), updated_at: now(),
      });
      await setEventState(event.id, "unpaid");
      throw new GalleryUnlockError("Could not start M-Pesa payment", "STK_NO_CHECKOUT_ID", 502);
    }
    await db("gallery_unlock_attempts").where({ id: attemptId }).update({
      merchant_request_id: merchantRequestId,
      checkout_request_id: checkoutRequestId,
      updated_at: now(),
    });
    return {
      ok: true,
      state: "pending",
      attemptId,
      checkoutRequestId,
      message: "M-Pesa prompt sent. Enter your PIN on your phone.",
    };
  } catch (err) {
    if (err instanceof GalleryUnlockError) throw err;
    logger.warn("STK push failed", { eventId: event.id, error: err.message, code: err.code });
    await db("gallery_unlock_attempts").where({ id: attemptId }).update({
      status: "failed",
      result_desc: String(err.message || "STK push failed").slice(0, 500),
      completed_at: now(),
      updated_at: now(),
    });
    await setEventState(event.id, "unpaid");
    throw new GalleryUnlockError("Could not start M-Pesa payment", "STK_PUSH_FAILED", 502);
  }
}

async function confirmAttemptByQuery(attempt, { reason = "callback" } = {}) {
  if (!attempt?.checkout_request_id) return { definite: false, status: attempt?.status || "pending" };
  const creds = await getPhotographerCreds(attempt.photographer_id);
  if (!creds) return { definite: false, status: "pending", error: "missing_creds" };
  let queryJson;
  try {
    queryJson = await stkQuery({ creds, checkoutRequestId: attempt.checkout_request_id });
  } catch (err) {
    logger.warn("STK query failed", { attemptId: attempt.id, error: err.message });
    await db("gallery_unlock_attempts").where({ id: attempt.id }).update({ last_query_at: now(), updated_at: now() });
    return { definite: false, status: "pending", error: "query_failed" };
  }
  const q = parseQueryResult(queryJson);
  const patch = {
    last_query_at: now(),
    query_payload_json: JSON.stringify(queryJson),
    updated_at: now(),
  };
  if (q.resultCode === "0") {
    // Paid confirmed by query. We still require amount match when callback amount is known (handled by caller).
    patch.status = "paid";
    patch.result_code = q.resultCode;
    patch.result_desc = q.resultDesc;
    patch.confirmed_at = now();
    patch.completed_at = now();
  } else if (q.resultCode === "1032") {
    patch.status = "cancelled";
    patch.result_code = q.resultCode;
    patch.result_desc = q.resultDesc;
    patch.completed_at = now();
  } else if (q.resultCode === "1037" || q.resultCode === null) {
    // timeout / still processing -> remain pending
    patch.result_code = q.resultCode;
    patch.result_desc = q.resultDesc;
  } else {
    patch.status = "failed";
    patch.result_code = q.resultCode;
    patch.result_desc = q.resultDesc;
    patch.completed_at = now();
  }
  await db("gallery_unlock_attempts").where({ id: attempt.id }).update(patch);
  const updated = await db("gallery_unlock_attempts").where({ id: attempt.id }).first();
  return { definite: updated.status !== "pending", status: updated.status, query: q, attempt: updated };
}

async function applyCallback({ slug, body }) {
  const event = await getEventBySlug(slug);
  if (!event) throw new GalleryUnlockError("Gallery not found", "NOT_FOUND", 404);
  const parsed = parseCallback(body);
  if (!parsed.checkoutRequestId) {
    logger.warn("M-Pesa callback missing CheckoutRequestID", { slug });
    return { ok: true, ignored: true };
  }
  const attempt = await db("gallery_unlock_attempts").where({ checkout_request_id: parsed.checkoutRequestId }).first();
  if (!attempt) {
    logger.warn("M-Pesa callback for unknown checkout", { checkoutRequestId: parsed.checkoutRequestId, slug });
    return { ok: true, ignored: true };
  }
  // Idempotent: if already in a terminal confirmed state, do nothing.
  if (attempt.status === "paid" && attempt.confirmed_at) {
    return { ok: true, idempotent: true, status: "paid" };
  }
  if (["failed", "cancelled", "unpaid"].includes(attempt.status) && attempt.confirmed_at) {
    return { ok: true, idempotent: true, status: attempt.status };
  }

  // Store callback payload (untrusted). Never trust it alone.
  await db("gallery_unlock_attempts").where({ id: attempt.id }).update({
    callback_payload_json: JSON.stringify(body),
    mpesa_receipt: parsed.receipt || attempt.mpesa_receipt,
    result_code: parsed.resultCode || attempt.result_code,
    result_desc: parsed.resultDesc || attempt.result_desc,
    updated_at: now(),
  });

  // Confirm with STK Query before changing money state.
  const confirmed = await confirmAttemptByQuery(attempt, { reason: "callback" });
  let fresh = confirmed.attempt || await db("gallery_unlock_attempts").where({ id: attempt.id }).first();

  // If query says paid, also verify amount matches server-set amount.
  if (fresh.status === "paid") {
    const amountMatches = parsed.amount == null ? true : Math.round(Number(parsed.amount)) === Math.round(Number(attempt.amount_minor));
    const checkoutMatches = parsed.checkoutRequestId === attempt.checkout_request_id;
    if (!amountMatches || !checkoutMatches) {
      logger.error("M-Pesa callback/query amount or checkout mismatch", {
        attemptId: attempt.id, expectedAmount: attempt.amount_minor, gotAmount: parsed.amount,
        expectedCheckout: attempt.checkout_request_id, gotCheckout: parsed.checkoutRequestId,
      });
      await db("gallery_unlock_attempts").where({ id: attempt.id }).update({
        status: "failed",
        result_desc: "Payment verification mismatch",
        confirmed_at: now(),
        completed_at: now(),
        updated_at: now(),
      });
      fresh = await db("gallery_unlock_attempts").where({ id: attempt.id }).first();
      await setEventState(event.id, "unpaid");
      return { ok: true, status: "failed" };
    }
    await db("gallery_unlock_attempts").where({ id: attempt.id }).update({
      mpesa_receipt: parsed.receipt || fresh.mpesa_receipt,
      confirmed_at: fresh.confirmed_at || now(),
      updated_at: now(),
    });
    await setEventState(event.id, "paid");
    return { ok: true, status: "paid" };
  }

  // Definite failure/cancel => event unpaid. Timeout/unknown => remain pending.
  if (["failed", "cancelled", "unpaid"].includes(fresh.status)) {
    await setEventState(event.id, "unpaid");
  } else {
    await setEventState(event.id, "pending");
  }
  return { ok: true, status: fresh.status };
}

async function getPublicStatus(slug) {
  const event = await getEventBySlug(slug);
  if (!event) throw new GalleryUnlockError("Gallery not found", "NOT_FOUND", 404);
  const pending = await getActivePendingAttempt(event.id);
  // If pending exists, refresh via query when it's stale (>15s) to resolve timeout/definite outcomes.
  if (pending) {
    const ageMs = Date.now() - new Date(pending.last_query_at || pending.requested_at || pending.created_at).getTime();
    if (ageMs > 15000) {
      const confirmed = await confirmAttemptByQuery(pending, { reason: "status_poll" });
      if (confirmed.attempt) {
        if (confirmed.status === "paid") await setEventState(event.id, "paid");
        else if (["failed", "cancelled", "unpaid"].includes(confirmed.status)) await setEventState(event.id, "unpaid");
      }
    }
  }
  const freshEvent = await getEventBySlug(slug);
  const latest = await db("gallery_unlock_attempts").where({ event_id: event.id }).orderBy("created_at", "desc").first();
  return {
    state: publicState(freshEvent),
    price_amount: freshEvent.unlock_price_amount,
    currency: freshEvent.unlock_currency || "KES",
    pending: publicState(freshEvent) === "pending",
    last_attempt: latest ? {
      id: latest.id,
      status: latest.status,
      amount_minor: latest.amount_minor,
      currency: latest.currency,
      phone_masked: latest.phone_masked,
      mpesa_receipt: latest.status === "paid" ? latest.mpesa_receipt : null,
      result_desc: latest.result_desc || null,
      created_at: latest.created_at,
      completed_at: latest.completed_at,
    } : null,
  };
}

async function manualMarkPaid({ eventId, adminUserId, reason }) {
  const event = await db("events").where({ id: eventId }).first();
  if (!event) throw new GalleryUnlockError("Gallery not found", "NOT_FOUND", 404);
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) throw new GalleryUnlockError("Reason is required", "REASON_REQUIRED", 400);
  await db("gallery_unlock_attempts").insert({
    event_id: event.id,
    photographer_id: event.created_by || event.admin_id || event.owner_id || null,
    gallery_slug: event.slug,
    amount_minor: Math.round(Number(event.unlock_price_amount || 0)),
    currency: event.unlock_currency || "KES",
    status: "paid",
    requested_at: now(),
    completed_at: now(),
    confirmed_at: now(),
    manual_override: true,
    manual_reason: cleanReason.slice(0, 500),
    manual_marked_by: adminUserId || null,
    result_desc: "Manually marked as paid",
    created_at: now(),
    updated_at: now(),
  });
  await setEventState(event.id, "paid");
  return { ok: true, state: "paid" };
}

async function listAttemptsForEvent(eventId, { limit = 50 } = {}) {
  return db("gallery_unlock_attempts")
    .where({ event_id: eventId })
    .orderBy("created_at", "desc")
    .limit(Math.min(Math.max(Number(limit) || 50, 1), 200));
}

module.exports = {
  GalleryUnlockError,
  isUnlocked,
  publicState,
  getPublicStatus,
  initiateUnlock,
  applyCallback,
  confirmAttemptByQuery,
  manualMarkPaid,
  listAttemptsForEvent,
  getActivePendingAttempt,
  normalizeKenyaPhone,
  maskPhone,
  encSecret,
  decSecret,
};
