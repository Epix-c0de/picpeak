"use strict";

const express = require("express");
const rateLimit = require("express-rate-limit");
const { body, param } = require("express-validator");
const { handleAsync, validateRequest, successResponse } = require("../utils/routeHelpers");
const { rateLimitKey } = require("../utils/rateLimitKey");
const { noStoreCache } = require("../middleware/noStoreCache");
const { getPublicStatus, initiateUnlock, applyCallback, GalleryUnlockError } = require("../services/galleryUnlockService");

const router = express.Router();

const statusLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: rateLimitKey, standardHeaders: true, legacyHeaders: false });
const initiateLimiter = rateLimit({ windowMs: 60 * 1000, max: 10, keyGenerator: rateLimitKey, standardHeaders: true, legacyHeaders: false });
const callbackLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: rateLimitKey, standardHeaders: true, legacyHeaders: false });

router.use(noStoreCache);

function publicBaseUrl(req) {
  const env = process.env.BACKEND_PUBLIC_URL || process.env.PUBLIC_BACKEND_URL;
  if (env) return env.replace(/\/$/, "");
  const proto = req.get("x-forwarded-proto") || req.protocol || "https";
  const host = req.get("x-forwarded-host") || req.get("host");
  return `${proto}://${host}`;
}

router.get(
  "/:slug/unlock/status",
  statusLimiter,
  [param("slug").isString().isLength({ min: 1, max: 255 })],
  handleAsync(async (req, res) => {
    validateRequest(req);
    const status = await getPublicStatus(req.params.slug);
    return successResponse(res, status);
  })
);

router.post(
  "/:slug/unlock",
  initiateLimiter,
  [
    param("slug").isString().isLength({ min: 1, max: 255 }),
    body("phone").isString().isLength({ min: 9, max: 20 }),
  ],
  handleAsync(async (req, res) => {
    validateRequest(req);
    try {
      const result = await initiateUnlock({
        slug: req.params.slug,
        phone: req.body.phone,
        callbackBaseUrl: publicBaseUrl(req),
      });
      return successResponse(res, result);
    } catch (err) {
      if (err instanceof GalleryUnlockError) {
        return res.status(err.status || 400).json({ error: err.message, code: err.code });
      }
      throw err;
    }
  })
);

// Daraja callback (untrusted). Always 200 to avoid pointless retries hiding state; verification happens server-side.
router.post(
  "/:slug/unlock/callback",
  callbackLimiter,
  [param("slug").isString().isLength({ min: 1, max: 255 })],
  async (req, res) => {
    try {
      await applyCallback({ slug: req.params.slug, body: req.body });
    } catch (err) {
      // Log but still ACK; we will reconcile via STK query.
      const logger = require("../utils/logger");
      logger.warn("M-Pesa unlock callback handling error", { slug: req.params.slug, error: err.message });
    }
    res.json({ ResultCode: 0, ResultDesc: "Accepted" });
  }
);

module.exports = router;
