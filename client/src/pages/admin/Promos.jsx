import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import ShareButton from '../../components/movies/ShareButton.jsx';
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
import { formatPrice, formatReleaseDate, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';

// No 0, O, 1 or I, because people type codes from paper.
const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (number) => letters[number % letters.length]).join('');

// Begins with the discount and conditions of `like`, but never its code or dates.
function PromoForm({ like = {}, onSaved }) {
  const { busy, error, submit } = useSubmit();
  const field = (name) => ({ name, error: fieldError(error, name) });

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { code: data.get('code'), percentOff: Number(data.get('percentOff')), firstDay: data.get('firstDay') || null, lastDay: data.get('lastDay') || null, maxUses: Number(data.get('maxUses')) || null, minSpend: Math.round(Number(data.get('minSpend')) * 100) || null, firstBooking: data.has('firstBooking'), isPublic: data.has('isPublic') };
    const promo = await submit(() => api.post('/admin/promos', values));
    if (promo) onSaved(`${promo.code} was added.`);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label="Code" required minLength={3} maxLength={20} autoComplete="off" hint="Letters and numbers, such as DIWALI20" {...field('code')} />
      <Button
        variant="secondary"
        onClick={(event) => {
          const { code } = event.currentTarget.form.elements;
          code.value = makeCode();
          code.focus();
        }}
      >
        Make up a code
      </Button>
      <Input label="Percent off" type="number" required min={1} max={90} defaultValue={like.percentOff} {...field('percentOff')} />
      <Input label="First day" type="date" min={indianDate(new Date())} hint="Leave empty to start at once" {...field('firstDay')} />
      <Input label="Last day" type="date" min={indianDate(new Date())} hint="Leave empty for no end" {...field('lastDay')} />
      <Input label="Number of bookings" type="number" min={1} defaultValue={like.maxUses ?? ''} hint="Leave empty for no limit" {...field('maxUses')} />
      <Input label="Minimum price in rupees" type="number" min={1} max={100000} step="0.01" defaultValue={like.minSpend ? like.minSpend / 100 : ''} hint="What the booking must cost before the discount. Leave empty for any price" {...field('minSpend')} />
      <Checkbox label="Only for a customer's first booking" name="firstBooking" defaultChecked={like.firstBooking} />
      <Checkbox label="Show it to every visitor as an offer" name="isPublic" defaultChecked={like.isPublic} />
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

function LimitsForm({ promo, onSaved }) {
  const { busy, error, submit } = useSubmit();
  const today = indianDate(new Date());

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { lastDay: data.get('lastDay') || null, maxUses: Number(data.get('maxUses')) || null };
    if (await submit(() => api.patch(`/admin/promos/${promo.id}`, values))) onSaved(`The limits of ${promo.code} were changed.`);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <p>Bookings that already have the discount keep it.</p>
      <Input label="Last day" name="lastDay" type="date" min={promo.firstDay > today ? promo.firstDay : today} defaultValue={promo.lastDay ?? ''} hint="Leave empty for no end" error={fieldError(error, 'lastDay')} />
      <Input label="Number of bookings" name="maxUses" type="number" min={1} defaultValue={promo.maxUses ?? ''} hint={`${promo.uses} paid so far. Leave empty for no limit`} error={fieldError(error, 'maxUses')} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save limits
      </Button>
    </form>
  );
}

// Every answer of stateOf.
const states = [['', 'Any state'], ...['Active', 'Starts later', 'Used up', 'Ended', 'Off'].map((state) => [state, state])];

const sorts = [
  ['', 'Newest first'],
  ['revenue', 'Brought in most first'],
  ['uses', 'Most paid bookings first'],
  ['ending', 'Ending first'],
];

// Those without an end follow the others, and those that are over come last.
const endOf = ({ lastDay }) => (!lastDay ? '9998' : lastDay < indianDate(new Date()) ? '9999' : lastDay);

const compare = {
  revenue: (a, b) => b.revenue - a.revenue,
  uses: (a, b) => b.uses - a.uses,
  ending: (a, b) => endOf(a).localeCompare(endOf(b)),
};

