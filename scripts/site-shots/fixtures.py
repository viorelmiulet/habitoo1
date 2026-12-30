"""Datele inventate din capturi. Nimic de aici nu vine dintr-o agenție reală: nume, telefoane, adrese și sume sunt exemple."""
import rows as gen
UID, ORG = gen.UID, gen.ORG
NOW = "2027-01-14T10:20:00+02:00"
EMPTY = {"organization_ai_features", "whatsapp_connections", "impersonation_requests", "subscription_requests", "agency_registration_requests", "onboarding_guide_settings", "onboarding_guide_progress", "account_deletion_jobs", "portal_bulk_jobs", "ai_credit_usage"}
TABLES = {
    # HB2: utilizatorul din capturi a răspuns deja la „Alege-ți asistentul” și are Habi standard, auriu.
    "user_habi_looks": [{"model": None, "color": None, "face": None, "chosen_at": "2026-12-30T05:00:00Z"}],
    "profiles": [{"id": UID, "organization_id": ORG, "full_name": "Ana Exemplu", "email": "ana@agentia-exemplu.test", "phone": "0700000001", "avatar_url": None, "is_active": True, "created_at": "2026-01-01T00:00:00Z"}],
    "user_roles": [{"role": "agency_admin", "user_id": UID}],
    "organizations": [{"id": ORG, "name": "Agenția Exemplu", "plan": "pro", "is_demo": False, "status": "active", "created_at": "2026-01-01T00:00:00Z", "email": "contact@agentia-exemplu.test", "phone": "0700000002", "material_address": "Str. Exemplu nr. 10", "company_status": "active", "company_verified_at": "2026-12-20T00:00:00Z", "cui": "12345678", "legal_name": "Agenția Exemplu SRL", "slug": "agentia-exemplu", "max_users": 10, "max_properties": 1000, "city": "Orașul Exemplu", "postal_code": "010101", "county": "Județul Exemplu", "subscription_status": "active", "subscription_expires_at": "2027-12-31T00:00:00Z", "ai_enabled": True}],
}
AGENTS = [(UID, "Ana Exemplu"), (gen.uid("agent1"), "Radu Exemplu"), (gen.uid("agent2"), "Elena Exemplu"), (gen.uid("agent3"), "Mihai Exemplu")]
TEAM = [{**TABLES["profiles"][0], "id": i, "full_name": n, "email": n.split()[0].lower() + "@agentia-exemplu.test", "phone": f"070000000{k + 1}", "position": ["Administrator", "Agent", "Agent", "Agent"][k]} for k, (i, n) in enumerate(AGENTS)]
def agent(k): return {"id": AGENTS[k % 4][0], "full_name": AGENTS[k % 4][1], "avatar_url": None, "is_active": True}
def pid(i): return gen.uid(f"properties{i}")

