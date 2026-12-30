"""Rânduri inventate pentru orice tabel, construite din tipurile generate ale proiectului (nicio dată reală)."""
import re, json, hashlib
import pathlib
ROOT=pathlib.Path(__file__).resolve().parents[2]
T=(ROOT/'src/integrations/supabase/types.ts').read_text(encoding='utf8')
tab=T[T.index('    Tables: {'):T.index('    Views: {')]
TABLES={}
for m in re.finditer(r'\n      (\w+): \{\n        Row: \{\n(.*?)\n        \}',tab,re.S):
    cols={}
    for line in m.group(2).split('\n'):
        mm=re.match(r'\s+(\w+)\??: (.+)$',line)
        if mm: cols[mm.group(1)]=mm.group(2).strip()
    TABLES[m.group(1)]=cols
en=T[T.index('    Enums: {',T.index('    Views: {')):]
ENUMS={}
for m in re.finditer(r'\n      (\w+):\s*((?:\n?\s*\| "[^"]+")+|\s*"[^"]+"(?: \| "[^"]+")*)',en):
    ENUMS[m.group(1)]=re.findall(r'"([^"]+)"',m.group(2))
NAMES=["Ioana Exemplu","Radu Exemplu","Elena Exemplu","Mihai Exemplu","Carmen Exemplu","Vlad Exemplu"]
def uid(seed): h=hashlib.md5(seed.encode()).hexdigest(); return f"{h[:8]}-{h[8:12]}-4{h[13:16]}-8{h[17:20]}-{h[20:32]}"
UID="00000000-0000-4000-8000-000000000001"; ORG="00000000-0000-4000-8000-000000000002"
def val(table,col,typ,i):
    nullable='null' in typ
    if col=='id': return uid(f"{table}{i}")
    if col=='organization_id': return ORG
    if col in('user_id','assigned_to','created_by','agent_id','owner_id','profile_id'): return UID
    if col.endswith('_id'): return uid(f"{col}{i}") if not nullable or i%2==0 else None
    m=re.search(r'Enums"\]\["(\w+)"\]',typ)
    if m:
        e=ENUMS.get(m.group(1),["x"]); 
        if '[]' in typ: return [e[i%len(e)]]
        return e[i%len(e)]
    if typ.startswith('string[]'): return []
    if typ.startswith('number[]'): return []
    if 'Json' in typ: return None if nullable else {}
    if typ.startswith('boolean'): return i%2==0
    if typ.startswith('number'):
        if 'price' in col or 'amount' in col or 'value' in col or 'budget' in col: return 95000+i*12500
        if 'rooms' in col: return 2+i%3
        if 'area' in col or 'surface' in col: return 54+i*11
        if 'floor' in col: return 1+i
        if 'year' in col: return 2019
        if 'lat' in col: return 44.43+i*.01
        if 'lng' in col or 'lon' in col: return 26.1+i*.01
        if 'percent' in col: return 2
        return 1+i
    if typ.startswith('string'):
        if nullable and col.endswith('_at') and col not in('created_at','updated_at','starts_at','ends_at','due_at','scheduled_at','expires_at','published_at','last_seen_at','first_seen_at','sent_at','signed_at','last_sign_in_at'): return None
        if nullable and ('error' in col or 'reason' in col or 'token' in col or 'secret' in col): return None
        if col.endswith('_at') or col.endswith('_date') or col in('date','starts','ends','due','deadline','starts_on','ends_on') or col.endswith('_until') or col.endswith('_on'): return f"2026-12-{28+i%3:02d}T{9+i:02d}:30:00+00:00"
        if col in('first_name',): return NAMES[i%6].split()[0]
        if col in('last_name',): return NAMES[i%6].split()[1]
        if 'name' in col or col in('title','subject','label'): 
            if table in('properties','developments') or col=='title': return ["Apartament 2 camere, Zona Exemplu","Casă cu grădină, Cartierul Exemplu","Garsonieră lângă parc"][i%3]
            return NAMES[i%6]
        if 'email' in col: return f"persoana{i+1}@exemplu.test"
        if 'phone' in col: return f"070000000{i+1}"
        if 'city' in col: return "Orașul Exemplu"
        if 'county' in col: return "Județul Exemplu"
        if 'zone' in col or 'neighborhood' in col: return "Zona Exemplu"
        if 'address' in col or 'street' in col: return "Str. Exemplu nr. 10"
        if col in('currency',) or col.endswith('currency'): return "EUR"
        if 'url' in col or 'path' in col or 'logo' in col or 'avatar' in col or 'image' in col or 'photo' in col: return None if nullable else ""
        if col in('transaction','transaction_type'): return ["sale","rent"][i%2]
        if col=='status': return ["active","draft","new"][i%3]
        if col=='code' or 'reference' in col: return f"HB-{1001+i}"
        if 'note' in col or 'description' in col or 'message' in col or 'body' in col or 'comment' in col: return "Text de exemplu pentru verificarea așezării."
        if col=='source': return ["Site","Recomandare","Telefon"][i%3]
        if col in('slug',): return f"exemplu-{i+1}"
        if col=='plan': return "pro"
        if col=='role': return "agent"
        return None if nullable else "Exemplu"
    if typ.startswith('unknown'): return None
    return None
def row(table,i):
    cols=TABLES.get(table)
    if not cols: return None
    return {c:val(table,c,t,i) for c,t in cols.items()}
def split_top(s):
    out=[];d=0;cur=''
    for ch in s:
        if ch=='(':d+=1
        if ch==')':d-=1
        if ch==',' and d==0: out.append(cur);cur=''
        else: cur+=ch
    if cur: out.append(cur)
    return out
def embed(parent,r,select,i,depth=0):
    for tok in split_top(select):
        m=re.match(r'^(?:(\w+):)?(\w+)(?:!(\w+))?(?:!inner|!left)?\((.*)\)$',tok.strip())
        if not m: continue
        alias,tname,hint,inner=m.group(1),m.group(2),m.group(3),m.group(4)
        key=alias or tname
        child=row(tname,i)
        if child is None: r[key]=None; continue
        if depth<2: embed(tname,child,inner,i,depth+1)
        sing=tname[:-1] if tname.endswith('s') else tname
        pcols=TABLES.get(parent,{})
        to_one=(hint and parent in hint) or (hint and hint in pcols) or f"{sing}_id" in pcols or (alias and f"{alias}_id" in pcols) or tname in('profiles','organizations')
        ccols=TABLES.get(tname,{})
        psing=parent[:-1] if parent.endswith('s') else parent
        if f"{psing}_id" in ccols and not (hint and parent in hint) and not (alias and f"{alias}_id" in pcols) and f"{sing}_id" not in pcols: to_one=False
        r[key]=child if to_one else [child]
def rows(table,select,n=3):
    out=[]
    for i in range(n):
        r=row(table,i)
        if r is None: return []
        embed(table,r,select or '',i); out.append(r)
    return out
if __name__=="__main__":
    print(len(TABLES),len(ENUMS)); print(json.dumps(rows('contacts','*,assigned:profiles!contacts_assigned_to_fkey(full_name)',1),ensure_ascii=False)[:900])
