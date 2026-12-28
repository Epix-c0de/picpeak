"use strict";

const express = require("express");
const { body, param } = require("express-validator");
const { db } = require("../database/db");
const { adminAuth } = require("../middleware/auth");
const { requirePermission } = require("../middleware/permissions");
const { handleAsync, validateRequest, successResponse } = require("../utils/routeHelpers");
const { requireSuperAdmin } = require("../middleware/permissions");
const { encSecret, maskPhone } = require("../services/mpesaDaraja");
const { manualMarkPaid, listAttemptsForEvent, GalleryUnlockError, getPublicStatus } = require("../services/galleryUnlockService");

const router = express.Router();
router.use(adminAuth);

function ownEventQuery(req) {
  const q = db("events").where({ id: req.params.id });
  // super_admin can manage all; others only own events
  if (req.admin?.roleName !== "super_admin") {
    q.andWhere(function () {
      this.where("created_by", req.admin.id).orWhere("admin_id", req.admin.id);
    });
  }
  return q;
}

router.get(
  "/events/:id/unlock",
  requirePermission("events.view"),
  [param("id").isInt({ min: 1 })],
  handleAsync(async (req, res) => {
    validateRequest(req);
    const event = await ownEventQuery(req).first("id", "slug", "unlock_state", "unlock_price_amount", "unlock_currency", "unlock_updated_at", "created_by", "admin_id");
    if (!event) return res.status(404).json({ error: "Event not found" });
    const attempts = await listAttemptsForEvent(event.id, { limit: 100 });
    const safeAttempts = attempts.map((a) => ({
      id: a.id,
      status: a.status,
      amount_minor: a.amount_minor,
      currency: a.currency,
      phone_masked: a.phone_masked,
      mpesa_receipt: a.mpesa_receipt,
      result_code: a.result_code,
      result_desc: a.result_desc,
      requested_at: a.requested_at,
      completed_at: a.completed_at,
      confirmed_at: a.confirmed_at,
      manual_override: !!a.manual_override,
      manual_reason: a.manual_reason,
    }));
    return successResponse(res, { event, attempts: safeAttempts });
  })
);

router.put(
  "/events/:id/unlock/settings",
  requirePermission("events.edit"),
  [
    param("id").isInt({ min: 1 }),
    body("state").optional().isIn(["free", "unpaid", "paid"]),
    body("price_amount").optional({ nullable: true }).isInt({ min: 1, max: 1000000 }),
    body("currency").optional().isString().isLength({ min: 3, max: 10 }),
  ],
  handleAsync(async (req, res) => {
    validateRequest(req);
    const event = await ownEventQuery(req).first("id");
    if (!event) return res.status(404).json({ error: "Event not found" });
    const patch = { unlock_updated_at: new Date() };
    if (req.body.state !== undefined) patch.unlock_state = req.body.state;
    if (req.body.price_amount !== undefined) patch.unlock_price_amount = req.body.price_amount === null ? null : Math.round(Number(req.body.price_amount));
    if (req.body.currency !== undefined) patch.unlock_currency = String(req.body.currency || "KES").toUpperCase();
    await db("events").where({ id: event.id }).update(patch);
    const updated = await db("events").where({ id: event.id }).first("id", "slug", "unlock_state", "unlock_price_amount", "unlock_currency", "unlock_updated_at");
    return successResponse(res, { event: updated });
  })
);

router.post(
  "/events/:id/unlock/manual-paid",
  requirePermission("events.edit"),
  [param("id").isInt({ min: 1 }), body("reason").isString().trim().isLength({ min: 3, max: 500 })],
  handleAsync(async (req, res) => {
    validateRequest(req);
    const event = await ownEventQuery(req).first("id");
    if (!event) return res.status(404).json({ error: "Event not found" });
    try {
      const result = await manualMarkPaid({ eventId: event.id, adminUserId: req.admin.id, reason: req.body.reason });
      return successResponse(res, result);
    } catch (err) {
      if (err instanceof GalleryUnlockError) return res.status(err.status).json({ error: err.message, code: err.code });
      throw err;
    }
  })
);

// Photographer's own Daraja credentials (encrypted at rest). Never returned.
router.get(
  "/mpesa/credentials",
  requirePermission("events.edit"),
  handleAsync(async (req, res) => {
    const row = await db("photographer_mpesa_credentials").where({ admin_user_id: req.admin.id }).first();
    return successResponse(res, {
      configured: !!row,
      credentials: row ? {
        shortcode: row.shortcode,
        party_b: row.party_b,
        account_reference: row.account_reference,
        transaction_desc: row.transaction_desc,
        transaction_type: row.transaction_type,
        mode: row.mode,
        enabled: !!row.enabled,
        updated_at: row.updated_at,
      } : null,
    });
  })
);

router.put(
  "/mpesa/credentials",
  requirePermission("events.edit"),
  [
    body("shortcode").isString().trim().isLength({ min: 5, max: 20 }),
    body("party_b").optional({ nullable: true }).isString().trim().isLength({ min: 5, max: 20 }),
    body("account_reference").optional({ nullable: true }).isString().trim().isLength({ min: 1, max: 12 }),
    body("transaction_desc").optional({ nullable: true }).isString().trim().isLength({ min: 1, max: 13 }),
    body("transaction_type").optional().isIn(["CustomerBuyGoodsOnline", "CustomerPayBillOnline"]),
    body("mode").optional().isIn(["sandbox", "live"]),
    body("enabled").optional().isBoolean(),
    body("consumer_key").isString().trim().isLength({ min: 5 }),
    body("consumer_secret").isString().trim().isLength({ min: 5 }),
    body("passkey").isString().trim().isLength({ min: 5 }),
  ],
  handleAsync(async (req, res) => {
    validateRequest(req);
    const row = {
      admin_user_id: req.admin.id,
      shortcode: String(req.body.shortcode).trim(),
      party_b: req.body.party_b ? String(req.body.party_b).trim() : String(req.body.shortcode).trim(),
      account_reference: req.body.account_reference ? String(req.body.account_reference).trim().slice(0, 12) : "PicPeak",
      transaction_desc: req.body.transaction_desc ? String(req.body.transaction_desc).trim().slice(0, 13) : "Gallery unlock",
      transaction_type: req.body.transaction_type || "CustomerBuyGoodsOnline",
      consumer_key_enc: encSecret(req.body.consumer_key),
      consumer_secret_enc: encSecret(req.body.consumer_secret),
      passkey_enc: encSecret(req.body.passkey),
      mode: req.body.mode || "sandbox",
      enabled: req.body.enabled === undefined ? true : !!req.body.enabled,
      updated_at: new Date(),
    };
    const existing = await db("photographer_mpesa_credentials").where({ admin_user_id: req.admin.id }).first();
    if (existing) {
      await db("photographer_mpesa_credentials").where({ admin_user_id: req.admin.id }).update(row);
    } else {
      await db("photographer_mpesa_credentials").insert({ ...row, created_at: new Date() });
    }
    return successResponse(res, { ok: true, configured: true, mode: row.mode, shortcode: row.shortcode });
  })
);

module.exports = router;