# Proprietăți: titlu, tip, camere, suprafață, etaj, zonă, preț, tranzacție, stare.
PROPS = [
    ("Apartament 2 camere, lângă parc", "apartment", 2, 54, 3, "Zona Parcului", 92000, "sale", "active"),
    ("Casă cu grădină, 4 camere", "house", 4, 142, 0, "Cartierul Nou", 215000, "sale", "active"),
    ("Garsonieră mobilată, etaj 2", "apartment", 1, 34, 2, "Zona Centrală", 380, "rent", "active"),
    ("Apartament 3 camere, decomandat", "apartment", 3, 78, 5, "Zona de Nord", 138000, "sale", "reserved"),
    ("Spațiu comercial la stradă", "commercial", 2, 96, 0, "Zona Centrală", 1450, "rent", "active"),
    ("Apartament 2 camere, bloc nou", "apartment", 2, 58, 1, "Cartierul Nou", 104000, "sale", "active"),
    ("Teren intravilan, 600 mp", "land", 0, 600, 0, "Zona de Vest", 64000, "sale", "draft"),
    ("Apartament 4 camere, cu terasă", "apartment", 4, 112, 7, "Zona Parcului", 189000, "sale", "active"),
    ("Birou într-o clădire nouă", "office", 3, 120, 2, "Zona de Nord", 1900, "rent", "active"),
]
def prop(i):
    t, kind, rooms, area, floor, zone, price, tr, status = PROPS[i % len(PROPS)]
    return {"id": pid(i), "title": t, "reference": f"HB-{101 + i}", "property_type": kind, "rooms": rooms or None, "surface": area, "usable_surface": area, "land_surface": area if kind in ("land", "house") else None,
            "floor": floor, "total_floors": 8, "city": "Orașul Exemplu", "county": "Județul Exemplu", "district": zone, "zone": zone, "neighborhood": zone, "address": "Str. Exemplu nr. 10",
            "price": price, "currency": "EUR", "sale_price": price if tr == "sale" else None, "sale_currency": "EUR", "rent_price": price if tr == "rent" else None, "rent_currency": "EUR",
            "transaction_kind": tr, "for_sale": tr == "sale", "for_rent": tr == "rent", "publish_status": "published", "features": ["balcony"], "source": None, "tags": [], "status": status, "assigned_to": AGENTS[i % 4][0], "deleted_at": None, "development_id": None, "is_development_copy": False,
            "description": "Text de exemplu.", "created_at": f"2027-01-{13 - i:02d}T09:00:00+02:00", "updated_at": f"2027-01-{13 - i:02d}T09:00:00+02:00", "build_year": 2021, "bathrooms": 1, "cloned_from_property_id": None, "owner_contact_id": None, "external_id": None, "external_reference": None, "archived_at": None, "development_withdrawn_at": None, "internal_notes": None}
LEADS = [
    ("Ioana Exemplu", "new", "Portal", 0), ("Vlad Exemplu", "new", "Site", 5), ("Carmen Exemplu", "contacted", "Telefon", 2), ("Dan Exemplu", "contacted", "Portal", 3),
    ("Maria Exemplu", "qualified", "Recomandare", 1), ("Paul Exemplu", "viewing", "Portal", 7), ("Irina Exemplu", "viewing", "Site", 0), ("Andrei Exemplu", "offer", "Portal", 3),
    ("Sorin Exemplu", "negotiation", "Recomandare", 1), ("Alina Exemplu", "won", "Portal", 5), ("Tudor Exemplu", "won", "Site", 2), ("Oana Exemplu", "lost", "Telefon", 4),
]
CURATED = {
    "properties": [prop(i) for i in range(9)],
    "property_images": [{"id": gen.uid(f"img{i}"), "property_id": pid(i), "url": f"https://exemplu.invalid/poza-{i}.svg", "storage_path": None, "position": 0, "is_primary": True, "is_confidential": False, "alt": "Exemplu"} for i in range(9)],
    "leads": [{"id": gen.uid(f"leads{i}"), "name": n, "stage": st, "status": st, "source": src, "property_id": pid(p), "assigned_to": UID, "phone": f"07000001{i:02d}", "email": None, "value": PROPS[p][6] if PROPS[p][7] == "sale" else None, "contact_id": None, "request_id": None, "campaign": None, "score": 60 + i * 4, "stale": False, "notes": None,
               "message": "Bună ziua, mai este disponibil? Aș dori o vizionare.", "created_at": f"2027-01-{14 - i // 2:02d}T0{8 - i % 3}:10:00+02:00", "deleted_at": None, "lost_reason": None} for i, (n, st, src, p) in enumerate(LEADS)],
}
def day(offset, hour, minute=0): return f"2027-01-{14 + offset:02d}T{hour:02d}:{minute:02d}:00+02:00"
CONTACTS = [("Ioana", "buyer", "Portal"), ("Radu", "owner", "Recomandare"), ("Carmen", "tenant", "Site"), ("Dan", "investor", "Telefon"), ("Maria", "owner", "Site"), ("Paul", "buyer", "Portal"), ("Irina", "tenant", "Recomandare"), ("Andrei", "buyer", "Portal"), ("Elena", "owner", "Telefon")]
def cid(i): return gen.uid(f"contacts{i}")
REQUESTS = [("Apartament 2 camere, Zona Parcului", "buy", 80000, 100000, 2, "apartment"), ("Casă cu grădină, Cartierul Nou", "buy", 180000, 230000, 4, "house"), ("Garsonieră, Zona Centrală", "rent", 300, 420, 1, "apartment"),
            ("Apartament 3 camere, Zona de Nord", "buy", 120000, 145000, 3, "apartment"), ("Spațiu comercial la stradă", "rent", 1000, 1600, None, "commercial"), ("Apartament pentru investiție", "invest", 60000, 110000, 2, "apartment"), ("Birou, Zona de Nord", "rent", 1500, 2200, None, "office")]
