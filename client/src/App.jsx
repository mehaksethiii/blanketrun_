// Route table for every page (fixed in Phase 1). Owners replace page FILES, not this file.
import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './routes/ProtectedRoute';
import PublicLayout from './layouts/PublicLayout';
import DashboardLayout from './layouts/DashboardLayout';

import Home from './pages/public/Home';
import Login from './pages/public/Login';
import Register from './pages/public/Register';
import Transparency from './pages/public/Transparency';
import Certificate from './pages/public/Certificate';
import NotFound from './pages/public/NotFound';
import Profile from './pages/shared/Profile';

import DonorDashboard from './pages/donor/DonorDashboard';
import MyDonations from './pages/donor/MyDonations';
import DonationTimeline from './pages/donor/DonationTimeline';
import FindNgos from './pages/donor/FindNgos';
import NgoProfile from './pages/donor/NgoProfile';
import MakeOffer from './pages/donor/MakeOffer';
import MyOffers from './pages/donor/MyOffers';

import ShelterDashboard from './pages/shelter/ShelterDashboard';
import ShelterProfile from './pages/shelter/ShelterProfile';
import ShelterNeeds from './pages/shelter/ShelterNeeds';
import IncomingBundles from './pages/shelter/IncomingBundles';
import ShelterOffers from './pages/shelter/ShelterOffers';
import ShelterDistributions from './pages/shelter/ShelterDistributions';
import ShelterInsights from './pages/shelter/ShelterInsights';
import ShelterHistory from './pages/shelter/ShelterHistory';

import VolunteerDashboard from './pages/volunteer/VolunteerDashboard';
import OpenTasks from './pages/volunteer/OpenTasks';
import MyTasks from './pages/volunteer/MyTasks';
import ScanPickup from './pages/volunteer/ScanPickup';
import OfferPickups from './pages/volunteer/OfferPickups';
import ConfirmDelivery from './pages/volunteer/ConfirmDelivery';
import VolunteerHistory from './pages/volunteer/VolunteerHistory';

import AdminOverview from './pages/admin/AdminOverview';
import DonationsQueue from './pages/admin/DonationsQueue';
import InventoryPage from './pages/admin/InventoryPage';
import SheltersPage from './pages/admin/SheltersPage';
import NeedsPage from './pages/admin/NeedsPage';
import AllocationPage from './pages/admin/AllocationPage';
import BundlesPage from './pages/admin/BundlesPage';
import MapPage from './pages/admin/MapPage';
import UsersPage from './pages/admin/UsersPage';
import TrustPage from './pages/admin/TrustPage';

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="transparency" element={<Transparency />} />
        <Route path="certificates" element={<Certificate />} />
        <Route path="certificates/:no" element={<Certificate />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="profile" element={<Profile />} />
        </Route>
      </Route>

      <Route path="donor" element={<ProtectedRoute roles={['DONOR']} />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<DonorDashboard />} />
          {/* Donations now go straight to an NGO (no admin step); the old warehouse form is retired. */}
          <Route path="donate" element={<Navigate to="/donor/ngos" replace />} />
          <Route path="donations" element={<MyDonations />} />
          <Route path="donations/:id" element={<DonationTimeline />} />
          <Route path="ngos" element={<FindNgos />} />
          <Route path="ngos/:id" element={<NgoProfile />} />
          <Route path="ngos/:id/offer/:needId" element={<MakeOffer />} />
          <Route path="offers" element={<MyOffers />} />
        </Route>
      </Route>

      <Route path="shelter" element={<ProtectedRoute roles={['SHELTER']} />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<ShelterDashboard />} />
          <Route path="profile" element={<ShelterProfile />} />
          <Route path="needs" element={<ShelterNeeds />} />
          <Route path="bundles" element={<IncomingBundles />} />
          <Route path="offers" element={<ShelterOffers />} />
          <Route path="distributions" element={<ShelterDistributions />} />
          <Route path="insights" element={<ShelterInsights />} />
          <Route path="history" element={<ShelterHistory />} />
        </Route>
      </Route>

      <Route path="volunteer" element={<ProtectedRoute roles={['VOLUNTEER']} />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<VolunteerDashboard />} />
          <Route path="tasks" element={<OpenTasks />} />
          <Route path="my-tasks" element={<MyTasks />} />
          <Route path="scan" element={<ScanPickup />} />
          <Route path="pickups" element={<OfferPickups />} />
          <Route path="confirm" element={<ConfirmDelivery />} />
          <Route path="history" element={<VolunteerHistory />} />
        </Route>
      </Route>

      <Route path="admin" element={<ProtectedRoute roles={['ADMIN']} />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<AdminOverview />} />
          <Route path="donations" element={<DonationsQueue />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="shelters" element={<SheltersPage />} />
          <Route path="needs" element={<NeedsPage />} />
          <Route path="allocation" element={<AllocationPage />} />
          <Route path="bundles" element={<BundlesPage />} />
          <Route path="map" element={<MapPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="trust" element={<TrustPage />} />
        </Route>
      </Route>

      <Route path="home" element={<Navigate to="/" replace />} />
      <Route element={<PublicLayout />}>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
