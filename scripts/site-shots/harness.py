"""
Deschide platforma de după autentificare fără niciun cont și fără server: orice cerere către baza de date și
orice operație de server primește un răspuns inventat (`fixtures.py`, apoi `rows.py`). Scrierile sunt refuzate.
Folosit de `shoot.py` pentru capturile de pe site-ul public.
"""
import base64, hashlib, json, pathlib, re, time, urllib.parse
import rows as gen
import fixtures as fx

ROOT = pathlib.Path(__file__).resolve().parents[2]
ENV = dict(l.split("=", 1) for l in (ROOT / ".env").read_text().splitlines() if "=" in l)
URL = ENV["VITE_SUPABASE_URL"].strip('"')
HOST = URL.split("//", 1)[1]
REF = HOST.split(".")[0]
UID, ORG = gen.UID, gen.ORG

def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
EXP = int(time.time()) + 86400
USER = {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "ana@agentia-exemplu.test", "app_metadata": {}, "user_metadata": {}, "created_at": "2026-01-01T00:00:00Z"}
JWT = f"{b64({'alg': 'HS256', 'typ': 'JWT'})}.{b64({'sub': UID, 'role': 'authenticated', 'exp': EXP, 'aud': 'authenticated', 'email': USER['email']})}.exemplu"
SESSION = {"access_token": JWT, "refresh_token": "exemplu", "token_type": "bearer", "expires_in": 86400, "expires_at": EXP, "user": USER}

def function_names():
    """Numele fiecărei operații de server, după identificatorul pe care îl trimite browserul."""
    out = {}
    for f in (ROOT / "src").rglob("*.ts*"):
        if "node_modules" in f.parts or ".test." in f.name: continue
        text = f.read_text(encoding="utf8", errors="ignore")
        if "createServerFn" not in text: continue
        rel = f.relative_to(ROOT).as_posix()
        for name in re.findall(r"(?:export\s+)?const\s+(\w+)\s*=\s*createServerFn", text):
            out[hashlib.sha256(f"{rel}--{name}_createServerFn_handler".encode()).hexdigest()] = name
    return out
FN = function_names()
LOG = []
CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "content-range", "access-control-allow-methods": "*"}
J = "application/json"

async def setup(ctx):
    async def supa(route):
        req = route.request; url = req.url; path = url.split(HOST, 1)[1].split("?")[0]
        if req.method == "OPTIONS": return await route.fulfill(status=204, headers=CORS)
        if path.startswith("/auth/v1/user"): return await route.fulfill(status=200, headers=CORS, content_type=J, body=json.dumps(USER))
        if path.startswith("/auth/v1/token"): return await route.fulfill(status=200, headers=CORS, content_type=J, body=json.dumps(SESSION))
        if path.startswith("/auth/"): return await route.fulfill(status=200, headers=CORS, content_type=J, body="{}")
        if path.startswith("/storage/"):
            if "/sign/" in path and req.method == "POST":
                return await route.fulfill(status=200, headers=CORS, content_type=J, body=json.dumps({"signedURL": "/object/sign/exemplu/" + path.rsplit("/", 1)[-1] + "?token=exemplu"}))
            return await route.fulfill(status=200, headers=CORS, content_type="image/svg+xml", body=fx.picture(path))
        q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
        if path.startswith("/rest/v1/rpc/"):
            name = path.rsplit("/", 1)[-1]; LOG.append(("RPC", name))
            return await route.fulfill(status=200, headers=CORS, content_type=J, body=json.dumps(fx.RPC.get(name, None if "blocked" in name else [])))
        if path.startswith("/rest/v1/"):
            if req.method not in ("GET", "HEAD"):
                LOG.append(("WRITE", req.method, path)); return await route.fulfill(status=403, headers=CORS, content_type=J, body='{"message":"exemplu: fara scrieri"}')
            t = path.split("/rest/v1/")[1]; select = (q.get("select") or [""])[0]
            LOG.append(("T", t, select))
            data = fx.table(t, select, q)
            if data is None: data = [] if t in fx.EMPTY else gen.rows(t, select)
            # O pagină de înregistrare cere un singur rând, după `id`: îl primește pe acela sau, dacă lipsește, primul rând.
            want = (q.get("id") or [""])[0]
            if want.startswith("eq.") and isinstance(data, list) and data:
                data = [r for r in data if r.get("id") == want[3:]] or data[:1]
            total = len(data)
            if "offset" in q or "limit" in q:
                start = int((q.get("offset") or ["0"])[0]); data = data[start:start + int((q.get("limit") or ["1000"])[0])]
            h = dict(CORS); h["content-range"] = f"0-{max(len(data) - 1, 0)}/{total}" if data else f"*/{total}"
            if "vnd.pgrst.object" in (req.headers.get("accept") or ""):
                if data: return await route.fulfill(status=200, headers=h, content_type=J, body=json.dumps(data[0]))
                return await route.fulfill(status=406, headers=h, content_type=J, body='{"code":"PGRST116","message":"0 rows","details":"The result contains 0 rows"}')
            return await route.fulfill(status=200, headers=h, content_type=J, body=json.dumps(data))
        return await route.fulfill(status=404, headers=CORS, body="")
    await ctx.route(re.compile(r"https://" + re.escape(HOST) + r"/.*"), supa)

    async def fn(route):
        fid = route.request.url.split("/_serverFn/")[1].split("?")[0]
        name = FN.get(fid, fid[:10]); hit = name in fx.FN
        LOG.append(("FN", name, "ok" if hit else "-"))
        if hit: return await route.fulfill(status=200, content_type=J, body=json.dumps({"result": fx.FN[name], "error": None, "context": {}}))
        await route.fulfill(status=500, content_type="text/plain", body="Exemplu: serverul nu este apelat.")
    await ctx.route("**/_serverFn/**", fn)

    async def pic(route): await route.fulfill(status=200, content_type="image/svg+xml", body=fx.picture(route.request.url))
    await ctx.route("https://exemplu.invalid/**", pic)

async def open_page(browser, theme, width, height, scale=1):
    ctx = await browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=scale, reduced_motion="reduce", locale="ro-RO", timezone_id="Europe/Bucharest")
    await setup(ctx)
    page = await ctx.new_page()
    await page.clock.set_fixed_time(fx.NOW)
    await page.goto("http://localhost:8080/robots.txt")
    await page.evaluate("([k,v,t])=>{localStorage.setItem(k,v);localStorage.setItem('habitoo.theme',t)}", [f"sb-{REF}-auth-token", json.dumps(SESSION), theme])
    return ctx, page
