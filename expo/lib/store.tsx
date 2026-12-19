import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { exampleLeads, type Lead, type Note, PROPERTIES, type Property, type Stage, VIEWING_SLOTS } from "./data";
import { buildViewings, type Viewing } from "./schedule";

const KEY = "habitoo.agenda.v1";
// The moment the app opened: example times and the day's "already done" viewings are measured from it.
const LAUNCH = new Date();

type Saved = {
  /** True once the person removed the example data. */
  cleared: boolean;
  done: string[];
  reopened: string[];
  stages: Record<string, Stage>;
  added: Lead[];
  notes: Record<string, Note[]>;
};

const EMPTY: Saved = { cleared: false, done: [], reopened: [], stages: {}, added: [], notes: {} };

type Store = {
  /** False while the app still shows the examples. */
  cleared: boolean;
  properties: Property[];
  leads: Lead[];
  viewings: Viewing[];
  property: (id: string) => Property | undefined;
  lead: (id: string) => Lead | undefined;
  setViewingDone: (id: string, done: boolean) => void;
  setStage: (leadId: string, stage: Stage) => void;
  addLead: (input: { name: string; phone: string; wants: string }) => Lead;
  removeLead: (id: string) => void;
  addNote: (leadId: string, text: string) => void;
  clearExamples: () => void;
  restoreExamples: () => void;
};

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>(EMPTY);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setSaved({ ...EMPTY, ...(JSON.parse(raw) as Partial<Saved>) });
      })
      .catch(() => undefined)
      .finally(() => {
        loaded.current = true;
      });
  }, []);

  useEffect(() => {
    if (loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => undefined);
  }, [saved]);

  const examples = useMemo(() => exampleLeads(LAUNCH), []);

  const leads = useMemo(() => {
    const base = saved.cleared ? saved.added : [...saved.added, ...examples];
    return base
      .map((lead) => ({
        ...lead,
        stage: saved.stages[lead.id] ?? lead.stage,
        notes: [...(saved.notes[lead.id] ?? []), ...lead.notes],
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [saved, examples]);

  const properties = saved.cleared ? [] : PROPERTIES;
  const viewings = useMemo(
    () => (saved.cleared ? [] : buildViewings(VIEWING_SLOTS, LAUNCH, saved.done, saved.reopened)),
    [saved.cleared, saved.done, saved.reopened],
  );

  const setViewingDone = useCallback((id: string, done: boolean) => {
    setSaved((s) => ({
      ...s,
      done: done ? [...s.done.filter((x) => x !== id), id] : s.done.filter((x) => x !== id),
      reopened: done ? s.reopened.filter((x) => x !== id) : [...s.reopened.filter((x) => x !== id), id],
    }));
  }, []);

  const setStage = useCallback((leadId: string, stage: Stage) => {
    setSaved((s) => ({ ...s, stages: { ...s.stages, [leadId]: stage } }));
  }, []);

  const addLead = useCallback((input: { name: string; phone: string; wants: string }) => {
    const lead: Lead = {
      id: `n${Date.now()}`,
      name: input.name.trim(),
      phone: input.phone.trim(),
      wants: input.wants.trim(),
      source: "Adăugat de tine",
      stage: "nou",
      createdAt: new Date().toISOString(),
      matchIds: [],
      notes: [],
    };
    setSaved((s) => ({ ...s, added: [lead, ...s.added] }));
    return lead;
  }, []);

  const removeLead = useCallback((id: string) => {
    setSaved((s) => ({ ...s, added: s.added.filter((l) => l.id !== id) }));
  }, []);

  const addNote = useCallback((leadId: string, text: string) => {
    const note: Note = { text: text.trim(), at: new Date().toISOString() };
    setSaved((s) => ({ ...s, notes: { ...s.notes, [leadId]: [note, ...(s.notes[leadId] ?? [])] } }));
  }, []);

  const clearExamples = useCallback(() => setSaved((s) => ({ ...s, cleared: true })), []);
  const restoreExamples = useCallback(() => setSaved((s) => ({ ...s, cleared: false })), []);

  const value = useMemo<Store>(
    () => ({
      cleared: saved.cleared,
      properties,
      leads,
      viewings,
      property: (id) => properties.find((p) => p.id === id),
      lead: (id) => leads.find((l) => l.id === id),
      setViewingDone,
      setStage,
      addLead,
      removeLead,
      addNote,
      clearExamples,
      restoreExamples,
    }),
    [saved.cleared, properties, leads, viewings, setViewingDone, setStage, addLead, removeLead, addNote, clearExamples, restoreExamples],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore needs StoreProvider above it");
  return store;
}
