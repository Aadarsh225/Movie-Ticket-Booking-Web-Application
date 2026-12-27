// The browser title, heading and main actions shared by every admin page.
export default function AdminPage({ title, actions, children }) {
  return (
    <>
      <title>{`${title} | Admin | Movie Ticket Booking`}</title>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-5xl font-extrabold">{title}</h1>
        {actions}
      </div>
      {children}
    </>
  );
}
