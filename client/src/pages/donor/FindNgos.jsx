// Donor: find NGOs/shelters near you (browser location) or by city,
// and see which of their requirements are open for direct offers.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Crosshair, MapPin, Search, ShieldCheck } from 'lucide-react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { PageHeader } from '../../components/PlannedPage';
import ErrorState from '../../components/ErrorState';
import { Badge, Button, Card, EmptyState, Select, Spinner, cn } from '../../components/ui';
import { discoverApi } from '../../api/offers';
import useAsync from '../../lib/useAsync';
import Stars from '../../components/offers/Stars';
import {
  AVAILABILITY_LABEL, CATEGORY_LABEL, CATEGORY_OPTIONS, CONDITION_OPTIONS, DEFAULT_MAP_CENTER, RADIUS_OPTIONS,
} from '../../lib/constants';

const ORIGIN_KEY = 'blanketrun.donorOrigin';

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 13);
    else map.fitBounds(points, { padding: [30, 30], maxZoom: 14 });
  }, [map, points]);
  return null;
}

function NgoCard({ ngo, origin, filtered }) {
  const q = origin ? `?lat=${origin.lat}&lng=${origin.lng}` : '';
  const open = ngo.requirements.filter((r) => r.openForOffers);
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link to={`/donor/ngos/${ngo.id}${q}`} className="font-semibold text-navy-900 hover:underline">{ngo.name}</Link>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            {ngo.city || ngo.address}
            {ngo.distanceKm != null && <span> · {ngo.distanceKm} km away (straight line)</span>}
          </p>
          {ngo.rating?.count > 0 && <div className="mt-1"><Stars value={ngo.rating.average} count={ngo.rating.count} size="h-3.5 w-3.5" /></div>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ngo.verified ? (
            <Badge tone="success"><ShieldCheck className="mr-1 h-3 w-3" aria-hidden />Verified</Badge>
          ) : (
            <Badge tone="neutral">Not verified yet</Badge>
          )}
          <Badge status={ngo.donationAvailability}>{AVAILABILITY_LABEL[ngo.donationAvailability]}</Badge>
        </div>
      </div>
      {ngo.availabilityNote && ngo.donationAvailability !== 'ACCEPTING' && <p className="mt-2 text-xs text-amber-700">{ngo.availabilityNote}</p>}
      {open.length ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {open.map((r) => (
            <li key={r.id} className="rounded-lg bg-ice-50 px-2.5 py-1 text-xs text-navy-800">
              {CATEGORY_LABEL[r.category]}: <strong>{r.remaining}</strong> {r.unit} still needed
              {['HIGH', 'CRITICAL'].includes(r.urgency) && <span className="ml-1 font-semibold text-ember-600">{r.urgency.toLowerCase()}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-slate-500">No requirements open for direct offers right now.</p>
      )}
      <div className="mt-3 flex items-center justify-between">
        {filtered && ngo.matchingRequirements > 0 ? <span className="text-xs font-medium text-emerald-700">Matches your item</span> : <span />}
        <Link to={`/donor/ngos/${ngo.id}${q}`}><Button size="sm" variant="outline">View NGO</Button></Link>
      </div>
    </li>
  );
}

export default function FindNgos() {
  const [origin, setOrigin] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(ORIGIN_KEY)) || null; } catch { return null; }
  });
  const [mode, setMode] = useState(origin ? 'near' : 'city');
  const [radiusKm, setRadiusKm] = useState('10');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState('');
  const [condition, setCondition] = useState('');
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');

  const cities = useAsync(() => discoverApi.cities(), []);

  const params = useMemo(() => {
    const p = {};
    if (mode === 'near' && origin) Object.assign(p, { lat: origin.lat, lng: origin.lng, radiusKm });
    if (mode === 'city' && city) p.city = city;
    if (category) p.category = category;
    if (condition) p.condition = condition;
    return p;
  }, [mode, origin, radiusKm, city, category, condition]);

  const ready = (mode === 'near' && origin) || mode === 'city';
  const { data, error, loading, reload } = useAsync(() => (ready ? discoverApi.ngos(params) : Promise.resolve(null)), [JSON.stringify(params), ready]);

  const locate = () => {
    if (!navigator.geolocation) {
      setLocError('This browser cannot share location. Choose a city instead.');
      setMode('city');
      return;
    }
    setLocating(true);
    setLocError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const o = { lat: Number(pos.coords.latitude.toFixed(5)), lng: Number(pos.coords.longitude.toFixed(5)) };
        sessionStorage.setItem(ORIGIN_KEY, JSON.stringify(o));
        setOrigin(o);
        setMode('near');
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocError(err.code === 1 ? 'Location permission was denied. Choose a city instead.' : 'Could not get your location. Choose a city instead.');
        setMode('city');
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
    );
  };

  const items = useMemo(() => data?.data || [], [data]);
  const points = useMemo(() => {
    const pts = items.map((n) => [n.location.lat, n.location.lng]);
    if (mode === 'near' && origin) pts.push([origin.lat, origin.lng]);
    return pts;
  }, [items, mode, origin]);

  return (
    <div className="space-y-6">
      <PageHeader title="Find NGOs near you" subtitle="Give directly to an NGO or shelter against what it actually needs. The NGO accepts your offer and arranges pickup." />

      <Card>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Search by">
            {[{ v: 'near', l: 'Near me' }, { v: 'city', l: 'By city' }].map((t) => (
              <button key={t.v} type="button" role="tab" aria-selected={mode === t.v} onClick={() => (t.v === 'near' && !origin ? locate() : setMode(t.v))} className={cn('rounded-full px-4 py-1.5 text-sm font-medium', mode === t.v ? 'bg-navy-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50')}>
                {t.l}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {mode === 'near' ? (
              <div className="space-y-1.5">
                <Select label="Distance" options={RADIUS_OPTIONS} value={radiusKm} onChange={(e) => setRadiusKm(e.target.value)} disabled={!origin} />
                <button type="button" onClick={locate} className="inline-flex items-center gap-1 text-xs text-ember-600 hover:underline">
                  <Crosshair className="h-3.5 w-3.5" aria-hidden />{locating ? 'Getting location…' : origin ? 'Update my location' : 'Use my location'}
                </button>
              </div>
            ) : (
              <Select label="City" placeholder="All cities" options={(cities.data || []).map((c) => ({ value: c, label: c }))} value={city} onChange={(e) => setCity(e.target.value)} />
            )}
            <Select label="What are you giving?" placeholder="Any item" options={CATEGORY_OPTIONS} value={category} onChange={(e) => setCategory(e.target.value)} />
            <Select label="Condition" placeholder="Any condition" options={CONDITION_OPTIONS} value={condition} onChange={(e) => setCondition(e.target.value)} />
          </div>
          {locError && <p className="text-sm text-amber-700" role="alert">{locError}</p>}
          {mode === 'near' && origin && <p className="text-xs text-slate-500">Your location is used only for this search and is not saved to your account.</p>}
        </div>
      </Card>

      {!ready ? (
        <Card><EmptyState icon={Crosshair} title="Share your location or pick a city" action={<Button icon={Crosshair} onClick={locate} loading={locating}>Use my location</Button>} /></Card>
      ) : error ? (
        <Card><ErrorState error={error} onRetry={reload} /></Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm text-slate-600">
              {loading ? <Spinner /> : <Search className="h-4 w-4" aria-hidden />}
              {loading ? 'Searching…' : `${items.length} NGO${items.length === 1 ? '' : 's'} found`}
              {!loading && data?.meta?.outsideScope > 0 && mode === 'near' && <span className="text-slate-400">({data.meta.outsideScope} more outside {radiusKm} km)</span>}
            </p>
            {!loading && items.length === 0 ? (
              <Card><EmptyState icon={Building2} title="No NGOs here yet" message={mode === 'near' ? 'Try a larger distance or search by city.' : 'Try another city.'} /></Card>
            ) : (
              <ul className="space-y-3">{items.map((n) => <NgoCard key={n.id} ngo={n} origin={mode === 'near' ? origin : null} filtered={Boolean(category || condition)} />)}</ul>
            )}
          </div>
          <div className="h-80 overflow-hidden rounded-xl ring-1 ring-slate-200 lg:sticky lg:top-4 lg:h-[520px]">
            <MapContainer center={[DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng]} zoom={11} className="h-full w-full">
              <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <FitBounds points={points} />
              {mode === 'near' && origin && (
                <CircleMarker center={[origin.lat, origin.lng]} radius={8} pathOptions={{ color: '#fff', weight: 2, fillColor: '#0284c7', fillOpacity: 1 }}>
                  <Popup>You (approximate)</Popup>
                </CircleMarker>
              )}
              {items.map((n) => (
                <CircleMarker key={n.id} center={[n.location.lat, n.location.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: n.donationAvailability === 'ACCEPTING' ? '#f97316' : '#94a3b8', fillOpacity: 1 }}>
                  <Popup>
                    <strong>{n.name}</strong>
                    <br />
                    {n.openRequirements} open requirement{n.openRequirements === 1 ? '' : 's'}
                    {n.distanceKm != null && <><br />{n.distanceKm} km</>}
                  </Popup>
                </CircleMarker>
              ))}
            </MapContainer>
          </div>
        </div>
      )}
    </div>
  );
}
