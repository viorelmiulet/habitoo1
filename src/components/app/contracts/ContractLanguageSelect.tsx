import { useId, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CONTRACT_LANGUAGES, contractLanguage, type ContractLanguageCode } from "@/lib/contracts/languages";

export const NO_SECOND_LANGUAGE = "Fără (doar în română)";
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const secondLanguageHint = (code: ContractLanguageCode | "") => {
  const language = contractLanguage(code);
  return language
    ? `Contractul va fi în română și în ${language.name.toLowerCase()}. Durează mai mult, pentru că se traduce tot textul.`
    : null;
};

/** BI4: „A doua limbă”, opțională, cu căutare; „Fără (doar în română)” este alegerea implicită. */
export function ContractLanguageSelect({
  value,
  onChange,
  disabled,
}: {
  value: ContractLanguageCode | "";
  onChange: (value: ContractLanguageCode | "") => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const selected = contractLanguage(value);
  const hint = secondLanguageHint(value);
  const pick = (next: ContractLanguageCode | "") => { onChange(next); setOpen(false); };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>A doua limbă</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="h-11 w-full justify-between font-normal sm:h-10"
          >
            <span className="truncate">{selected ? `${selected.name} · ${selected.nativeName}` : NO_SECOND_LANGUAGE}</span>
            <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
          <Command filter={(itemValue, search) => (plain(itemValue).includes(plain(search)) ? 1 : 0)}>
            <CommandInput placeholder="Caută limba" aria-label="Caută limba" />
            <CommandList>
              <CommandEmpty>Nicio limbă găsită.</CommandEmpty>
              <CommandGroup>
                <CommandItem value={NO_SECOND_LANGUAGE} onSelect={() => pick("")}>
                  <Check className={cn("mr-2 size-4", value ? "opacity-0" : "opacity-100")} />
                  {NO_SECOND_LANGUAGE}
                </CommandItem>
                {CONTRACT_LANGUAGES.map((language) => (
                  <CommandItem
                    key={language.code}
                    value={`${language.name} ${language.nativeName} ${language.code}`}
                    onSelect={() => pick(language.code)}
                  >
                    <Check className={cn("mr-2 size-4", value === language.code ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{language.name}</span>
                    <span lang={language.code} className="ml-auto pl-2 text-xs text-muted-foreground">{language.nativeName}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