ACTS = [("Apel de revenire, Carmen Exemplu", "call", 0, 9, "done"), ("Vizionare, apartament 2 camere", "viewing", 0, 11, "planned"), ("Întâlnire cu proprietarul", "meeting", 0, 13, "planned"), ("Vizionare, casă cu grădină", "viewing", 0, 16, "planned"),
        ("Semnare contract de închiriere", "meeting", 1, 10, "planned"), ("Apel, cerere nouă", "call", 1, 12, "planned"), ("Vizionare, garsonieră", "viewing", 1, 17, "planned"), ("Trimite oferta pe email", "email", 2, 9, "planned"),
        ("Vizionare, apartament 3 camere", "viewing", 2, 14, "planned"), ("Revenire după vizionare", "followup", -1, 10, "done"), ("Fotografii pentru anunț", "task", -1, 15, "done"), ("Vizionare, spațiu comercial", "viewing", -2, 12, "done"), ("Întâlnire de echipă", "meeting", -3, 9, "done"), ("Apel, proprietar nou", "call", 3, 11, "planned")]
GOALS = [("leads", 20, 12, 0), ("viewings", 10, 7, 0), ("transactions", 3, 1, 0), ("leads", 15, 11, 1), ("viewings", 8, 6, 1), ("new_properties", 6, 4, 2)]
DEVS = [("Ansamblul Exemplu Nord", 42, "active", 78000, 164000), ("Reședința Parcului (exemplu)", 28, "active", 96000, 210000), ("Cartierul Nou, etapa 2", 64, "draft", 69000, 132000), ("Vile lângă pădure (exemplu)", 12, "active", 185000, 260000)]
COMMS = [(0, "sale", 92000, 1840, 920, "collected"), (1, "sale", 215000, 4300, 1720, "pending"), (2, "rent", 380, 190, 95, "collected"), (3, "sale", 138000, 2760, 1100, "pending"), (4, "rent", 1450, 725, 290, "collected"), (5, "sale", 104000, 2080, 830, "pending")]
ACP = [("Apartament 2 camere, lângă parc", 9, 94500, 1750), ("Casă cu grădină, 4 camere", 6, 209000, 1470), ("Apartament 3 camere, decomandat", 11, 136000, 1740), ("Garsonieră mobilată, etaj 2", 8, 61000, 1790)]
CURATED.update({
    "contacts": [{"id": cid(i), "first_name": f, "last_name": "Exemplu", "type": t, "source": src, "status": "active", "phone": f"07000002{i:02d}", "email": f"{f.lower()}@exemplu.test", "whatsapp": None, "company": None, "tags": [], "assigned_to": AGENTS[i % 4][0], "gdpr_consent": True, "gdpr_withdrawn_at": None, "notes": None, "created_at": day(-i, 9)} for i, (f, t, src) in enumerate(CONTACTS)],
    "requests": [{"id": gen.uid(f"requests{i}"), "title": t, "kind": k, "budget_min": lo, "budget_max": hi, "currency": "EUR", "rooms_min": r, "rooms_max": r, "property_type": pt, "status": ["active", "active", "new", "active", "new", "active", "active"][i], "priority": "normal", "cities": ["Orașul Exemplu"], "areas": [], "features": [], "contact_id": cid(i), "assigned_to": AGENTS[i % 4][0], "source": None, "notes": None, "surface_min": None, "created_at": day(-i, 10), "updated_at": day(-i, 10)} for i, (t, k, lo, hi, r, pt) in enumerate(REQUESTS)],
    "activities": [{"id": gen.uid(f"activities{i}"), "title": t, "kind": k, "starts_at": day(d, h, 30 if i % 2 else 0), "ends_at": day(d, h + 1), "duration_minutes": 60, "status": st, "done": st == "done", "assigned_to": AGENTS[i % 3][0], "description": None, "contact_id": cid(i % 9), "lead_id": None, "property_id": pid(i % 9), "request_id": None, "created_at": day(-3, 9)} for i, (t, k, d, h, st) in enumerate(ACTS)],
    "goals": [{"id": gen.uid(f"goals{i}"), "metric": m, "target": tg, "progress": pr, "period": "2027-01", "user_id": AGENTS[a][0] if a else None} for i, (m, tg, pr, a) in enumerate(GOALS)],
    "developments": [{"id": gen.uid(f"developments{i}"), "name": n, "developer_name": "Dezvoltator Exemplu", "city": "Orașul Exemplu", "county": "Județul Exemplu", "district": ["Zona de Nord", "Zona Parcului", "Cartierul Nou", "Zona de Vest"][i], "total_units": u, "status": st, "price_from": lo, "price_to": hi, "currency": "EUR", "delivery_date": f"2027-{6 + i * 2:02d}-30", "construction_stage": None, "assigned_to": AGENTS[i % 4][0], "deleted_at": None, "address": None, "description": "Text de exemplu."} for i, (n, u, st, lo, hi) in enumerate(DEVS)],
    "development_images": [],
    "commissions": [{"id": gen.uid(f"commissions{i}"), "property_id": pid(p), "transaction_kind": k, "transaction_value": v, "agency_commission": ac, "agent_amount": aa, "status": st, "currency": "EUR", "agent_id": AGENTS[i % 4][0], "contact_id": cid(i), "transaction_date": f"2027-01-{12 - i:02d}", "collected_at": f"2027-01-{13 - i:02d}" if st == "collected" else None, "payer": "buyer" if k == "sale" else "owner", "property_type": PROPS[p][1], "location_text": PROPS[p][5], "notes": None, "allocated_by_admin": False, "ron_to_eur_rate": None, "rate_source": None} for i, (p, k, v, ac, aa, st) in enumerate(COMMS)],
    "acp_analyses": [{"id": gen.uid(f"acp{i}"), "title": t, "status": "completed", "comparables_count": c, "estimated_value": v, "median_price_per_sqm": m, "created_at": day(-i * 2, 11)} for i, (t, c, v, m) in enumerate(ACP)],
    "active_match_alerts": [{"id": gen.uid(f"alerts{i}"), "request_id": gen.uid(f"requests{i}"), "property_id": pid(i), "score": [92, 88, 81, 76][i], "reasons": ["Buget", "Zonă", "Camere"], "misses": [], "trigger": "new_property", "status": "new", "created_at": day(-i, 9), "notified_at": None,
                             "property": {"title": PROPS[i][0], "city": "Orașul Exemplu"}, "request": {"title": REQUESTS[i][0]}, "contact": {"first_name": CONTACTS[i][0], "last_name": "Exemplu"}} for i in range(4)],
    "saved_views": [],
})
RPC = {"development_summaries": {gen.uid(f"developments{i}"): {"active": [17, 9, 0, 5][i], "total": DEVS[i][1], "price_from": DEVS[i][3], "price_to": DEVS[i][4], "currency": "EUR", "transaction": "sale"} for i in range(4)}}
FN = {
    "getDynamicFeedRegistry": [], "listMyImpersonationAccess": [], "getWhatsappUnread": {"count": 2, "active": True},
    "getMenuCounts": {"leads": 4, "contracts": 1, "registrations": 0, "subscriptions": 0, "tickets": 0},
    # TR1/TR2: utilizatorul din capturi a văzut turul cu Habi și a închis rândul de pe Acasă, iar ghidurile automate sunt oprite,
    # deci în capturi nu apar turul, „Vrei un tur?” sau „Prima dată aici? Îți arăt.”.
    "getGuideProgress": {"autoStart": False, "progress": [{"guide_id": "tur-web", "status": "completed"}, {"guide_id": "tur-web:rand", "status": "completed"}]},
    "listMyAiFeatures": {k: True for k in ["ai_manager", "ai_crm", "ai_marketing", "ai_assistant", "ai_media", "ai_video_voice", "ai_floor_planner", "acp_ai", "ai_listing_autofill", "ai_description", "ai_lead_assist", "ai_active_matching", "ai_owner_report", "ai_daily_brief"]},
    "getPortalFilterOptions": [], "getPromotionFilterOptions": {"groups": []}, "getPropertyPromotionBadges": {}, "listExtensionTokens": [], "getWhatsappPrompt": None, "ensureCommissionRates": [],
    "getWhatsappContactState": None,
    "listContracts": [{"id": gen.uid(f"contracts{i}"), "number": f"{12 - i}", "docSeries": "HB", "docNumber": 12 - i, "kind": k, "title": t, "status": st, "createdAt": day(-i, 10), "signedAt": day(-i, 15) if st == "signed" else None, "propertyId": pid(i), "propertyTitle": PROPS[i][0], "contactId": cid(i), "clientName": CONTACTS[i][0] + " Exemplu", "partiesTotal": 2, "partiesSigned": n, "deletionRequested": False}
                      for i, (k, t, st, n) in enumerate([("rent_agreement", "Contract de închiriere", "pending_signature", 0), ("exclusive_representation", "Contract de reprezentare exclusivă", "partially_signed", 1), ("viewing", "Contract de vizionare", "signed", 2), ("commission", "Contract de comision", "signed", 2), ("viewing", "Contract de vizionare", "signed", 2), ("rent_agreement", "Contract de închiriere", "draft", 0), ("commission", "Contract de comision", "signed", 2)])],
    "getTeamOverview": {"organizationId": ORG, "organizationName": "Agenția Exemplu", "plan": "pro", "planLabel": "Pro", "seatLimit": 10, "seatsUsed": 5, "canInvite": True, "upgradeHint": None,
                        "members": [{"id": i, "full_name": n, "email": n.split()[0].lower() + "@agentia-exemplu.test", "phone": f"0700 000 00{k + 1}", "job_title": "Administrator" if k == 0 else "Agent imobiliar", "avatar_url": None, "is_active": True, "created_at": "2026-03-01T09:00:00+02:00", "roles": ["agency_admin"] if k == 0 else ["agent"], "invited": False} for k, (i, n) in enumerate(AGENTS)]
                        + [{"id": gen.uid("agent4"), "full_name": "Vlad Exemplu", "email": "vlad@agentia-exemplu.test", "phone": None, "job_title": "Agent imobiliar", "avatar_url": None, "is_active": True, "created_at": "2027-01-12T09:00:00+02:00", "roles": ["agent"], "invited": True}]},
    "getCollaborationFacets": {"places": [], "cities": ["Orașul Exemplu"], "types": ["apartment", "house"], "participating": True, "agencies": [{"id": gen.uid("ag1"), "name": "Agenția Parteneră A"}, {"id": gen.uid("ag2"), "name": "Agenția Parteneră B"}]},
    "getCollaborationImportStates": {}, "listCollaborationProposals": {"outgoing": [], "incoming": []},
    "listCollaborationOffers": {"total": 6, "offers": [{"id": gen.uid(f"offer{i}"), "agencyId": gen.uid(f"ag{1 + i % 2}"), "reference": f"HB-{301 + i}", "title": PROPS[(i + 3) % 9][0], "description": "Text de exemplu.", "propertyType": PROPS[(i + 3) % 9][1], "transactionKind": PROPS[(i + 3) % 9][7], "status": "active",
                                              "price": PROPS[(i + 3) % 9][6], "currency": "EUR", "forSale": PROPS[(i + 3) % 9][7] == "sale", "forRent": PROPS[(i + 3) % 9][7] == "rent", "salePrice": PROPS[(i + 3) % 9][6] if PROPS[(i + 3) % 9][7] == "sale" else None, "rentPrice": PROPS[(i + 3) % 9][6] if PROPS[(i + 3) % 9][7] == "rent" else None,
                                              "rooms": PROPS[(i + 3) % 9][2] or None, "bathrooms": 1, "surface": PROPS[(i + 3) % 9][3], "usableSurface": PROPS[(i + 3) % 9][3], "landSurface": None, "floor": PROPS[(i + 3) % 9][4], "buildYear": 2021, "city": "Orașul Exemplu", "county": "Județul Exemplu", "district": PROPS[(i + 3) % 9][5],
                                              "features": [], "utilities": [], "collabCommissionPercent": 50, "collabTerms": None, "agencyName": ["Agenția Parteneră A", "Agenția Parteneră B"][i % 2], "agencyCity": "Orașul Exemplu", "agencyLogoUrl": None, "updatedAt": day(-i, 9), "coverUrl": f"https://exemplu.invalid/oferta-{i}.svg", "images": [f"https://exemplu.invalid/oferta-{i}.svg"], "myProposalCount": 0} for i in range(6)]},
    "getOwnerListingFacets": {"counties": [], "localities": {}, "zones": {}, "propertyTypes": ["apartament", "casa"], "places": []}, "getOwnerListingPlaceTree": [],
    "getOwnerListings": {"total": 6, "newToday": 3, "items": [{"id": gen.uid(f"listing{i}"), "source": "imoradar", "title": PROPS[i][0] + ", proprietar", "price": PROPS[i][6], "currency": "EUR", "pricePerM2": round(PROPS[i][6] / PROPS[i][3]) if PROPS[i][7] == "sale" else None, "rooms": PROPS[i][2] or None, "surface": PROPS[i][3], "floor": str(PROPS[i][4]),
                                                            "city": "Orașul Exemplu", "zone": PROPS[i][5], "neighborhood": PROPS[i][5], "location": PROPS[i][5], "county": "Județul Exemplu", "propertyType": "apartament", "transactionType": "vanzare" if PROPS[i][7] == "sale" else "inchiriere", "url": None, "description": "Text de exemplu, scris de un proprietar inventat.",
                                                            "images": [f"https://exemplu.invalid/anunt-{i}.svg"], "scrapedAt": day(0, 9 - i % 3), "firstSeenAt": day(-i, 9), "phone": f"07000003{i:02d}", "yearBuilt": 2019} for i in range(6)]},
    "getHomeFrame": {
        "leads": 4, "oldestNewLeadAt": "2027-01-14T08:10:00+02:00", "viewingsToday": 2, "contracts": 1, "matches": 3, "noDescription": 2,
        "viewings": [{"id": "v1", "at": "2027-01-14T16:30:00+02:00", "title": "Vizionare", "done": False, "propertyId": pid(0), "propertyTitle": PROPS[0][0], "zone": "Zona Parcului", "address": "Str. Exemplu nr. 10", "person": "Ioana Exemplu", "phone": "0700000101"}],
        "agenda": [{"id": "a1", "at": "2027-01-14T11:00:00+02:00", "title": "Apel de revenire", "note": "Carmen Exemplu"}, {"id": "a2", "at": "2027-01-14T13:00:00+02:00", "title": "Semnare contract", "note": "Casă cu grădină"}, {"id": "a3", "at": "2027-01-14T16:30:00+02:00", "title": "Vizionare", "note": "Apartament 2 camere"}],
        "leadsPerDay": [3, 5, 2, 6, 4, 7, 4],
    },
}
# WB5: paginile care citesc printr-o singură operație de server (Abonament, Clipurile mele și, pentru administratorul
# platformei, Cereri abonament, Portaluri cu feed și Portaluri API). Totul este inventat.
def _request(i, status, plan, term, days):
    return {"id": gen.uid(f"subreq{i}"), "organization_id": gen.uid(f"suborg{i}"), "plan": plan, "term": term, "status": status, "note": None if i % 2 else "Vrem să trecem pe plata anuală.", "rejection_reason": "Datele firmei nu erau complete." if status == "rejected" else None,
            "requested_at": day(-days, 9, 15), "requested_by": gen.uid(f"subadmin{i}"), "resolved_at": None if status == "pending" else day(-days + 1, 10), "resolved_by": None if status == "pending" else UID, "email": None}
