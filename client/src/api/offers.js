// API client for direct offers and NGO discovery (GiveLoop flow).
import { api, request } from './client';

export const offersApi = {
  create: (body) => request({ method: 'POST', url: '/offers', data: body }).then((r) => r.data),
  list: (params) => request({ method: 'GET', url: '/offers', params }),
  get: (id) => request({ method: 'GET', url: `/offers/${id}` }).then((r) => r.data),
  accept: (id, note) => request({ method: 'POST', url: `/offers/${id}/accept`, data: note ? { note } : {} }).then((r) => r.data),
  reject: (id, reason) => request({ method: 'POST', url: `/offers/${id}/reject`, data: { reason } }).then((r) => r.data),
  cancel: (id, reason) => request({ method: 'POST', url: `/offers/${id}/cancel`, data: { reason } }).then((r) => r.data),
  // G2: hand-over
  schedule: (id, from, to) => request({ method: 'POST', url: `/offers/${id}/schedule`, data: { from, to } }).then((r) => r.data),
  extend: (id) => request({ method: 'POST', url: `/offers/${id}/extend`, data: {} }).then((r) => r.data),
  collectors: () => request({ method: 'GET', url: '/offers/collectors' }).then((r) => r.data),
  assignCollector: (id, body) => request({ method: 'POST', url: `/offers/${id}/collector`, data: body }).then((r) => r.data),
  newCode: (id) => request({ method: 'POST', url: `/offers/${id}/code`, data: {} }).then((r) => r.data),
  collect: (id, code) => request({ method: 'POST', url: `/offers/${id}/collect`, data: { code } }).then((r) => r.data),
  confirm: (id, receivedQty, note) => request({ method: 'POST', url: `/offers/${id}/confirm`, data: note ? { receivedQty, note } : { receivedQty } }).then((r) => r.data),
  decide: (id, action, reason) => request({ method: 'POST', url: `/offers/${id}/decision`, data: reason ? { action, reason } : { action } }).then((r) => r.data),
  messages: (id) => request({ method: 'GET', url: `/offers/${id}/messages` }).then((r) => r.data),
  sendMessage: (id, text) => request({ method: 'POST', url: `/offers/${id}/messages`, data: { text } }).then((r) => r.data),
  // G3: trust
  review: (id, rating, comment) => request({ method: 'POST', url: `/offers/${id}/review`, data: comment ? { rating, comment } : { rating } }).then((r) => r.data),
  replyReview: (id, text) => request({ method: 'POST', url: `/offers/${id}/review/reply`, data: { text } }).then((r) => r.data),
  reviews: (params) => request({ method: 'GET', url: '/offers/reviews', params }),
  hideReview: (reviewId, reason) => request({ method: 'POST', url: `/offers/reviews/${reviewId}/hide`, data: { reason } }).then((r) => r.data),
  unhideReview: (reviewId) => request({ method: 'POST', url: `/offers/reviews/${reviewId}/unhide`, data: {} }).then((r) => r.data),
  openDispute: (id, reason, description) => request({ method: 'POST', url: `/offers/${id}/disputes`, data: { reason, description } }).then((r) => r.data),
  disputes: (params) => request({ method: 'GET', url: '/offers/disputes', params }),
  resolveDispute: (disputeId, body) => request({ method: 'POST', url: `/offers/disputes/${disputeId}/resolve`, data: body }).then((r) => r.data),
  insights: (shelterId) => request({ method: 'GET', url: '/offers/insights', params: shelterId ? { shelterId } : undefined }).then((r) => r.data),
  /** Photo bytes with the auth header (never a token in the URL). Returns a Blob. */
  photo: (id, photoId) => api.get(`/offers/${id}/photos/${photoId}`, { responseType: 'blob' }).then((r) => r.data),
};

export const discoverApi = {
  settings: () => request({ method: 'GET', url: '/discover/settings' }).then((r) => r.data),
  cities: () => request({ method: 'GET', url: '/discover/cities' }).then((r) => r.data),
  ngos: (params) => request({ method: 'GET', url: '/discover/ngos', params }),
  ngo: (id, origin) => request({ method: 'GET', url: `/discover/ngos/${id}`, params: origin || undefined }).then((r) => r.data),
};

export const certificatesApi = {
  get: (no) => request({ method: 'GET', url: `/public/certificates/${encodeURIComponent(no)}` }).then((r) => r.data),
};