function stateOf({ isActive, firstDay, lastDay, maxUses, uses }) {
  if (!isActive) return 'Off';
  const today = indianDate(new Date());
  if (lastDay && lastDay < today) return 'Ended';
  if (firstDay && firstDay > today) return 'Starts later';
  return maxUses && uses >= maxUses ? 'Used up' : 'Active';
}

const usesOf = ({ uses, maxUses }) => (maxUses ? `${uses} of ${maxUses}` : uses);

// For a poster or a message, with everything a customer must know to use it.
function describeOffer({ code, percentOff, lastDay, minSpend, firstBooking }) {
  const conditions = [minSpend && `on bookings of ${formatPrice(minSpend)} or more`, firstBooking && 'on your first booking', lastDay && `until ${formatReleaseDate(lastDay)}`].filter(Boolean);
  return `${percentOff}% off your film tickets with the code ${code}${conditions.map((condition) => `, ${condition}`).join('')}. Book here:`;
}

function download(promos) {
  const header = ['Code', 'Percent off', 'Minimum price (INR)', 'First booking only', 'First day', 'Last day', 'Paid bookings', 'Most bookings', 'Brought in (INR)', 'Discounts (INR)', 'State', 'Shown as an offer'];
  const rows = promos.map((promo) => [
    promo.code,
    promo.percentOff,
    promo.minSpend ? rupees(promo.minSpend) : '',
    promo.firstBooking ? 'Yes' : 'No',
    promo.firstDay ?? '',
    promo.lastDay ?? '',
    promo.uses,
    promo.maxUses ?? '',
    rupees(promo.revenue),
    rupees(promo.discount),
    stateOf(promo),
    promo.isPublic ? 'Yes' : 'No',
  ]);
  saveFile(`promo-codes-${indianDate(new Date())}.csv`, 'text/csv', toCsv([header, ...rows]));
}

// What each button of a code asks, sends and reports.
const changes = {
  use: ({ code, isActive }) =>
    isActive
      ? { label: 'Turn off', values: { isActive: false }, done: `${code} is off.`, message: 'Nobody can use it any more. Bookings that already have the discount keep it.' }
      : { label: 'Turn on', values: { isActive: true }, done: `${code} is on.`, message: 'Customers can use it again.' },
  offer: ({ code, isPublic }) =>
    isPublic
      ? { label: 'Hide', values: { isPublic: false }, done: `${code} is hidden.`, message: 'It is no longer listed as an offer. People who know the code can still use it.' }
      : { label: 'Show', values: { isPublic: true }, done: `${code} is shown as an offer.`, message: 'Every visitor sees it on the home page and before paying, while it works.' },
};

