import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  addMobileLeadNote,
  ApiError,
  createMobileLead,
  getMobileLead,
  getMobileProfile,
  getMobileProperty,
  listMobileLeads,
  listMobileProperties,
  listMobileViewings,
  removeMobileLead,
  setMobileLeadStage,
  setMobileViewingDone,
} from "./api.gen";
import type { Deal, Lead, LeadDetail, Profile, Property, PropertyDetail, Stage } from "./data";
import { BackendUnavailableError, isBackendAvailable } from "./lovable-api";
import { startOfDay, type Viewing } from "./schedule";

/** What the first load is doing. `unavailable`: this copy of the app has no CRM to talk to. */
export type LoadState = "loading" | "ready" | "error" | "unavailable";

export type PropertyFilter = { q: string; deal: Deal | null };

type Store = {
  state: LoadState;
  /** Why the load failed, in the agent's words. */
  problem: string | null;
  profile: Profile | null;
  reload: () => void;

  properties: Property[];
  propertyFilter: PropertyFilter;
  propertiesLoading: boolean;
  propertiesMore: boolean;
  searchProperties: (filter: PropertyFilter) => void;
  loadMoreProperties: () => void;
  property: (id: string) => Property | undefined;
  propertyDetail: (id: string) => PropertyDetail | undefined;
  loadProperty: (id: string) => Promise<void>;

  leads: Lead[];
  leadsMore: boolean;
  loadMoreLeads: () => void;
  lead: (id: string) => Lead | undefined;
  leadDetail: (id: string) => LeadDetail | undefined;
  loadLead: (id: string) => Promise<void>;
  addLead: (input: { name: string; phone: string; wants: string }) => Promise<Lead>;
  removeLead: (id: string) => Promise<void>;
  setStage: (leadId: string, stage: Stage) => Promise<void>;
  addNote: (leadId: string, text: string) => Promise<void>;

  viewings: Viewing[];
  setViewingDone: (id: string, done: boolean) => Promise<void>;
};

const StoreContext = createContext<Store | null>(null);

const NO_FILTER: PropertyFilter = { q: "", deal: null };

/** A sentence the agent can act on; never a status code or a server message meant for developers. */
export function problemText(error: unknown, fallback: string): string {
  if (error instanceof BackendUnavailableError) return "Datele agenției nu sunt disponibile în această previzualizare.";
  if (error instanceof ApiError) {
    if (error.status === 401) return "Sesiunea a expirat. Ieși din cont și intră din nou.";
    if (error.status === 403 || error.status === 404 || error.status === 400) return error.message || fallback;
  }
  return fallback;
}

type RawViewing = Awaited<ReturnType<typeof listMobileViewings>>["viewings"][number];
const toViewing = (raw: RawViewing): Viewing => ({ ...raw, at: new Date(raw.at) });