FN.update({
    "getSubscriptionChoices": {"organizationId": ORG, "organizationName": "Agenția Exemplu", "plan": "pro", "activeAgents": 4, "activeAccounts": 5, "status": "active", "legacyPricePlan": None,
                               "requests": [{**_request(0, "pending", "unlimited", "12m", 1), "organization_id": ORG, "requested_by": UID}, {**_request(1, "approved", "pro", "12m", 9), "organization_id": ORG, "requested_by": UID}]},
    "getGeneratedClips": {"total": 5, "items": [{"id": gen.uid(f"clip{i}"), "created_by": UID, "organization_id": ORG, "property_id": pid(i), "property_reference": f"HB-{101 + i}", "property_title": PROPS[i][0], "file_name": f"clip-exemplu-{i + 1}.mp4",
                                                 "format": ["vertical", "square", "landscape"][i % 3], "duration_sec": [24, 30, 18, 42, 27][i], "created_at": day(-i, 14, 10 + i),
                                                 "music_kind": ["library", "none", "own", "library", "library"][i], "music_track_id": None, "music_title": ["Dimineață liniștită (exemplu)", None, "melodia-noastra.mp3", "Pași prin oraș (exemplu)", "Lumină de seară (exemplu)"][i],
                                                 "music_style": ["Ambiental", None, None, "Pop", "Acustic"][i], "music_artist": ["Artist Exemplu", None, None, "Trupa Exemplu", "Artist Exemplu"][i], "music_license": ["Licență de exemplu", None, None, "Licență de exemplu", None][i]} for i in range(5)]},
    "listSubscriptionRequests": [{**_request(i, st, plan, term, i + 1), "organizationName": name, "legacyPricePlan": None, "requestedByName": admin, "organizations": {"name": name, "legacy_price_plan": None, "plan": current, "subscription_expires_at": "2027-03-31T00:00:00Z"}}
                                 for i, (name, admin, st, plan, term, current) in enumerate([("Agenția Exemplu Nord", "Ana Exemplu", "pending", "pro", "12m", "basic"), ("Imobiliare Exemplu Sud", "Radu Exemplu", "pending", "basic", "1m", "solo"),
                                                                                           ("Casa Exemplu", "Elena Exemplu", "approved", "unlimited", "12m", "pro"), ("Agenția Exemplu Vest", "Mihai Exemplu", "rejected", "solo", "12m", "basic")])],
    "listPortalIndexKeys": [{"portal": slug, "prefix": prefix, "displayName": name, "dynamic": True, "active": i != 2, "showPublic": i == 0, "xmlEnabled": i == 1, "propertybookXmlEnabled": False,
                             "indexUrl": f"https://www.exemplu.invalid/api/public/feed/{slug}/index/{{indexKey}}",
                             "keys": [] if i == 2 else [{"id": gen.uid(f"ikey{i}"), "prefix": prefix, "last4": f"e{i}x4", "status": "active", "created_at": day(-20, 9), "last_used_at": day(-i, 7, 30) if i == 0 else None}], "legacy": None}
                            for i, (slug, prefix, name) in enumerate([("portal-exemplu-unu", "pe1", "Portal Exemplu Unu"), ("portal-exemplu-doi", "pe2", "Portal Exemplu Doi"), ("portal-exemplu-trei", "pe3", "Portal Exemplu Trei")])],
    "listPartnerPortals": {"portals": [{"slug": slug, "display_name": name, "key_prefix": slug[:3], "website": "https://exemplu.invalid", "logo_path": None, "xml_enabled": False, "propertybook_xml_enabled": False, "active": i != 2, "show_public": False,
                                        "integration_mode": mode, "rate_limit_per_minute": 120} for i, (slug, name, mode) in enumerate([("partener-exemplu-unu", "Partener Exemplu Unu", "api"), ("partener-exemplu-doi", "Partener Exemplu Doi", "both"), ("partener-exemplu-trei", "Partener Exemplu Trei", "feed")])],
                           "keys": [{"id": gen.uid(f"akey{i}"), "portal": ["partener-exemplu-unu", "partener-exemplu-doi"][i], "prefix": ["par_test", "par_live"][i], "last4": f"x{i}y9", "environment": ["test", "live"][i], "status": "active", "created_at": day(-12, 9), "last_used_at": day(-i, 8) if i == 0 else None} for i in range(2)]},
    "listPartnerApiLogs": {"total": 3, "rows": [{"id": gen.uid(f"alog{i}"), "request_id": f"req-exemplu-{i}", "portal": "partener-exemplu-unu", "key_prefix": "par_test", "method": ["GET", "POST", "GET"][i], "path": ["/api/public/partner/v1/listings", "/api/public/partner/v1/leads", "/api/public/partner/v1/agencies"][i],
                                                 "status": [200, 201, 429][i], "duration_ms": [84, 132, 12][i], "rate_check_failed": False, "created_at": day(0, 9 - i, 5)} for i in range(3)]},
    "partnerWebhookOverview": {"webhook": None, "deliveries": {"data": [], "total": 0}}, "partnerSandboxActivity": [],
})

