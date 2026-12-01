import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { VrexaEnv } from "@/lib/portals/vrexa/config";

export function VrexaEnvironmentField({ value, onChange, disabled = false }: { value: VrexaEnv; onChange: (value: VrexaEnv) => void; disabled?: boolean }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="vrexa-environment">Mediu Vrexa</Label>
      <Select value={value} disabled={disabled} onValueChange={(next) => { if (next === "test" || next === "production") onChange(next); }}>
        <SelectTrigger id="vrexa-environment"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="test">Test</SelectItem>
          <SelectItem value="production">Producție</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}