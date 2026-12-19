'use strict';
const mongoose = require('mongoose');
const { DOCUMENT_KINDS, DOCUMENT_STATUS } = require('../../shared/utils/constants');

/** Verification documents an NGO uploads for admins (never shown to donors). */
const documentSchema = new mongoose.Schema(
  {
    shelterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shelter', required: true, index: true },
    kind: { type: String, enum: DOCUMENT_KINDS, required: true },
    filename: { type: String, trim: true, required: true, maxlength: 120 },
    mime: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
    bytes: { type: Number, required: true },
    // Legacy / fallback: binary stored directly in MongoDB.
    data: { type: Buffer, default: null, select: false },
    // S3 storage: set when the file was successfully uploaded to S3.
    s3Key: { type: String, default: null, select: false },
    status: { type: String, enum: DOCUMENT_STATUS, default: 'PENDING' },
    reviewNote: { type: String, trim: true, maxlength: 300 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

module.exports = mongoose.models.ShelterDocument || mongoose.model('ShelterDocument', documentSchema);
