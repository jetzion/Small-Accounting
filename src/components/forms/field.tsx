import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type FieldErrors = Record<string, string[] | undefined>;

interface FieldProps {
  name: string;
  label: string;
  defaultValue: string;
  errors?: FieldErrors;
  multiline?: boolean;
  type?: string;
  required?: boolean;
}

/** Labeled input or textarea with its first server-side validation error. */
export function Field({ name, label, defaultValue, errors, multiline, type = "text", required }: FieldProps) {
  const error = errors?.[name]?.[0];
  const shared = { id: name, name, defaultValue, required, "aria-invalid": error ? true : undefined };
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      {multiline ? <Textarea {...shared} rows={3} /> : <Input {...shared} type={type} />}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Native select styled like the inputs. */
export function SelectField({
  name,
  label,
  defaultValue,
  options,
}: {
  name: string;
  label: string;
  defaultValue: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <select
        id={name}
        name={name}
        defaultValue={defaultValue}
        className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
