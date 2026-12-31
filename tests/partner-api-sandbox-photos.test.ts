import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {Route} from "@/routes/api/public/sandbox-photo.$kind";
import {SANDBOX_PHOTO_KINDS,sandboxDevelopment,sandboxListings,sandboxPhotoUrls} from "@/lib/partner-api/sandbox";
import {spec} from "../scripts/generate-partner-openapi";

type Handler=(input:{params:{kind:string};request:Request})=>Response|Promise<Response>;
const handlers=(Route.options as unknown as {server:{handlers:Record<string,Handler>}}).server.handlers;
const call=(method:"GET"|"HEAD",address:string)=>{
  const url=new URL(address),match=/^\/api\/public\/sandbox-photo\/([^/]+)$/.exec(url.pathname);
  if(!match?.[1])throw new Error(`Adresă de imagine în afara rutei de test: ${address}`);
  return handlers[method]!({params:{kind:decodeURIComponent(match[1])},request:new Request(address,{method})});
};
/** Lățimea și înălțimea din primul marcaj SOF al unui JPEG. */
function jpegSize(bytes:Uint8Array){
  expect([bytes[0],bytes[1],bytes[2]]).toEqual([0xff,0xd8,0xff]);
  let i=2;
  while(i+9<bytes.length){
    if(bytes[i]!==0xff)throw new Error("JPEG invalid");
    const marker=bytes[i+1]!,length=(bytes[i+2]!<<8)|bytes[i+3]!;
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))return {height:(bytes[i+5]!<<8)|bytes[i+6]!,width:(bytes[i+7]!<<8)|bytes[i+8]!};
    i+=2+length;
  }
  throw new Error("JPEG fără dimensiuni");
}
const origin="https://www.habitoo.ro",urls=sandboxPhotoUrls(origin);
const addresses=[...new Set([...sandboxListings(urls).flatMap(l=>l.images.map(i=>i.url)),...sandboxDevelopment(urls.apartment).images.map(i=>i.url)])];

describe("SB1 — imaginile anunțurilor de test",()=>{
  it("datele de test folosesc exact cele trei adrese stabile",()=>{
    expect(addresses.sort()).toEqual(SANDBOX_PHOTO_KINDS.map(k=>`${origin}/api/public/sandbox-photo/${k}`).sort());
  });
  it.each(addresses)("%s răspunde direct cu 200 și o imagine JPEG de cel puțin 1200 × 800",async address=>{
    const response=await call("GET",address);
    expect(response.status).toBe(200);expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("content-type")).toMatch(/^image\/jpeg$/);
    const bytes=new Uint8Array(await response.arrayBuffer());
    expect(response.headers.get("content-length")).toBe(String(bytes.length));
    expect(bytes.at(-2)).toBe(0xff);expect(bytes.at(-1)).toBe(0xd9);
    const size=jpegSize(bytes);expect(size.width).toBeGreaterThanOrEqual(1200);expect(size.height).toBeGreaterThanOrEqual(800);
    const head=await call("HEAD",address);expect(head.status).toBe(200);expect(head.headers.get("content-type")).toBe("image/jpeg");expect((await head.arrayBuffer()).byteLength).toBe(0);
  });
  it("cele trei imagini sunt diferite, iar un nume necunoscut primește 404",async()=>{
    const bodies=await Promise.all(addresses.map(async a=>Buffer.from(await (await call("GET",a)).arrayBuffer()).toString("base64")));
    expect(new Set(bodies).size).toBe(3);
    for(const kind of ["office","constructor","__proto__","apartment.jpg"])expect((await call("GET",`${origin}/api/public/sandbox-photo/${kind}`)).status).toBe(404);
  });
  it("ruta nu mai depinde de un fișier din pachetul publicat",()=>{
    const source=readFileSync("src/routes/api/public/sandbox-photo.$kind.ts","utf8");
    expect(source).not.toMatch(/redirect|@\/assets|\.jpg/);
  });
  it("specificația publică descrie acțiunea nouă fără să schimbe câmpurile existente",()=>{
    const published=JSON.parse(readFileSync("public/dezvoltatori/partner-api.json","utf8"));
    expect(published).toEqual(spec);expect(published.info.version).toBe("1.3.0");
    const operation=published.paths["/sandbox/simulate"].post,schema=operation.responses["200"].content["application/json"].schema;
    expect(published.components.schemas.Simulate.properties.action.enum).toEqual(["listing_update","listing_price_update","listing_withdraw","listing_create","agent_update","development_update","development_withdraw"]);
    expect(schema.required).toEqual(["id","type","seq","agency_id"]);
    expect(Object.keys(schema.properties)).toEqual(["id","type","seq","agency_id","previous_price","new_price","currency"]);
    expect(operation.requestBody.content["application/json"].example).toEqual({action:"listing_update"});
    expect(operation["x-examples"].listing_price_update).toMatchObject({request:{action:"listing_price_update"},response:{previous_price:80000,new_price:76000,currency:"EUR"}});
  });
});
