import { useState } from 'react';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { formatReleaseDate, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';

function PromoForm({ onSaved }) {
  const { busy, error, submit } = useSubmit();
  const field = (name) => ({ name, error: fieldError(error, name) });

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { code: data.get('code'), percentOff: Number(data.get('percentOff')), lastDay: data.get('lastDay') || null, maxUses: Number(data.get('maxUses')) || null };
    const promo = await submit(() => api.post('/admin/promos', values));
    if (promo) onSaved(`${promo.code} was added.`);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label="Code" required minLength={3} maxLength={20} autoComplete="off" hint="Letters and numbers, such as DIWALI20" {...field('code')} />
      <Input label="Percent off" type="number" required min={1} max={90} {...field('percentOff')} />
      <Input label="Last day" type="date" min={indianDate(new Date())} hint="Leave empty for no end" {...field('lastDay')} />
      <Input label="Number of bookings" type="number" min={1} hint="Leave empty for no limit" {...field('maxUses')} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save code
      </Button>
    </form>
  );
}

function stateOf({ isActive, lastDay, maxUses, uses }) {
  if (!isActive) return 'Off';
  if (lastDay && lastDay < indianDate(new Date())) return 'Ended';
  return maxUses && uses >= maxUses ? 'Used up' : 'Active';
}

export default function Promos() {
  const promos = useApi('/admin/promos');
  const notify = useToast();
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState(null);

  function finish(message) {
    setAdding(false);
    notify(message);
    promos.reload();
  }

  return (
    <AdminPage title="Promo codes" actions={<Button onClick={() => setAdding(true)}>Add code</Button>}>
      <Loaded request={promos}>
        {({ items }) =>
          items.length === 0 ? (
            <p className="text-haze">There are no promo codes yet.</p>
          ) : (
            <Table label="Promo codes" columns={['Code', 'Discount', 'Last day', 'Paid bookings', 'State', 'Change']}>
              {items.map((promo) => (
                <tr key={promo.id}>
                  <td className="tracking-wider">{promo.code}</td>
                  <td>{promo.percentOff}%</td>
                  <td className="whitespace-nowrap">{promo.lastDay ? formatReleaseDate(promo.lastDay) : 'No end'}</td>
                  <td>{promo.maxUses ? `${promo.uses} of ${promo.maxUses}` : promo.uses}</td>
                  <td>{stateOf(promo)}</td>
                  <td>
                    <Button variant="secondary" className="whitespace-nowrap" aria-label={`Turn ${promo.isActive ? 'off' : 'on'} ${promo.code}`} onClick={() => setChosen(promo)}>
                      Turn {promo.isActive ? 'off' : 'on'}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          )
        }
      </Loaded>
      <Modal open={adding} title="Add promo code" onClose={() => setAdding(false)}>
        <PromoForm onSaved={finish} />
      </Modal>
      <ConfirmDialog
        open={Boolean(chosen)}
        title={`Turn ${chosen?.isActive ? 'off' : 'on'} ${chosen?.code}?`}
        message={chosen?.isActive ? 'Nobody can use it any more. Bookings that already have the discount keep it.' : 'Customers can use it again.'}
        confirmLabel={chosen?.isActive ? 'Turn off' : 'Turn on'}
        send={() => api.patch(`/admin/promos/${chosen.id}`, { isActive: !chosen.isActive })}
        onClose={() => setChosen(null)}
        onDone={(promo) => finish(`${promo.code} is ${promo.isActive ? 'on' : 'off'}.`)}
      />
    </AdminPage>
  );
}
