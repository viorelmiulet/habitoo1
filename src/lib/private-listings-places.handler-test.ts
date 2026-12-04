import { it, expect, vi } from "vitest";
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>{const b={middleware:()=>b,inputValidator:()=>b,handler:(h:unknown)=>h};return b;}}));
vi.mock("@/lib/org-access",()=>({requireActiveOrgAuth:{}}));
import { getOwnerListings, privateListingsFiltersSchema } from "./listings.functions";
import { legacyPlaceChoices } from "./search-places";
it("uses one parameterized page RPC and preserves places and price, ignoring the retired scope",async()=>{
 const rpc=vi.fn();
 const chain={abortSignal:()=>chain,then:(resolve:(v:unknown)=>unknown)=>resolve({data:{items:[],total:0,newToday:0},error:null})};
 rpc.mockReturnValue(chain);
 const places=[...legacyPlaceChoices('București','București','Militari'),...legacyPlaceChoices('Ilfov','Chiajna')];
 const run=getOwnerListings as unknown as (v:unknown)=>Promise<unknown>;
 await run({data:privateListingsFiltersSchema.parse({places,scope:'facebook',priceMin:100,sort:'price_asc'}),context:{supabase:{rpc,from:vi.fn(()=>chain)}}});
 expect(rpc).toHaveBeenCalledTimes(1);expect(JSON.stringify(rpc.mock.calls[0])).not.toContain('facebook');expect(rpc).toHaveBeenCalledWith('owner_listings_page',expect.objectContaining({_filters:expect.objectContaining({places,priceMin:100}),_sort:'price_asc',_limit:15,_offset:0}));
});
