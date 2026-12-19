// Whether donors can only find admin-verified NGOs (server env NGO_VERIFICATION_REQUIRED).
import useAsync from './useAsync';
import { discoverApi } from '../api/offers';

export default function useDiscoverSettings() {
  const { data } = useAsync(() => discoverApi.settings(), []);
  return data || null; // null while loading: callers show nothing rather than guess
}

/** One sentence for an NGO about its own visibility to donors, or null if verified. */
export function visibilityText(shelter, settings) {
  if (!shelter || shelter.verified || !settings) return null;
  if (shelter.verificationRejectedReason) return `Verification was declined: ${shelter.verificationRejectedReason}. Donors cannot find you until an admin verifies you. Update your details and documents.`;
  if (settings.ngoVerificationRequired) return 'Donors can find you and send offers only after an admin verifies your organisation.';
  return 'Not verified yet. Donors can already find you and send offers; your profile shows "Not verified yet" until an admin reviews your documents. Warehouse allocation still waits for verification.';
}
