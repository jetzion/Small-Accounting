"use client";

import { useActionState } from "react";
import { saveCategory, type SaveCategoryState } from "@/app/(app)/categories/actions";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";

export interface CategoryValues {
  name: string;
  parentId: string;
  description: string;
  ledgerAccountId: string;
}

export type Option = { value: string; label: string };

const INITIAL: SaveCategoryState = {};

export function CategoryForm(props: { id: string | null; values: CategoryValues; parents: Option[]; accounts: Option[] }) {
  const [state, action, pending] = useActionState(saveCategory.bind(null, props.id), INITIAL);
  const value = (name: keyof CategoryValues) => state.values?.[name] ?? props.values[name];

  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <Field name="name" label="Name" defaultValue={value("name")} errors={state.fieldErrors} required />
      <SelectField name="parentId" label="Parent" defaultValue={value("parentId")} options={[{ value: "", label: "(none: top level)" }, ...props.parents]} />
      <SelectField name="ledgerAccountId" label="Expense account" defaultValue={value("ledgerAccountId")} options={props.accounts} />
      <div className="sm:col-span-2">
        <Field name="description" label="Description" defaultValue={value("description")} errors={state.fieldErrors} multiline />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save category"}
        </Button>
        {(state.formError || state.fieldErrors) && (
          <p role="alert" className="text-sm text-destructive">
            {state.formError ?? "Please correct the highlighted fields."}
          </p>
        )}
      </div>
    </form>
  );
}
