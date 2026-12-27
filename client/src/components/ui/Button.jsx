import { Link } from 'react-router';

const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55';

const variants = {
  primary: 'bg-curtain text-screen hover:bg-curtain-deep',
  secondary: 'border border-seam bg-velvet text-screen hover:border-haze',
  quiet: 'text-haze hover:bg-velvet hover:text-screen',
};

// Pass `to` for navigation; otherwise it is a real button.
export default function Button({ variant = 'primary', loading = false, disabled, className = '', to, children, ...props }) {
  const classes = `${base} ${variants[variant]} ${className}`;

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }

  return (
    <button type="button" className={classes} disabled={disabled || loading} aria-busy={loading} {...props}>
      {loading && (
        <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
      )}
      {children}
    </button>
  );
}
