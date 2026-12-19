'use strict';
const mongoose = require('mongoose');
const { hideFields } = require('../../shared/utils/schemas');

// Item photos for an offer. Stored in S3 when configured; falls back to MongoDB
// buffer otherwise. The `data` field is kept for backward-compatibility with
// any existing MongoDB-stored photos; `s3Key` is set only for S3-stored photos.
const offerPhotoSchema = new mongoose.Schema(
  {
    offerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', required: true, index: true },
    mime: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    // Legacy / fallback: binary stored directly in MongoDB.
    data: { type: Buffer, default: null, select: false },
    bytes: { type: Number, required: true, max: 800 * 1024 },
    // S3 storage: set when the file was successfully uploaded to S3.
    s3Key: { type: String, default: null, select: false },
  },
  { timestamps: true },
);
hideFields(offerPhotoSchema, ['data']);

module.exports = mongoose.models.OfferPhoto || mongoose.model('OfferPhoto', offerPhotoSchema);
