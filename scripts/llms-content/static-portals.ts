// Adresele paginilor de portal care există în cod; cele adăugate din SuperAdmin trăiesc doar în baza de date
// și ajung în llms-full prin registrul dinamic, nu prin fișierele din `src/lib/marketing/content`.
import { DYNAMIC_INTEGRATION_PAGES, INTEGRATION_PAGES } from "../../src/lib/portals/integration-pages";

console.log(JSON.stringify([...INTEGRATION_PAGES, ...DYNAMIC_INTEGRATION_PAGES].map((page) => page.slug)));
