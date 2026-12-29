import { SelectDropdown, type SelectDropdownOption } from '@dark-avian-labs/ui';

export function FieldSelect({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: string;
  options: SelectDropdownOption[];
  onChange: (value: string) => void;
  label?: string;
  className?: string;
}) {
  return (
    <label className={`form-group block ${className ?? ''}`.trim()}>
      {label ? <span>{label}</span> : null}
      <SelectDropdown
        buttonAriaLabel={label}
        value={value}
        options={options}
        onChange={onChange}
        className={label ? 'mt-1' : ''}
      />
    </label>
  );
}
