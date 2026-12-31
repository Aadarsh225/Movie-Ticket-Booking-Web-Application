import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import DownloadButton from '../../components/admin/DownloadButton.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import Input from '../../components/ui/Input.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import QuickDates from '../../components/ui/QuickDates.jsx';
import SearchForm from '../../components/ui/SearchForm.jsx';
import { formatShowDay, formatShowTime, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';

const DAY = 24 * 60 * 60 * 1000;

export default function Activity() {
  const { values, page, query, change, goTo } = useListParams(['q', 'date']);
  const activity = useApi(`/admin/activity?${query}`);
  const now = new Date();
  const [today, yesterday] = [indianDate(now), indianDate(new Date(now.getTime() - DAY))];

  return (
    <AdminPage title="Activity" actions={<DownloadButton path="/admin/activity/export" name="activity" filters={values} />}>
      <p className="-mt-3 mb-6 text-haze">Every change made by an administrator, the latest first.</p>
      <div className="flex flex-wrap items-start gap-x-4">
        <SearchForm label="Change, name or administrator" value={values.q} onSearch={(q) => change({ q })} />
        <Input label="Day" type="date" value={values.date} onChange={(event) => change({ date: event.target.value })} className="mb-6" />
      </div>
      <div className="-mt-6 mb-6">
        <QuickDates choices={[['Today', today, today], ['Yesterday', yesterday, yesterday]]} from={values.date} to={values.date} onChoose={({ from }) => change({ date: from })} />
      </div>
      <Loaded request={activity}>
        {({ items, pages }) =>
          items.length === 0 ? (
            <p className="text-haze">{values.q ? 'No change matches this search.' : values.date ? 'Nothing was changed on this day.' : 'Nothing has been changed yet.'}</p>
          ) : (
            <>
              <Table label="Activity" columns={['Time', 'Administrator', 'Change', 'About']}>
                {items.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap">
                      {formatShowDay(entry.createdAt)}, {formatShowTime(entry.createdAt)}
                    </td>
                    <td>
                      <Link to={`/admin/activity?${new URLSearchParams({ q: entry.user.email, ...(values.date && { date: values.date }) })}`} aria-label={`Only changes by ${entry.user.name}`} className="font-semibold text-marquee underline underline-offset-4">
                        {entry.user.name}
                      </Link>
                      <span className="block text-sm break-all text-haze">{entry.user.email}</span>
                    </td>
                    <td>{entry.action}</td>
                    <td className="break-words">{entry.subject}</td>
                  </tr>
                ))}
              </Table>
              <Pagination page={page} pages={pages} onChange={goTo} />
            </>
          )
        }
      </Loaded>
    </AdminPage>
  );
}
