'use strict';
// Public interface of the shelters module (owner: M1).
const router = require('./shelters.routes');
const service = require('./shelters.service');
const records = require('./records.service');
require('./distribution.model');
require('./document.model');

module.exports = {
  router,
  /** (shelterId) => shelter doc | throws 404 */
  getShelterById: service.getById,
  /** ({ verifiedOnly, excludeDeclined, ids }) => lean shelters with location, peopleServed, lastDeliveryAt */
  listShelters: service.listShelters,
  /** (shelterId, category, quantity, { session }) => currentStock += qty, lastDeliveryAt = now */
  recordShelterDelivery: service.recordShelterDelivery,
  /** () => { verified, pending } */
  countByVerified: service.countByVerified,
  /** (shelterId, category, delta, { session }) => stock on hand += delta (negative clamped at 0) */
  adjustStock: records.adjustStock,
  /** (shelterId) => { source: 'NGO_REPORTED', byCategory, latest } */
  distributionSummary: records.distributionSummary,
};
