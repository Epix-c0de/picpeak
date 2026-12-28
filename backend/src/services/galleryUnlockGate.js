"use strict";

function isGalleryUnlockLocked(event) {
  const state = String(event?.unlock_state || "free");
  return state === "unpaid" || state === "pending";
}

function galleryUnlockDenial(event) {
  if (!isGalleryUnlockLocked(event)) return null;
  return { error: "Gallery is locked until payment is completed", code: "GALLERY_LOCKED" };
}

module.exports = { isGalleryUnlockLocked, galleryUnlockDenial };