export function StoreProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const [state, setState] = useState<LoadState>("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [propertyFilter, setPropertyFilter] = useState<PropertyFilter>(NO_FILTER);
  const [propertiesLoading, setPropertiesLoading] = useState(false);
  const [propertiesMore, setPropertiesMore] = useState(false);
  const [propertyIndex, setPropertyIndex] = useState<Record<string, Property>>({});
  const [propertyDetails, setPropertyDetails] = useState<Record<string, PropertyDetail>>({});
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadsMore, setLeadsMore] = useState(false);
  const [leadDetails, setLeadDetails] = useState<Record<string, LeadDetail>>({});
  const [viewings, setViewings] = useState<Viewing[]>([]);

  // Answers that arrive after the agent signed out, or after a newer search, are dropped.
  const session = useRef(0);
  const search = useRef(0);
  const filterRef = useRef(NO_FILTER);
  const busy = useRef({ properties: false, leads: false });

  const remember = useCallback((list: (Property | null)[]) => {
    const found = list.filter((p): p is Property => p !== null);
    if (found.length > 0) setPropertyIndex((index) => ({ ...index, ...Object.fromEntries(found.map((p) => [p.id, p])) }));
  }, []);

  const fetchProperties = useCallback(
    async (filter: PropertyFilter, offset: number) => {
      const mine = session.current;
      const turn = offset === 0 ? ++search.current : search.current;
      setPropertiesLoading(true);
      try {
        const page = await listMobileProperties({ offset, ...(filter.q.trim() ? { q: filter.q.trim() } : {}), ...(filter.deal === "sale" || filter.deal === "rent" ? { deal: filter.deal } : {}) });
        if (mine !== session.current || turn !== search.current) return;
        setProperties((before) => (offset === 0 ? page.properties : [...before, ...page.properties.filter((p) => !before.some((b) => b.id === p.id))]));
        setPropertiesMore(page.hasMore);
        remember(page.properties);
      } finally {
        if (mine === session.current && turn === search.current) setPropertiesLoading(false);
      }
    },
    [remember],
  );

  const fetchViewings = useCallback(async () => {
    const mine = session.current;
    const { viewings: list } = await listMobileViewings({ from: startOfDay(new Date()).toISOString() });
    if (mine !== session.current) return;
    setViewings(list.map(toViewing));
    remember(list.map((v) => v.property));
  }, [remember]);

  const fetchLeads = useCallback(async (offset: number) => {
    const mine = session.current;
    const page = await listMobileLeads({ offset });
    if (mine !== session.current) return;
    setLeads((before) => (offset === 0 ? page.leads : [...before, ...page.leads.filter((l) => !before.some((b) => b.id === l.id))]));
    setLeadsMore(page.hasMore);
  }, []);

  const load = useCallback(
    async (quiet: boolean) => {
      const mine = session.current;
      if (!isBackendAvailable()) {
        setState("unavailable");
        setProblem("Datele agenției nu sunt disponibile în această previzualizare.");
        return;
      }
      if (!quiet) setState("loading");
      try {
        const me = await getMobileProfile();
        if (mine !== session.current) return;
        setProfile(me);
        await Promise.all([fetchViewings(), fetchLeads(0), fetchProperties(filterRef.current, 0)]);
        if (mine !== session.current) return;
        setProblem(null);
        setState("ready");
      } catch (error) {
        if (mine !== session.current) return;
        // A refresh in the background keeps what is on screen.
        if (quiet) return;
        setProblem(problemText(error, "Nu am putut încărca datele agenției. Verifică internetul și încearcă din nou."));
        setState("error");
      }
    },
    [fetchLeads, fetchProperties, fetchViewings],
  );

  useEffect(() => {
    session.current += 1;
    search.current += 1;
    filterRef.current = NO_FILTER;
    setProfile(null);
    setProperties([]);
    setPropertyFilter(NO_FILTER);
    setPropertiesMore(false);
    setPropertyIndex({});
    setPropertyDetails({});
    setLeads([]);
    setLeadsMore(false);
    setLeadDetails({});
    setViewings([]);
    setProblem(null);
    setState("loading");
    if (!userId) return;
    void load(false);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void load(true);
    });
    return () => subscription.remove();
  }, [userId, load]);

  const reload = useCallback(() => void load(false), [load]);

  const searchProperties = useCallback(
    (filter: PropertyFilter) => {
      filterRef.current = filter;
      setPropertyFilter(filter);
      fetchProperties(filter, 0).catch(() => undefined);
    },
    [fetchProperties],
  );

  const loadMoreProperties = useCallback(() => {
    if (!propertiesMore || busy.current.properties) return;
    busy.current.properties = true;
    fetchProperties(filterRef.current, properties.length)
      .catch(() => undefined)
      .finally(() => {
        busy.current.properties = false;
      });
  }, [fetchProperties, properties.length, propertiesMore]);

  const loadMoreLeads = useCallback(() => {
    if (!leadsMore || busy.current.leads) return;
    busy.current.leads = true;
    fetchLeads(leads.length)
      .catch(() => undefined)
      .finally(() => {
        busy.current.leads = false;
      });
  }, [fetchLeads, leads.length, leadsMore]);

  const loadProperty = useCallback(
    async (id: string) => {
      const mine = session.current;
      const detail = await getMobileProperty({ id });
      if (mine !== session.current) return;
      setPropertyDetails((all) => ({ ...all, [id]: detail }));
      remember([detail]);
    },
    [remember],
  );

  const loadLead = useCallback(
    async (id: string) => {
      const mine = session.current;
      const detail = await getMobileLead({ id });
      if (mine !== session.current) return;
      setLeadDetails((all) => ({ ...all, [id]: detail }));
      remember([detail.property]);
    },
    [remember],
  );

  const patchLead = useCallback((id: string, patch: Partial<Lead>) => {
    setLeads((list) => list.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    setLeadDetails((all) => (all[id] ? { ...all, [id]: { ...all[id], ...patch } } : all));
  }, []);

  const addLead = useCallback(async (input: { name: string; phone: string; wants: string }) => {
    const mine = session.current;
    const lead = await createMobileLead({
      name: input.name.trim(),
      ...(input.phone.trim() ? { phone: input.phone.trim() } : {}),
      ...(input.wants.trim() ? { wants: input.wants.trim() } : {}),
    });
    if (mine === session.current) setLeads((list) => [lead, ...list.filter((l) => l.id !== lead.id)]);
    return lead;
  }, []);

  const removeLead = useCallback(async (id: string) => {
    const mine = session.current;
    await removeMobileLead({ id });
    if (mine !== session.current) return;
    setLeads((list) => list.filter((l) => l.id !== id));
    setLeadDetails(({ [id]: _gone, ...rest }) => rest);
  }, []);

  const setStage = useCallback(
    async (leadId: string, stage: Stage) => {
      if (stage === "__unknown__") return;
      const before = leads.find((l) => l.id === leadId)?.stage ?? leadDetails[leadId]?.stage;
      patchLead(leadId, { stage });
      try {
        await setMobileLeadStage({ id: leadId, stage });
      } catch (error) {
        if (before) patchLead(leadId, { stage: before });
        throw error;
      }
    },
    [leadDetails, leads, patchLead],
  );

  const addNote = useCallback(async (leadId: string, text: string) => {
    const mine = session.current;
    const note = await addMobileLeadNote({ id: leadId, text: text.trim() });
    if (mine !== session.current) return;
    setLeadDetails((all) => (all[leadId] ? { ...all, [leadId]: { ...all[leadId], notes: [note, ...all[leadId].notes] } } : all));
  }, []);

  const setViewingDone = useCallback(async (id: string, done: boolean) => {
    const flip = (value: boolean) => setViewings((list) => list.map((v) => (v.id === id ? { ...v, done: value } : v)));
    flip(done);
    try {
      await setMobileViewingDone({ id, done });
    } catch (error) {
      flip(!done);
      throw error;
    }
  }, []);

  const value = useMemo<Store>(
    () => ({
      state,
      problem,
      profile,
      reload,
      properties,
      propertyFilter,
      propertiesLoading,
      propertiesMore,
      searchProperties,
      loadMoreProperties,
      property: (id) => propertyDetails[id] ?? propertyIndex[id],
      propertyDetail: (id) => propertyDetails[id],
      loadProperty,
      leads,
      leadsMore,
      loadMoreLeads,
      lead: (id) => leads.find((l) => l.id === id) ?? leadDetails[id],
      leadDetail: (id) => leadDetails[id],
      loadLead,
      addLead,
      removeLead,
      setStage,
      addNote,
      viewings,
      setViewingDone,
    }),
    [state, problem, profile, reload, properties, propertyFilter, propertiesLoading, propertiesMore, searchProperties, loadMoreProperties, propertyDetails, propertyIndex, loadProperty, leads, leadsMore, loadMoreLeads, leadDetails, loadLead, addLead, removeLead, setStage, addNote, viewings, setViewingDone],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore needs StoreProvider above it");
  return store;
}
