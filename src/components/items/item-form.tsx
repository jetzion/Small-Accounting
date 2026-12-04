"use client";

import { useActionState } from "react";
import { saveItem, type SaveItemState } from "@/app/(app)/items/actions";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { ITEM_UNITS } from "@/modules/sales/item-units";

/** Current values, as plain strings, for the form's defaults. */
export interface ItemValues {
  name: string;
  description: string;
  unitPrice: string;
  unit: string;
}

export const EMPTY_ITEM: ItemValues = { name: "", description: "", unitPrice: "", unit: "hr" };

const INITIAL: SaveItemState = {};

export function ItemForm({ id, values }: { id: string | null; values: ItemValues }) {
  const [state, action, pending] = useActionState(saveItem.bind(null, id), INITIAL);
  const props = (name: keyof ItemValues) => ({ name, defaultValue: state.values?.[name] ?? values[name], errors: state.fieldErrors });

  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field {...props("name")} label="Product or service" required />
      </div>
      <div className="sm:col-span-2">
        <Field {...props("description")} label="Description" multiline />
      </div>
      <Field {...props("unitPrice")} label="Unit price" required />
      <SelectField {...props("unit")} label="Units" options={ITEM_UNITS.map((u) => ({ value: u, label: u }))} />
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save item"}
        </Button>
        {state.fieldErrors && (
          <p role="status" className="text-sm text-muted-foreground">
            Please correct the highlighted fields.
          </p>
        )}
      </div>
    </form>
  );
}