def table(name, select, query):
    if name == "profiles": return TABLES["profiles"] if "id" in query else TEAM
    rows = CURATED.get(name)
    if rows is None: return TABLES.get(name)
    out = []
    for i, over in enumerate(rows):
        r = gen.row(name, i) or {}
        r.update(over); gen.embed(name, r, select or "", i); r.update(over)
        out.append(r)
    return out

# „Poze” desenate: o cameră simplă în culori diferite, ca să fie limpede că nu sunt fotografii ale unor locuințe reale.
PALETTES = [("#dfe9f2", "#b7c9d9", "#5b7fa6", "#f2c464"), ("#f3e9dc", "#dcc7a8", "#a8734a", "#7ec4a4"), ("#e6f0e8", "#bcd3c2", "#4f8a6a", "#f08a6c"), ("#ece6f4", "#cbbfe0", "#7560a8", "#f2c464"), ("#f6ece8", "#e2c5bb", "#b3594a", "#6fb3d9"), ("#e4eef0", "#b9d2d6", "#2f7d86", "#f5b85c")]
def picture(path):
    w, f, s, a = PALETTES[sum(map(ord, path)) % len(PALETTES)]
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice"><rect width="400" height="260" fill="{w}"/><rect y="182" width="400" height="78" fill="{f}"/>
<rect x="40" y="36" width="120" height="96" rx="6" fill="#fff" opacity=".85"/><path d="M100 36v96M40 84h120" stroke="{f}" stroke-width="5"/>
<rect x="196" y="126" width="164" height="62" rx="16" fill="{s}"/><rect x="184" y="150" width="188" height="48" rx="14" fill="{s}"/><rect x="214" y="136" width="52" height="34" rx="9" fill="{a}"/>
<rect x="60" y="150" width="14" height="48" fill="{s}" opacity=".7"/><circle cx="67" cy="138" r="26" fill="{a}" opacity=".9"/><rect x="286" y="40" width="64" height="48" rx="4" fill="{a}" opacity=".55"/></svg>'''
