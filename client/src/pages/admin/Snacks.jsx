import { useState } from 'react';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import Diet from '../../components/bookings/Diet.jsx';
import Button from '../../components/ui/Button.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Select from '../../components/ui/Select.jsx';
import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { rupees, toCsv } from '../../lib/csv.js';
import { saveFile } from '../../lib/download.js';
import { formatPrice, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';

// The values are what the server gets, as text.
const diets = [
  ['null', 'Not stated'],
  ['true', 'Vegetarian'],
  ['false', 'Not vegetarian'],
];

// The server lists them by name, and equal ones stay in that order.
const sorts = [
  ['name', 'Name A to Z'],
  ['sold', 'Most sold first'],
  ['income', 'Highest income first'],
];

function download(snacks) {
  const header = ['Name', 'Price (INR)', 'Food mark', 'Allergens', 'On the menu', 'Sold', 'Income (INR)'];
  const rows = snacks.map((snack) => [snack.name, rupees(snack.price), diets.find(([value]) => value === String(snack.vegetarian ?? null))[1], snack.allergens ?? '', snack.isActive ? 'Yes' : 'No', snack.sold, rupees(snack.income)]);
  saveFile(`snacks-${indianDate(new Date())}.csv`, 'text/csv', toCsv([header, ...rows]));
}

function SnackForm({ snack, onSaved }) {
  const { busy, error, submit } = useSubmit();

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { name: data.get('name'), price: Math.round(Number(data.get('price')) * 100), vegetarian: JSON.parse(data.get('vegetarian')), allergens: data.get('allergens') || null, isActive: data.has('isActive') };
    const saved = await submit(() => (snack.id ? api.patch(`/admin/snacks/${snack.id}`, values) : api.post('/admin/snacks', values)));
    if (saved) onSaved(saved);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label="Name" name="name" required maxLength={60} autoComplete="off" defaultValue={snack.name} hint="Include the size, such as Large popcorn" error={fieldError(error, 'name')} />
      <Input label="Price in rupees" type="number" name="price" required min={1} max={10000} step="0.01" defaultValue={snack.price && snack.price / 100} error={fieldError(error, 'price')} />
      <Select label="Food mark" name="vegetarian" options={diets} defaultValue={String(snack.vegetarian ?? null)} />
      <Input label="Allergens" name="allergens" maxLength={120} autoComplete="off" defaultValue={snack.allergens ?? ''} hint="Such as milk, nuts. Leave empty when they are not known" error={fieldError(error, 'allergens')} />
      <Checkbox label="On the menu" name="isActive" defaultChecked={snack.isActive ?? true} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save snack
      </Button>
    </form>
  );
}

// When something runs out, and when it is back.
function MenuButton({ snack, onChanged }) {
  const { busy, error, submit } = useSubmit();
  const label = snack.isActive ? 'Take off menu' : 'Put on menu';

  async function change() {
    const saved = await submit(() => api.patch(`/admin/snacks/${snack.id}`, { isActive: !snack.isActive }));
    if (saved) onChanged(saved);
  }

  return (
    <>
      <Button variant="secondary" loading={busy} className="whitespace-nowrap" aria-label={`${label}: ${snack.name}`} onClick={change}>
        {label}
      </Button>
      {error && (
        <p role="alert" className="max-w-48 text-sm text-blush">
          {error.message}
        </p>
      )}
    </>
  );
}

export default function Snacks() {
  const snacks = useApi('/admin/snacks');
  const notify = useToast();
  // The snack in the form; an empty one is new.
  const [chosen, setChosen] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [sort, setSort] = useState('name');
  const items = snacks.data?.items ?? [];
  const shown = sort === 'name' ? items : items.toSorted((a, b) => b[sort] - a[sort]);

  function finish(message) {
    setChosen(null);
    notify(message);
    snacks.reload();
  }

  return (
    <AdminPage title="Snacks" actions={<Button onClick={() => setChosen({})}>Add snack</Button>}>
      <p className="mb-6 max-w-prose text-haze">Customers can add these to a booking before they pay. Changes do not affect bookings that already include them. Sold counts paid bookings, without cancelled ones; the income is before promo codes.</p>
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <Select label="Sort by" value={sort} onChange={(event) => setSort(event.target.value)} options={sorts} className="w-full max-w-xs" />
        {shown.length > 0 && (
          <Button variant="secondary" onClick={() => download(shown)}>
            Download as spreadsheet
          </Button>
        )}
      </div>
      <Loaded request={snacks}>
        {() =>
          shown.length === 0 ? (
            <p className="text-haze">There are no snacks yet, so customers are not offered any.</p>
          ) : (
            <Table label="Snacks" columns={['Name', 'Price', 'Food mark', 'On the menu', 'Sold', 'Income', 'Change']}>
              {shown.map((snack) => (
                <tr key={snack.id}>
                  <td className="min-w-40 wrap-anywhere">
                    {snack.name}
                    {snack.allergens && <span className="block text-sm text-haze">Allergens: {snack.allergens}</span>}
                  </td>
                  <td>{formatPrice(snack.price)}</td>
                  <td>{snack.vegetarian == null ? 'Not stated' : <Diet vegetarian={snack.vegetarian} />}</td>
                  <td>{snack.isActive ? 'Yes' : 'No'}</td>
                  <td>{snack.sold}</td>
                  <td>{formatPrice(snack.income)}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <MenuButton snack={snack} onChanged={({ name, isActive }) => finish(isActive ? `${name} is on the menu again.` : `${name} is off the menu.`)} />
                      <Button variant="secondary" aria-label={`Edit ${snack.name}`} onClick={() => setChosen(snack)}>
                        Edit
                      </Button>
                      {snack.sold === 0 && (
                        <Button variant="secondary" aria-label={`Delete ${snack.name}`} onClick={() => setDeleting(snack)}>
                          Delete
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          )
        }
      </Loaded>
      <Modal open={Boolean(chosen)} title={chosen?.id ? 'Edit snack' : 'Add snack'} onClose={() => setChosen(null)}>
        {chosen && <SnackForm snack={chosen} onSaved={({ name }) => finish(`${name} was saved.`)} />}
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.name}?`}
        message="It disappears from this list and from the menu."
        confirmLabel="Delete snack"
        send={() => api.delete(`/admin/snacks/${deleting.id}`)}
        onClose={() => setDeleting(null)}
        onDone={() => finish(`${deleting.name} was deleted.`)}
      />
    </AdminPage>
  );
}