export default function Promos() {
  const promos = useApi('/admin/promos');
  const notify = useToast();
  // The code that a new one begins like; an empty one begins with nothing.
  const [adding, setAdding] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [limiting, setLimiting] = useState(null);
  const [state, setState] = useState('');
  const [text, setText] = useState('');
  const [sort, setSort] = useState('');

  const asked = chosen && { ...changes[chosen.change](chosen.promo), code: chosen.promo.code, id: chosen.promo.id };

  function finish(message) {
    setAdding(null);
    setLimiting(null);
    notify(message);
    promos.reload();
  }

  return (
    <AdminPage title="Promo codes" actions={<Button onClick={() => setAdding({})}>Add code</Button>}>
      <Loaded request={promos}>
        {({ items }) => {
          if (items.length === 0) return <p className="text-haze">There are no promo codes yet.</p>;
          const wanted = items.filter((promo) => promo.code.includes(text.trim().toUpperCase()) && (!state || stateOf(promo) === state));
          const shown = sort ? wanted.toSorted(compare[sort]) : wanted;
          return (
            <>
              <div className="mb-6 flex flex-wrap items-end gap-4">
                <Input label="Find a code" type="search" maxLength={20} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} className="w-full max-w-xs sm:w-56" />
                <Select label="State" value={state} onChange={(event) => setState(event.target.value)} options={states} className="w-full max-w-xs sm:w-56" />
                <Select label="Sort by" value={sort} onChange={(event) => setSort(event.target.value)} options={sorts} className="w-full max-w-xs sm:w-64" />
                {shown.length > 0 && (
                  <Button variant="secondary" onClick={() => download(shown)}>
                    Download as spreadsheet
                  </Button>
                )}
              </div>
              <p role="status" className="text-haze">
                {shown.length === 0 && (text.trim() ? 'No code matches.' : 'No code has this state.')}
              </p>
              {shown.length > 0 && (
                <Table label="Promo codes" columns={['Code', 'Discount', 'Last day', 'Paid bookings', 'Brought in', 'State', 'Offer', 'Change']}>
                  {shown.map((promo) => (
                    <tr key={promo.id}>
                      <td className="tracking-wider">{promo.code}</td>
                      <td className="whitespace-nowrap">
                        {promo.percentOff}%{promo.minSpend && <span className="block text-sm text-haze">from {formatPrice(promo.minSpend)}</span>}
                        {promo.firstBooking && <span className="block text-sm text-haze">first booking</span>}
                      </td>
                      <td className="whitespace-nowrap">
                        {promo.lastDay ? formatReleaseDate(promo.lastDay) : 'No end'}
                        {promo.firstDay && <span className="block text-sm text-haze">from {formatReleaseDate(promo.firstDay)}</span>}
                      </td>
                      <td>
                        {promo.uses > 0 ? (
                          <Link to={`/admin/bookings?${new URLSearchParams({ promo: promo.code, status: 'confirmed' })}`} aria-label={`${usesOf(promo)} paid bookings with ${promo.code}`} className="inline-flex min-h-11 items-center text-marquee underline underline-offset-4">
                            {usesOf(promo)}
                          </Link>
                        ) : (
                          usesOf(promo)
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        {formatPrice(promo.revenue)}
                        {promo.discount > 0 && <span className="block text-sm text-haze">after {formatPrice(promo.discount)} off</span>}
                      </td>
                      <td>{stateOf(promo)}</td>
                      <td>{promo.isPublic ? 'Shown to everyone' : 'Hidden'}</td>
                      <td>
                        <div className="flex flex-wrap gap-2">
                          {stateOf(promo) === 'Active' && (
                            <ShareButton
                              label={
                                <span>
                                  Share <span className="sr-only">{promo.code}</span>
                                </span>
                              }
                              title={`${promo.percentOff}% off`}
                              text={describeOffer(promo)}
                              url={`${window.location.origin}/movies`}
                            />
                          )}
                          {Object.entries(changes).map(([change, describe]) => {
                            const { label } = describe(promo);
                            return (
                              <Button key={change} variant="secondary" className="whitespace-nowrap" aria-label={`${label} ${promo.code}`} onClick={() => setChosen({ promo, change })}>
                                {label}
                              </Button>
                            );
                          })}
                          <Button variant="secondary" className="whitespace-nowrap" aria-label={`Change limits of ${promo.code}`} onClick={() => setLimiting(promo)}>
                            Change limits
                          </Button>
                          <Button variant="secondary" className="whitespace-nowrap" aria-label={`Add similar code to ${promo.code}`} onClick={() => setAdding(promo)}>
                            Add similar
                          </Button>
                          {promo.uses === 0 && (
                            <Button variant="secondary" aria-label={`Delete ${promo.code}`} onClick={() => setDeleting(promo)}>
                              Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          );
        }}
      </Loaded>
      <Modal open={Boolean(adding)} title="Add promo code" onClose={() => setAdding(null)}>
        {adding && <PromoForm like={adding} onSaved={finish} />}
      </Modal>
      <Modal open={Boolean(limiting)} title={`Change limits of ${limiting?.code}`} onClose={() => setLimiting(null)}>
        {limiting && <LimitsForm promo={limiting} onSaved={finish} />}
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.code}?`}
        message="It disappears from this list, and nobody can use it any more."
        confirmLabel="Delete code"
        send={() => api.delete(`/admin/promos/${deleting.id}`)}
        onClose={() => setDeleting(null)}
        onDone={() => finish(`${deleting.code} was deleted.`)}
      />
      <ConfirmDialog
        open={Boolean(asked)}
        title={`${asked?.label} ${asked?.code}?`}
        message={asked?.message}
        confirmLabel={asked?.label}
        send={() => api.patch(`/admin/promos/${asked.id}`, asked.values)}
        onClose={() => setChosen(null)}
        onDone={() => finish(asked.done)}
      />
    </AdminPage>
  );
}
