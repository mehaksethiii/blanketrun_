// Owner: M2.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HeartHandshake } from 'lucide-react';
import { PageHeader } from '../../components/PlannedPage';
import ErrorState from '../../components/ErrorState';
import { Badge, Button, Card, EmptyState, Table } from '../../components/ui';
import { donationsApi } from '../../api/donations';
import useAsync from '../../lib/useAsync';
import { fmtDate, itemsSummary, sumItems } from '../../lib/constants';
import Pager from '../../components/Pager';

export default function MyDonations() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAsync(() => donationsApi.list({ page, limit: 20 }), [page]);

  const columns = [
    { key: 'createdAt', header: 'Submitted', render: (d) => fmtDate(d.createdAt) },
    { key: 'items', header: 'Offered', render: (d) => <span className="whitespace-normal">{itemsSummary(d.items)}</span> },
    { key: 'accepted', header: 'Accepted', render: (d) => (d.status === 'VERIFIED' ? sumItems(d.acceptedItems) : '-') },
    { key: 'status', header: 'Status', render: (d) => <Badge status={d.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Past donations" subtitle="Warehouse donations made earlier. Tap one to see where it went. New donations go straight to an NGO." action={<Link to="/donor/ngos"><Button icon={HeartHandshake}>Donate to an NGO</Button></Link>} />
      <Card bodyClassName="p-0">
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <>
            <Table columns={columns} rows={data?.data || []} loading={loading} onRowClick={(d) => navigate(`/donor/donations/${d._id}`)} empty={<EmptyState icon={HeartHandshake} title="No donations yet" />} />
            <Pager meta={data?.meta} onPage={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
