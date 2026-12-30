// Pagina de rezervă a serverului, când nici aplicația nu a putut porni. Fără niciun import: trebuie să meargă orice ar fi căzut.
// Textele sunt aceleași cu ale ecranului de eroare din aplicație (`src/components/app/ErrorScreen.tsx`).
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="ro">
  <head>
    <meta charset="utf-8" />
    <title>Pagina nu s-a încărcat</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <style>
      body { font: 15px/1.5 Onest, system-ui, -apple-system, sans-serif; background: #f2f4f6; color: #0e1e2b; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 0.5rem; }
      p { color: #56616d; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { min-height: 44px; box-sizing: border-box; display: inline-flex; align-items: center; padding: 0.5rem 1rem; border-radius: 13px; font: inherit; font-weight: 500; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #d6a85a; color: #0e1e2b; border-color: #d6a85a; }
      .secondary { background: #fff; color: #0e1e2b; border-color: #dde2e7; }
      @media (prefers-color-scheme: dark) {
        body { background: #152432; color: #e6eaee; }
        p { color: #9aa7b4; }
        .secondary { background: #1e3141; color: #e6eaee; border-color: #314a5e; }
      }
    </style>
  </head>
  <body>
    <div class="card" role="alert">
      <h1>Pagina nu s-a încărcat</h1>
      <p>Ceva nu a mers la noi. Încearcă din nou sau mergi la prima pagină.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Încearcă din nou</button>
        <a class="secondary" id="acasa" href="/">Acasă</a>
      </div>
    </div>
    <script>
      (function () {
        var p = location.pathname;
        var home = p === "/superadmin" || p.indexOf("/superadmin/") === 0 ? "/superadmin" : p === "/app" || p.indexOf("/app/") === 0 || p === "/abonament" ? "/app" : "/";
        document.getElementById("acasa").setAttribute("href", home);
      })();
    </script>
  </body>
</html>`;
}
