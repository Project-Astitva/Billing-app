import { Search } from "lucide-react";
import { Button } from "primereact/button";
import { IconField } from "primereact/iconfield";
import { InputIcon } from "primereact/inputicon";
import { InputText } from "primereact/inputtext";
import { Tag } from "primereact/tag";
import { CheckboxField } from "@/components/checkbox-field";

/** A small grey "Deleted" tag next to a name. */
export function DeletedBadge() {
  return <Tag value="Deleted" severity="secondary" rounded />;
}

/** Search box + "show deleted" switch above the customer and item lists. */
export function ListSearch({ q, deleted, placeholder }: { q?: string; deleted: boolean; placeholder: string }) {
  return (
    <form className="flex flex-wrap items-center gap-3">
      <IconField iconPosition="left" className="min-w-[220px] flex-1 sm:max-w-sm">
        <InputIcon>
          <Search className="size-4" />
        </InputIcon>
        <InputText name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder} className="w-full" />
      </IconField>
      <CheckboxField name="deleted" value="1" defaultChecked={deleted} label="Show deleted" />
      <Button type="submit" label="Search" severity="secondary" outlined />
    </form>
  );
}
