import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import DownloadButton from '../../components/admin/DownloadButton.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import SearchForm from '../../components/ui/SearchForm.jsx';
import Select from '../../components/ui/Select.jsx';
import { useToast } from '../../context/toast-context.js';
import { useUser } from '../../context/user-context.js';
import { api } from '../../lib/api.js';
import { formatPrice, formatReleaseDate, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';

const groups = [
  ['', 'Everyone'],
  ['admins', 'Administrators'],
  ['new', 'Joined in the last 7 days'],
  ['blocked', 'Blocked customers'],
  ['unpaid', 'Without a paid booking'],
  ['lapsed', 'Not back for 90 days'],
  ['missed', 'Did not come at least twice'],
];

// What an empty group means.
const nobody = {
  new: 'No customer joined in the last 7 days.',
  blocked: 'No customer is blocked.',
  unpaid: 'Every customer has a paid booking.',
  lapsed: 'Everyone who has seen a film here came in the last 90 days, or will come again.',
  missed: 'No customer has missed two paid showtimes. Only tickets that were checked in count as coming.',
};

const sorts = [
  ['', 'Administrators first'],
  ['newest', 'Newest first'],
  ['spent', 'Most spent first'],
  ['name', 'Name A to Z'],
];

export default function Users() {
  const { values, page, query, change, goTo } = useListParams(['q', 'group', 'sort']);
  const users = useApi(`/admin/users?${query}`);
  const me = useUser();
  const notify = useToast();
  const [chosen, setChosen] = useState(null);
  const promoting = chosen?.role === 'user';

  function finish(user) {
    notify(user.role === 'admin' ? `${user.name} is now an administrator.` : `${user.name} is no longer an administrator.`);
    // Our own access may have just changed.
    if (user.id === me.user.id) me.reload();
    else users.reload();
  }

  return (
    <AdminPage title="Users" actions={<DownloadButton path="/admin/users/export" name="users" filters={values} />}>
      <div className="flex flex-wrap items-start gap-x-4">
        <SearchForm label="Name or email" value={values.q} onSearch={(q) => change({ q })} />
        <Select label="Show" value={values.group} onChange={(event) => change({ group: event.target.value })} options={groups} className="mb-6" />
        <Select label="Sort by" value={values.sort} onChange={(event) => change({ sort: event.target.value })} options={sorts} className="mb-6" />
      </div>
      <Loaded request={users}>
        {({ items, pages }) =>
          items.length === 0 ? (
            <p className="text-haze">{values.q ? 'No user matches this search.' : nobody[values.group]}</p>
          ) : (
            <>
              <Table label="Users" columns={['Name', 'Email', 'Role', 'Paid', 'Joined', 'Change']}>
                {items.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <Link to={`/admin/users/${user.id}`} className="font-semibold text-marquee underline underline-offset-4">
                        {user.name}
                      </Link>
                    </td>
                    <td>{user.email}</td>
                    <td className={user.role === 'admin' ? 'text-marquee' : ''}>{user.role === 'admin' ? 'Administrator' : user.blockedAt ? 'Blocked customer' : 'Customer'}</td>
                    <td>{formatPrice(user.spent)}</td>
                    <td className="whitespace-nowrap">{formatReleaseDate(indianDate(user.createdAt))}</td>
                    <td>
                      <Button variant="secondary" className="whitespace-nowrap" aria-label={`${user.role === 'admin' ? 'Remove admin access' : 'Make admin'}: ${user.name}`} onClick={() => setChosen(user)}>
                        {user.role === 'admin' ? 'Remove admin access' : 'Make admin'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </Table>
              <Pagination page={page} pages={pages} onChange={goTo} />
            </>
          )
        }
      </Loaded>
      <ConfirmDialog
        open={Boolean(chosen)}
        title={promoting ? 'Make administrator?' : 'Remove admin access?'}
        message={
          promoting
            ? `${chosen.name} (${chosen.email}) will be able to change movies, showtimes, bookings and users.`
            : `${chosen?.name} (${chosen?.email}) will keep their account but lose access to these pages.`
        }
        confirmLabel={promoting ? 'Make admin' : 'Remove access'}
        send={() => api.patch(`/admin/users/${chosen.id}`, { role: promoting ? 'admin' : 'user' })}
        onClose={() => setChosen(null)}
        onDone={finish}
      />
    </AdminPage>
  );
}
