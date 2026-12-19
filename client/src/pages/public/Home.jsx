// Owner: M2. Live impact numbers come from /api/public/impact.
import { Link } from 'react-router-dom';
import ImpactNumbers, { useImpact } from '../../components/ImpactNumbers';
import { ArrowRight, Award, Boxes, CalendarClock, ClipboardList, HeartHandshake, KeyRound, MapPin, Scale, Eye, ThermometerSnowflake } from 'lucide-react';

const STEPS = [
  { icon: ClipboardList, title: 'NGOs post needs', text: 'An NGO lists exactly what it needs: 100 jackets, 50 blankets, sizes and condition.' },
  { icon: MapPin, title: 'Find an NGO nearby', text: 'Donors see NGOs near them or in their city, with their open needs, ratings and record.' },
  { icon: HeartHandshake, title: 'Offer items', text: 'Send photos, quantity and condition against one need. The NGO accepts or declines.' },
  { icon: CalendarClock, title: 'Pickup', text: 'Agree a time in the app chat. The NGO sends a volunteer or its own staff to collect.' },
  { icon: KeyRound, title: 'Code at hand-over', text: 'You share a one-time code only after handing the items over.' },
  { icon: Award, title: 'Certificate', text: 'The NGO confirms what arrived and you get a certificate anyone can check.' },
];

const PILLARS = [
  { icon: Scale, title: 'Explainable priority', text: 'Every allocation shows why: shortage, scale, urgency and days since the last delivery.' },
  { icon: Boxes, title: 'No double-claims', text: 'Stock and bundles are reserved atomically, so nothing is promised twice.' },
  { icon: ThermometerSnowflake, title: 'Cold-wave aware', text: 'Real 3-day forecasts raise priority for shelters facing freezing nights.' },
  { icon: Eye, title: 'Donor transparency', text: 'Donors see exactly which shelter received their items, step by step.' },
];

export default function Home() {
  const { data: impact } = useImpact();
  return (
    <>
      <section className="bg-navy-900 text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-ice-300">Every Blanket Counts. Every Need Matters.</p>
            <h1 className="mt-3 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              Winter donations that reach the shelters that need them most.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ice-200/90">
              Find an NGO near you, offer what it actually needs, and follow it to a code-verified hand-over
              and a certificate once the NGO confirms what arrived.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register?role=DONOR" className="inline-flex items-center gap-2 rounded-lg bg-ember-500 px-5 py-3 font-medium text-white hover:bg-ember-600">
                Continue as Donor <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link to="/register?role=SHELTER" className="rounded-lg border border-white/20 px-5 py-3 font-medium text-white hover:bg-white/10">
                Continue as NGO / shelter
              </Link>
              <Link to="/register?role=VOLUNTEER" className="rounded-lg px-5 py-3 font-medium text-ice-200 hover:text-white">
                Volunteer to deliver
              </Link>
            </div>
          </div>
          <div className="rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
            <p className="text-sm font-semibold text-ice-300">The problem</p>
            <ul className="mt-4 space-y-3 text-ice-100">
              <li>• Donations are scattered and not tracked.</li>
              <li>• Shelters’ real needs are unknown, so some get too much and others nothing.</li>
              <li>• Pickups get missed and nobody records what actually arrived.</li>
              <li>• Donors never learn where their items went.</li>
            </ul>
          </div>
        </div>
      </section>

      {impact && (
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
            <p className="mb-5 text-sm font-semibold uppercase tracking-wider text-ember-600">Live impact</p>
            <ImpactNumbers impact={impact} />
            <p className="mt-5 text-xs text-slate-500">
              Counted only when a shelter confirms delivery with its one-time code. <Link to="/transparency" className="text-ember-600 hover:underline">How we decide who gets what</Link>
            </p>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-2xl font-semibold text-navy-900">How it works</h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <li key={s.title} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ice-100 text-navy-800"><Icon className="h-5 w-5" aria-hidden /></span>
                  <span className="text-xs font-semibold text-slate-400">STEP {i + 1}</span>
                </div>
                <h3 className="mt-3 font-semibold text-navy-900">{s.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{s.text}</p>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="bg-ice-50">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          {PILLARS.map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title}>
                <Icon className="h-6 w-6 text-ember-600" aria-hidden />
                <h3 className="mt-3 font-semibold text-navy-900">{p.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{p.text}</p>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
