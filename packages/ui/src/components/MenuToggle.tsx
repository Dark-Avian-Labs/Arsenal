export function MenuToggle({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="user-menu-item justify-between"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={onToggle}
    >
      <span>{label}</span>
      <span aria-hidden="true" className="menu-switch" />
    </button>
  );
}
