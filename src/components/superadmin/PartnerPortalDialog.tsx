import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {savePartnerPortal,partnerPortalSchema} from "@/lib/partner-api/admin.functions";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Textarea} from "@/components/ui/textarea";
import {Checkbox} from "@/components/ui/checkbox";
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from "@/components/ui/select";
import {Dialog,DialogContent,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {ACTIVATION_NOTES_MAX,ACTIVATION_STEPS_MAX,EMPTY_CONFIRMATION_SETTINGS} from "@/lib/portals/portal-confirmation";
import type {z} from "zod";
export type PartnerForm=z.infer<typeof partnerPortalSchema>;
export function PartnerPortalDialog({initial,onClose,onSaved}:{initial:PartnerForm|null;onClose:()=>void;onSaved:()=>void}){
  const save=useServerFn(savePartnerPortal);
  const [form,setForm]=useState<PartnerForm>(initial??{slug:"",display_name:"",website:"",logo_path:null,xml_enabled:false,propertybook_xml_enabled:false,show_public:false,active:true,integration_mode:"api",rate_limit_per_minute:120,activation_mode:"approval",agency_visible:true,activation_config:EMPTY_CONFIRMATION_SETTINGS});
  const config=form.activation_config;
  const setConfig=(patch:Partial<PartnerForm["activation_config"]>)=>setForm({...form,activation_config:{...config,...patch}});
  const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError("");let path:string|null=null;
    try {const input=partnerPortalSchema.parse(form);
      if(file){if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>2097152)throw new Error("Alege PNG, JPG sau WebP, maximum 2 MB.");const image=await createImageBitmap(file);image.close();path=`${input.slug}/${crypto.randomUUID()}.${file.type==="image/jpeg"?"jpg":file.type==="image/webp"?"webp":"png"}`;const r=await supabase.storage.from("feed-portal-logos").upload(path,file,{contentType:file.type});if(r.error)throw new Error("Logo-ul nu a putut fi încărcat.");}
      await save({data:{...input,logo_path:path??input.logo_path,editing:Boolean(initial)}});onSaved();onClose();
    }catch(e){if(path)await supabase.storage.from("feed-portal-logos").remove([path]);setError(e instanceof Error?e.message:"Salvarea a eșuat.");}finally{setBusy(false);}
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{initial?"Editează portalul":"Adaugă portal API"}</DialogTitle></DialogHeader>
    <form onSubmit={submit} className="space-y-4">
      <Label htmlFor="partner-name">Nume</Label><Input id="partner-name" required maxLength={100} value={form.display_name} onChange={e=>setForm({...form,display_name:e.target.value})}/>
      <Label htmlFor="partner-slug">Identificator</Label><Input id="partner-slug" required readOnly={Boolean(initial)} value={form.slug} pattern="[a-z][a-z0-9-]{1,39}" maxLength={40} onChange={e=>setForm({...form,slug:e.target.value})}/>
      <Label htmlFor="partner-site">Site</Label><Input id="partner-site" type="url" required value={form.website} onChange={e=>setForm({...form,website:e.target.value})}/>
      <Label htmlFor="partner-logo">Logo</Label><Input id="partner-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/>
      <Label htmlFor="partner-mode">Mod de integrare</Label><Select value={form.integration_mode} onValueChange={v=>{if(v==="feed"||v==="api"||v==="both")setForm({...form,integration_mode:v});}}><SelectTrigger id="partner-mode"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="feed">Feed</SelectItem><SelectItem value="api">API</SelectItem><SelectItem value="both">Feed + API</SelectItem></SelectContent></Select>
      <Label htmlFor="partner-limit">Cereri pe minut / cheie</Label><Input id="partner-limit" type="number" min={1} max={100000} required value={form.rate_limit_per_minute} onChange={e=>setForm({...form,rate_limit_per_minute:Number(e.target.value)})}/>
      <Label className="flex items-center gap-2"><Checkbox checked={form.active} onCheckedChange={v=>setForm({...form,active:v===true})}/>Activ</Label>
      <Label className="flex items-center gap-2"><Checkbox checked={form.xml_enabled} onCheckedChange={v=>setForm({...form,xml_enabled:v===true})}/>XML Kyero</Label>
      <Label className="flex items-center gap-2"><Checkbox checked={form.propertybook_xml_enabled} onCheckedChange={v=>setForm({...form,propertybook_xml_enabled:v===true})}/>Oferă și feed XML PropertyBook</Label>
      <Label className="flex items-center gap-2"><Checkbox checked={form.show_public} onCheckedChange={v=>setForm({...form,show_public:v===true})}/>Afișează public</Label>
      <Label className="flex items-center gap-2"><Checkbox checked={form.agency_visible} onCheckedChange={v=>setForm({...form,agency_visible:v===true})}/>Vizibil agențiilor</Label>
      <p className="text-xs text-muted-foreground">Nebifat = portal în probe: nu apare la agenții, pe site, în aplicația de telefon sau la Habi. Partner API funcționează.</p>
      <Label htmlFor="partner-activation">Activare</Label><Select value={form.activation_mode} onValueChange={v=>{if(v==="approval"||v==="portal_confirmation")setForm({...form,activation_mode:v});}}><SelectTrigger id="partner-activation"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="approval">Direct de agenție, fără aprobare</SelectItem><SelectItem value="portal_confirmation">Cu confirmarea portalului</SelectItem></SelectContent></Select>
      {form.activation_mode==="portal_confirmation"&&<fieldset className="space-y-3 rounded-[12px] border border-border p-3" data-confirmation-settings>
        <legend className="px-1 text-sm font-medium">Ce vede agenția înainte să ceară activarea</legend>
        <Label htmlFor="partner-account-url">Link de creare a contului</Label><Input id="partner-account-url" type="url" required maxLength={500} value={config.account_url} onChange={e=>setConfig({account_url:e.target.value})}/>
        <Label htmlFor="partner-rule-cost">Cost</Label><Input id="partner-rule-cost" maxLength={400} value={config.rule_cost} onChange={e=>setConfig({rule_cost:e.target.value})}/>
        <Label htmlFor="partner-rule-limit">Limită (text)</Label><Input id="partner-rule-limit" maxLength={400} value={config.rule_limit} onChange={e=>setConfig({rule_limit:e.target.value})}/>
        <Label htmlFor="partner-rule-photos">Poze</Label><Input id="partner-rule-photos" maxLength={400} value={config.rule_photos} onChange={e=>setConfig({rule_photos:e.target.value})}/>
        <Label htmlFor="partner-rule-bucharest">București</Label><Input id="partner-rule-bucharest" maxLength={400} value={config.rule_bucharest} onChange={e=>setConfig({rule_bucharest:e.target.value})}/>
        <Label htmlFor="partner-listing-limit">Limita de anunțuri (gol = fără limită)</Label><Input id="partner-listing-limit" type="number" min={1} max={100000} value={config.listing_limit??""} onChange={e=>setConfig({listing_limit:e.target.value===""?null:Number(e.target.value)})}/>
        <Label className="flex items-center gap-2"><Checkbox checked={config.sector_required} onCheckedChange={v=>setConfig({sector_required:v===true})}/>Sectorul este obligatoriu la anunțurile din București</Label>
        <Label htmlFor="partner-activation-steps">Pași de activare (unul pe rând, maximum {ACTIVATION_STEPS_MAX}; gol = textul obișnuit)</Label><Textarea id="partner-activation-steps" rows={5} value={config.activation_steps.join("\n")} onChange={e=>setConfig({activation_steps:e.target.value.split("\n")})}/>
        <Label htmlFor="partner-panel-step">Pasul arătat și în panoul agenției (numărul lui; gol = niciunul)</Label><Input id="partner-panel-step" type="number" min={1} max={ACTIVATION_STEPS_MAX} value={config.panel_step??""} onChange={e=>setConfig({panel_step:e.target.value===""?null:Number(e.target.value)})}/>
        <Label htmlFor="partner-activation-notes">Bine de știut (unul pe rând, maximum {ACTIVATION_NOTES_MAX})</Label><Textarea id="partner-activation-notes" rows={3} value={config.activation_notes.join("\n")} onChange={e=>setConfig({activation_notes:e.target.value.split("\n")})}/>
      </fieldset>}
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Renunță</Button><Button type="submit" disabled={busy}>{busy?"Se salvează…":"Salvează"}</Button></div>
    </form></DialogContent></Dialog>;
}