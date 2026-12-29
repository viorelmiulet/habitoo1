import {z} from 'zod';
/** RS1: what a resynchronisation of the caller's developments would do ("check") or has started ("start"). */
/** SV2: a value that moves from a copy into its original, or a field left unchanged everywhere (copies disagree, or no right on the original). */
const fieldCaseSchema=z.object({copy:z.string().nullable(),original:z.string().nullable(),fields:z.array(z.string()),texts:z.boolean(),denied:z.boolean().optional()});
export const developmentResyncSchema=z.object({started:z.boolean(),developments:z.array(z.object({
 id:z.string().uuid(),name:z.string().nullable(),
 align:z.object({copies:z.number().int(),content:z.number().int(),texts:z.number().int(),images:z.number().int()}),
 remove:z.number().int(),publish:z.record(z.string(),z.number().int()),storiaRetried:z.number().int(),
 skipped:z.array(z.object({portal:z.string().nullable(),units:z.number().int().nullable(),reason:z.string(),storiaErrors:z.boolean().optional()})),
 toOriginal:z.array(fieldCaseSchema).default([]),unresolved:z.array(fieldCaseSchema).default([]),
}))});
export type DevelopmentResyncRaw=z.infer<typeof developmentResyncSchema>;
export type DevelopmentResyncSkipped={portalKey:string|null;portalName:string|null;units:number|null;reason:string;storiaErrors:boolean};
export type DevelopmentResyncFieldCase={copy:string;original:string;fields:string[];texts:boolean;denied:boolean};
export type DevelopmentResyncItem={id:string;name:string;align:{copies:number;content:number;texts:number;images:number};remove:number;publish:{portalKey:string;portalName:string;units:number}[];storiaRetried:number;skipped:DevelopmentResyncSkipped[];toOriginal?:DevelopmentResyncFieldCase[];unresolved?:DevelopmentResyncFieldCase[]};
export type DevelopmentResyncResult={mode:'check'|'start';developments:DevelopmentResyncItem[];totals:{developments:number;align:number;remove:number;publish:number;storiaRetried:number;skipped:number}};
/** Portal keys become display names and the totals are summed; the numbers themselves come unchanged from the database. */
export function presentDevelopmentResync(raw:DevelopmentResyncRaw,portalName:(key:string)=>string):DevelopmentResyncResult{
 const cases=(list:DevelopmentResyncRaw['developments'][number]['toOriginal']):DevelopmentResyncFieldCase[]=>list.map(c=>({copy:c.copy??'',original:c.original??'',fields:c.texts?c.fields.map(portalName):c.fields,texts:c.texts,denied:c.denied===true}));
 const developments=raw.developments.map(d=>({id:d.id,name:d.name??'',align:d.align,remove:d.remove,
  publish:Object.entries(d.publish).map(([portalKey,units])=>({portalKey,portalName:portalName(portalKey),units})).sort((a,b)=>a.portalName.localeCompare(b.portalName,'ro')),
  storiaRetried:d.storiaRetried,
  skipped:d.skipped.map(s=>({portalKey:s.portal,portalName:s.portal?portalName(s.portal):null,units:s.units,reason:s.reason,storiaErrors:s.storiaErrors===true})),toOriginal:cases(d.toOriginal),unresolved:cases(d.unresolved)}));
 const sum=(pick:(d:DevelopmentResyncItem)=>number)=>developments.reduce((total,d)=>total+pick(d),0);
 return {mode:raw.started?'start':'check',developments,totals:{developments:developments.length,align:sum(d=>d.align.copies),remove:sum(d=>d.remove),publish:sum(d=>d.publish.reduce((n,p)=>n+p.units,0)),storiaRetried:sum(d=>d.storiaRetried),skipped:sum(d=>d.skipped.length)}};
}
