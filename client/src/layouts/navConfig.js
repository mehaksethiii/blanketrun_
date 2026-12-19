// Sidebar links per role. Fixed in Phase 1; extended for direct offers to NGOs (GiveLoop G1).
import {
  LayoutDashboard, HeartHandshake, ListChecks, Package, Warehouse, Building2, ClipboardList,
  Scale, Boxes, Map, Users, Home, Truck, History, QrCode, KeyRound, UserCircle, ClipboardCheck, Search, HandHeart, Inbox, PackageOpen, HandHelping, BarChart3, ShieldAlert,
} from 'lucide-react';

export const NAV = {
  DONOR: [
    { to: '/donor', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/donor/ngos', label: 'Donate (find NGOs)', icon: Search },
    { to: '/donor/offers', label: 'My offers', icon: HandHeart },
    { to: '/donor/donations', label: 'Past donations', icon: ListChecks },
  ],
  SHELTER: [
    { to: '/shelter', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/shelter/needs', label: 'Needs', icon: ClipboardList },
    { to: '/shelter/bundles', label: 'Incoming bundles', icon: Package },
    { to: '/shelter/offers', label: 'Donation offers', icon: Inbox },
    { to: '/shelter/distributions', label: 'Distributions', icon: HandHelping },
    { to: '/shelter/insights', label: 'Insights', icon: BarChart3 },
    { to: '/shelter/history', label: 'History', icon: History },
    { to: '/shelter/profile', label: 'Shelter profile', icon: Home },
  ],
  VOLUNTEER: [
    { to: '/volunteer', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/volunteer/tasks', label: 'Open tasks', icon: ClipboardCheck },
    { to: '/volunteer/my-tasks', label: 'My tasks', icon: Truck },
    { to: '/volunteer/pickups', label: 'NGO pickups', icon: PackageOpen },
    { to: '/volunteer/scan', label: 'Scan pickup', icon: QrCode },
    { to: '/volunteer/confirm', label: 'Confirm delivery', icon: KeyRound },
    { to: '/volunteer/history', label: 'History', icon: History },
  ],
  ADMIN: [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/admin/donations', label: 'Donations', icon: HeartHandshake },
    { to: '/admin/inventory', label: 'Inventory', icon: Warehouse },
    { to: '/admin/shelters', label: 'Shelters', icon: Building2 },
    { to: '/admin/needs', label: 'Needs', icon: ClipboardList },
    { to: '/admin/allocation', label: 'Allocation', icon: Scale },
    { to: '/admin/bundles', label: 'Bundles', icon: Boxes },
    { to: '/admin/map', label: 'Map', icon: Map },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/trust', label: 'Trust & safety', icon: ShieldAlert },
  ],
};

export const PROFILE_LINK = { to: '/profile', label: 'My profile', icon: UserCircle };

export const ROLE_LABEL = { DONOR: 'Donor', SHELTER: 'Shelter', VOLUNTEER: 'Volunteer', ADMIN: 'Admin' };
