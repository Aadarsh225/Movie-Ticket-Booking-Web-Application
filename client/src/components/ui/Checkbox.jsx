export default function Checkbox({ label, ...props }) {
  return (
    <label className="flex min-h-11 items-center gap-3 font-medium">
      <input type="checkbox" className="size-5 accent-curtain" {...props} />
      {label}
    </label>
  );
}
