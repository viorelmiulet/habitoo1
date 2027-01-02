import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import { type HabiSave, habiSaveRequest, readHabi } from "./habi-look";
import { forgetHabi, habiRaw, rememberHabiSave, rememberServerHabi, restoreHabi } from "./habi-look-store";
import type { TourServer } from "./habi-tour";
import { forgetTour } from "./habi-tour-store";
import {
  addMobileLeadNote,
  addMobilePropertyPhoto,
  ApiError,
  createMobileProperty,
  getMobilePropertyForm,
  getMobilePropertyPortals,
  listMobilePropertyPhotos,
  publishMobileProperty,
  removeMobilePropertyPhoto,
  searchMobileLocalities,
  setMobilePropertyCover,
  setMobilePropertyStatus,
  startMobilePropertyPhoto,
  updateMobileProperty,
  createMobileActivity,
  correctMobileListingText,
  getMobileAiConsent,
  setMobileAiConsent,
  getMobileAccountDeletion,
  requestMobileAccountDeletion,
  type GetMobileAiConsentOutput,
  type GetMobileAccountDeletionOutput,
  type RequestMobileAccountDeletionInput,
  type RequestMobileAccountDeletionOutput,
  analyzeMobileLead,
  confirmMobileLeadRequest,
  analyzeMobileCallNote,
  confirmMobileCallRequest,
  decideMobileHabiAction,
  getMobileAiOverview,
  getMobileHabi,
  getMobileHabiConversation,
  getMobileHabiHistory,
  listMobileCallRequests,
  proposeMobileAutofill,
  saveMobileAutofill,
  sendMobileHabiMessage,
  getMobileLeadAi,
  getMobileListingCheck,
  suggestMobileListing,
  summarizeMobileContact,
  getMobilePropertyTexts,
  proposeMobilePropertyDescription,
  saveMobilePropertyTexts,
  getMobileInboxCounts,
  listMobileNotifications,
  markMobileNotificationsRead,
  createMobileMatchLead,
  listMobileActivities,
  listMobileAgents,
  listMobileMatchAlerts,
  listMobileMatches,
  prepareMobileMatchAlertDraft,
  removeMobileActivity,
  setMobileMatchAlertStatus,
  updateMobileActivity,
  createMobileContact,
  createMobileLead,
  createMobileRequest,
  getMobileContact,
  getMobileLead,
  getMobileProfile,
  setMobileWorkspace,
  saveMobileHabiLook,
  getMobileHabiTour,
  markMobileHabiTour,
  type MarkMobileHabiTourInput,
  getMobilePlatformHome,
  getMobilePlatformAgency,
  getMobilePlatformStats,
  getMobilePlatformTicket,
  listMobilePlatformAgencies,
  listMobilePlatformPortalRequests,
  listMobilePlatformTickets,
  listMobilePlatformUsers,
  changeMobilePlatformAgency,
  decideMobilePlatformPortalRequest,
  replyMobilePlatformTicket,
  setMobilePlatformTicketStatus,
  setMobilePlatformUserActive,
  getMobilePlatformRegistration,
  listMobilePlatformRegistrations,
  listMobilePlatformSubscriptions,
  decideMobilePlatformRegistration,
  decideMobilePlatformSubscription,
  getMobileProperty,
  getMobileRequest,
  listMobileContacts,
  listMobileLeads,
  listMobileProperties,
  listMobileRequests,
  listMobileViewings,
  removeMobileLead,
  setMobileLeadStage,
  setMobileViewingDone,
  updateMobileContact,
  updateMobileRequest,
  addMobileOwnerListingComment,
  cancelMobileContract,
  checkMobileContractDraft,
  createMobileContract,
  getMobileContract,
  getMobileContractContact,
  getMobileContractForm,
  getMobileContractProperty,
  getMobileReservationForm,
  fillMobileReservationProperty,
  checkMobileReservation,
  createMobileReservation,
  listMobileContractProperties,
  scanMobileContractIdentity,
  updateMobileContractInventory,
  listMobileContracts,
  openMobileContractDocument,
  sendMobileContractForSignature,
  startMobileContractSigning,
  setMobileContractTranslationReview,
  draftMobileArgusApproach,
  draftMobileOwnerApproach,
  getMobileArgusContact,
  getMobileArgusListing,
  getMobileArgusStatus,
  listMobileArgusPlaces,
  listMobileArgusPropertyTypes,
  searchMobileArgusListings,
  getMobileOwnerListing,
  allocateMobileDevelopmentUnits,
  createMobileAcp,
  deleteMobileFloorPlan,
  deleteMobileStudioItem,
  getMobileFloorPlan,
  getMobileStudio,
  listMobileClips,
  getMobileTeam,
  getMobileTeamMember,
  setMobileTeamMemberActive,
  inviteMobileAgent,
  getMobileAgencySettings,
  saveMobileAgencySettings,
  startMobileAgencyLogo,
  getMobileTickets,
  getMobileTicket,
  createMobileTicket,
  replyMobileTicket,
  startMobileTicketImage,
  type InviteMobileAgentInput,
  type SaveMobileAgencySettingsInput,
  type CreateMobileTicketInput,
  listMobileFloorPlans,
  refreshMobileStudioItem,
  startMobileFloorPlan,
  startMobileFloorPlanUpload,
  startMobileStudio,
  startMobileStudioUpload,
  getMobileCommission,
  getMobileCommissionForm,
  getMobileCommissionReport,
  getMobileGoals,
  getMobileReports,
  listMobileCommissions,
  saveMobileCommission,
  saveMobileGoal,
  setMobileCommissionStatus,
  createMobileAcpVersion,
  generateMobileAcpReport,
  getMobileAcp,
  getMobileAcpForm,
  getMobileAcpReportUrl,
  listMobileAcp,
  listMobileAcpReports,
  listMobileAcpVersions,
  rerunMobileAcp,
  reviewMobileAcpComparables,
  setMobileAcpComparable,
  getMobileDevelopment,
  getMobileDevelopmentPortals,
  listMobileDevelopmentCandidates,
  listMobileDevelopments,
  listMobileDevelopmentUnits,
  requestMobileDevelopmentStoria,
  resumeMobileDevelopmentPortal,
  resyncMobileDevelopments,
  saveMobileDevelopmentPortals,
  updateMobileDevelopment,
  getMobileCollaboration,
  getMobileCollaborationOffer,
  getMobileCollaborationProposal,
  importMobileCollaborationOffer,
  listMobileCollaborationClients,
  listMobileCollaborationOffers,
  listMobileCollaborationProposals,
  createMobileCollaborationProposal,
  postMobileCollaborationMessage,
  reportMobileCollaborationProposal,
  setMobileCollaborationBlock,
  setMobileCollaborationProposalStatus,
  importMobileOwnerListing,
  listMobileOwnerListingComments,
  listMobileOwnerListings,
  listMobileOwnerPlaces,
  generateMobileOwnerReport,
  rewriteMobilePromotionText,
} from "./api.gen";
import { usePropertyActionsApi, type PropertyActionsApi } from "./property-actions-store";
import { usePromotionApi, type PromotionApi } from "./promotion-store";
import { usePortalHubApi, type PortalHubApi } from "./portal-hub-store";
import { usePlatformControlApi, type PlatformControlApi } from "./platform-control-store";
import { usePortalToolsApi, type PortalToolsApi } from "./portal-tools-store";
import { useCommToolsApi, type CommToolsApi } from "./comm-tools-store";
import { useSystemToolsApi, type SystemToolsApi } from "./system-tools-store";
import { samplePropertyPortals } from "./sample-portal-hub";
import { NO_OWNER_FILTERS, type OwnerComment, type OwnerFilters, ownerFilterInput, type OwnerListingDetail, type OwnerListingPage, type OwnerPlace, type OwnerSource, ownerProblem, type OwnerProblem, ownerProblemKind } from "./owner-listings";
import type { Activity, ActivityFields, ActivityStatus, Agent, AlertDraft, AlertStatus, MatchAlert, MatchPair } from "./agenda";
import type { ClientRequest, Contact, ContactDetail, ContactFields, RequestDetail, RequestFields } from "./clients";
import type { Deal, Lead, LeadDetail, Profile, Property, PropertyDetail, PropertyListItem, Stage, StageCounts } from "./data";
import { leadMatches, placeInStage, shiftCounts } from "./leads";
import type { HabiApproval, HabiContext, HabiDecision, HabiHistory, HabiStart, HabiTurn } from "./habi";
import type { AiOverview, Autofill, CallNote, DescriptionChoice, LeadAi, ListingCheck, Proposal, Suggestions } from "./ai";
import { matchWaiting, type MatchWaiting } from "./home";
import { type InboxCounts, NO_COUNTS, type Notice } from "./inbox";
import type { NoticeTab, PortalDay, PortalNotices } from "./notices";
import { emptyFields, type ExtraOutcome, type LocalityChoice, type PortalOutcome, type PropertyFields, type PropertyForm, type PropertyPhoto, type PropertyPortals, type StatusChoice } from "./listing";
import { BackendUnavailableError, isBackendAvailable } from "./lovable-api";
import { type PickedPhoto, sendPhoto } from "./photo-pick";
import { ARGUS_CACHE_MS, type ArgusDetail, type ArgusFilters, type ArgusPage, type ArgusPlace, type ArgusPlaceKind, type ArgusPropertyType, argusSearchInput, type ArgusStatus, freshAnswer, NO_ARGUS_FILTERS, type OwnerTab } from "./argus";
import { type ContractContactPrefill, type ContractDraft, type ContractForm, type ContractPropertyPrefill, type DocType, type DraftCheck, type IdentityScan, type InventoryItem, readContractForm, readPropertyPrefill, readScan } from "./contract-new";
import type { IdPhoto } from "./id-photo-types";
import { CONTRACT_KNOWS, type ContractDetail, type ContractFilters, contractFilterInput, type ContractLink, type ContractList, contractProblem, NO_CONTRACT_FILTERS } from "./contracts";
import { RESERVATION_FORM_KNOWS, type ReservationAnswer, type ReservationDraft, type ReservationInfo, type ReservationValues } from "./reservation-new";
import { sampleReservationCheck, sampleReservationForm } from "./sample-reservation";
import { problemKind, problemText, serverSentence } from "./problems";
import { sampleReservationCreate, sampleReservationProperty, sampleContractCheck, sampleContractContact, sampleContractCreate, sampleContractForm, sampleContractInventory, sampleContractProperties, sampleContractProperty, sampleContractScan } from "./sample-data";
import { sampleAcp, sampleAcpCreate, sampleAcpForm, sampleAcpList, sampleAcpNewVersion, sampleAcpOverride, sampleAcpReport, sampleAcpReports, sampleAcpReportUrl, sampleAcpRerun, sampleAcpReview, sampleAcpVersions } from "./sample-data";
import { sampleAgencySettings, sampleAgencySettingsSave, sampleTeam, sampleTeamInvite, sampleTeamMember, sampleTeamSetActive, sampleTicket, sampleTicketCreate, sampleTicketReply, sampleTickets } from "./sample-admin";
import { adminProblem, type AgencySettings, IMAGE_TOO_BIG, imageProblem, SaidProblem, type Team, type TeamMemberDetail, type Ticket, type TicketImage, type TicketLimits, type Tickets } from "./admin";
import { sampleClips, sampleFloorPlan, sampleFloorPlanDelete, sampleFloorPlans, sampleFloorPlanStart, sampleStudio, sampleStudioDelete, sampleStudioRefresh, sampleStudioStart } from "./sample-media";
import { type Clips, type FloorPlan, type FloorPlans, mediaProblem, type Studio, type StudioItem } from "./media";
import { sampleCommission, sampleCommissionForm, sampleCommissionReport, sampleCommissions, sampleCommissionSave, sampleCommissionStatus, sampleGoals, sampleGoalSave, sampleReports } from "./sample-results";
import { type CommissionDetail, type CommissionFilters, type CommissionForm, commissionListInput, type CommissionReport, commissionReportInput, type CommissionSave, type CommissionsPage, type CommissionStatus, type Currency, type Goals, type GoalSave, type ReportFilters, type Reports, reportsInput, resultsProblem } from "./results";
import { type AcpDetail, type AcpForm, acpListInput, type AcpOverride, type AcpPage, acpProblem, type AcpReports, type AcpVersions } from "./acp";
import { sampleDevelopment, sampleDevelopmentAllocate, sampleDevelopmentCandidates, sampleDevelopmentPortals, sampleDevelopmentPortalsSave, sampleDevelopmentResume, sampleDevelopments, sampleDevelopmentSave, sampleDevelopmentsResync, sampleDevelopmentStoria, sampleDevelopmentUnits } from "./sample-data";
import { type DevelopmentCandidate, type DevelopmentDetail, type DevelopmentFilters, type DevelopmentForm, type DevelopmentPage, type DevelopmentPortals, developmentFilterInput, developmentProblem, type DevelopmentResync, type DevelopmentUnitsPage, NO_DEVELOPMENT_FILTERS } from "./developments";
import { sampleActivities, samplePropertyDetail, sampleCollabBlock, sampleCollabReport, sampleCollabClients, sampleCollabImport, sampleCollabMessage, sampleCollabOffer, sampleCollabOffers, sampleCollabOverview, sampleCollabPropose, sampleCollabProposals, sampleCollabStatus, sampleCollabThread } from "./sample-data";
import { type CollabClient, type CollabFilters, collabFilterInput, type CollabImportResult, type CollabOfferDetail, type CollabOfferPage, type CollabOverview, collabProblem, type CollabProposals, type CollabTab, type CollabThread, NO_COLLAB_FILTERS } from "./collaboration";
import { sampleContractCancel, sampleContractDetail, sampleContractDocument, sampleContractList, sampleContractReview, sampleContractSend, sampleContractSignHere } from "./sample-data";
import type { PlatformDecision, PlatformHome, PlatformRegistration, PlatformRegistrationDecision, PlatformRegistrations, PlatformSubscriptionDecision, PlatformSubscriptions } from "./platform";
import type { AgencyFilter, Page, PlatformAgency, PlatformAgencyAction, PlatformAgencyChange, PlatformAgencyRow, PlatformPortalDecision, PlatformPortalRow, PlatformStats, PlatformTicket, PlatformTicketReplied, PlatformTicketRow, PlatformTicketStatus, PlatformUserActive, PlatformUserRow, PortalFilter, TicketFilter } from "./platform-admin";
import { samplePlatformAgencies, samplePlatformAgency, samplePlatformAgencyChange, samplePlatformPortalDecide, samplePlatformPortals, samplePlatformStats, samplePlatformTicket, samplePlatformTicketReply, samplePlatformTickets, samplePlatformTicketStatus, samplePlatformUserActive, samplePlatformUsers } from "./sample-platform-admin";
import { samplePlatformHome, samplePlatformProfile, samplePlatformRegistration, samplePlatformRegistrationDecide, samplePlatformRegistrations, samplePlatformSubscriptionDecide, samplePlatformSubscriptions } from "./sample-platform";
import { serverKeepsWorkspace, type Workspace, workspaceOf, workspaceToAsk } from "./workspace";
import { forgetAiConsent, rememberAiConsent, requireAiConsent, setAiConsentReader } from "./ai-consent-gate";
import { setWorkspaceChoice, workspaceChoice, workspaceChoiceReady } from "./workspace-store";
import { habiEventBytes, HABI_STOPPED_NOTE, runHabiStream, savedHabiAnswer, type HabiStreamEvent, type HabiStreamOutcome } from "./habi-stream";
import { isSamplePlatform, isSampleData, sampleAiOverview, sampleAutofill, sampleCallNote, sampleHabiStart, sampleHabiTurn, sampleCheck, sampleLeadAi, sampleArgusContact, sampleArgusListing, sampleArgusPage, sampleArgusPlaces, sampleArgusStatus, sampleArgusTypes, sampleOwnerComments, sampleOwnerListing, sampleOwnerPage, sampleOwnerPlaces, sampleSuggestions, sampleSummary, sampleNotices, sampleNoticePage, sampleContactDetail,
  sampleContacts, sampleLeads, sampleProfile, sampleProperties, sampleRequests, sampleStageCounts, sampleViewings } from "./sample-data";
import { startOfDay, type Viewing } from "./schedule";

/** What the first load is doing. `unavailable`: this copy of the app has no CRM to talk to. */
export type LoadState = "loading" | "ready" | "error" | "unavailable";

export type PropertyFilter = { q: string; deal: Deal | null };

/** MB1: the property record's actions come from `lib/property-actions-store.ts`; generating an owner report sends data to AI, so it stays here, behind the consent gate. */
type Store = StoreBase & PropertyActionsApi & PromotionApi & PortalHubApi & PlatformControlApi & PortalToolsApi & CommToolsApi & SystemToolsApi & { rewritePromotionText: (id: string, network: "facebook" | "instagram" | "whatsapp") => Promise<string> } & { generateOwnerReport: (id: string) => Promise<{ done: boolean; message: string }> };

type StoreBase = {
  state: LoadState;
  /** Why the load failed, in the agent's words. */
  problem: string | null;
  profile: Profile | null;
  reload: () => void;
  /**
   * Passes between the agency and the platform. The CRM changes the space of this session first; then everything read
   * in the other space is dropped and the new one loads. Rejects when the CRM did not change it.
   */
  switchWorkspace: (target: Workspace) => Promise<void>;
  /** Saves how Habi looks for this account. `first`: an answer to „Alege-ți asistentul”, remembered on the phone even when it does not get through. */
  saveHabi: (save: HabiSave, first?: boolean) => Promise<void>;

  properties: PropertyListItem[];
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
  /** Leads per stage, from the first page; null until the server sends them. */
  leadCounts: StageCounts | null;
  /** The stage chosen on the Lead-uri screen; null is „Toate”. Kept while the app is open. */
  leadStage: Stage | null;
  chooseLeadStage: (stage: Stage | null) => void;
  /** The leads of the chosen stage, held apart from `leads`. */
  stageLeads: Lead[];
  stageLeadsState: "loading" | "ready" | "error";
  stageLeadsMore: boolean;
  loadMoreStageLeads: () => void;
  lead: (id: string) => Lead | undefined;
  leadDetail: (id: string) => LeadDetail | undefined;
  loadLead: (id: string) => Promise<void>;
  addLead: (input: { name: string; phone: string; wants: string }) => Promise<Lead>;
  removeLead: (id: string) => Promise<void>;
  setStage: (leadId: string, stage: Stage) => Promise<void>;
  addNote: (leadId: string, text: string) => Promise<void>;

  viewings: Viewing[];
  setViewingDone: (id: string, done: boolean) => Promise<void>;

  /** Contacts and requests load when the Clienți tab first opens. */
  clientsState: LoadState | "idle";
  clientsProblem: string | null;
  loadClients: () => void;
  contacts: Contact[];
  contactQuery: string;
  contactsLoading: boolean;
  contactsMore: boolean;
  searchContacts: (q: string) => void;
  loadMoreContacts: () => void;
  contactDetail: (id: string) => ContactDetail | undefined;
  loadContact: (id: string) => Promise<void>;
  /** `id` null adds a contact; otherwise only the fields given change. */
  saveContact: (id: string | null, fields: ContactFields & { firstName?: string }) => Promise<ContactDetail>;
  requests: ClientRequest[];
  requestsMore: boolean;
  loadMoreRequests: () => void;
  requestDetail: (id: string) => RequestDetail | undefined;
  loadRequest: (id: string) => Promise<void>;
  saveRequest: (id: string | null, fields: RequestFields) => Promise<RequestDetail>;

  /** Matches: the lists live on their screens; these read and change them in the CRM. */
  fetchMatchAlerts: (filter: { status?: AlertStatus; requestId?: string }) => Promise<MatchAlert[]>;
  setMatchAlertStatus: (id: string, status: AlertStatus) => Promise<void>;
  matchAlertDraft: (id: string, regenerate: boolean) => Promise<AlertDraft>;
  fetchMatches: (filter: { minScore?: number; requestId?: string; propertyId?: string; mine?: boolean }) => Promise<MatchPair[]>;
  /** Saves a match as a lead for the request's agent. */
  saveMatchLead: (requestId: string, propertyId: string) => Promise<Lead>;

  /** Calendar and activities. `agendaVersion` grows whenever one changes, so open lists read again. */
  agendaVersion: number;
  fetchActivities: (filter: ActivityFilter) => Promise<{ activities: Activity[]; hasMore: boolean }>;
  activity: (id: string) => Activity | undefined;
  /** `id` null adds an activity; otherwise only the fields given change. */
  saveActivity: (id: string | null, fields: ActivityFields) => Promise<Activity>;
  removeActivity: (id: string) => Promise<void>;
  fetchAgents: () => Promise<Agent[]>;

  /** Adding, editing, photographing and publishing a property, with the site's own rules. */
  fetchPropertyForm: (id: string) => Promise<PropertyForm>;
  /** `id` null adds a property as a draft; the answer is its id. */
  saveProperty: (id: string | null, fields: PropertyFields) => Promise<string>;
  /** The answer is how many portals the property is being taken off. */
  setPropertyStatus: (id: string, status: StatusChoice) => Promise<number>;
  fetchPropertyPhotos: (id: string) => Promise<PropertyPhoto[]>;
  addPropertyPhoto: (id: string, photo: PickedPhoto) => Promise<PropertyPhoto[]>;
  setPropertyCover: (id: string, photoId: string) => Promise<PropertyPhoto[]>;
  removePropertyPhoto: (id: string, photoId: string) => Promise<PropertyPhoto[]>;
  fetchPropertyPortals: (id: string) => Promise<PropertyPortals>;
  /** `extras` are the changed ticks of the cards before the portals; an older server ignores them and answers without theirs. */
  publishProperty: (id: string, checks: { portalId: string; enabled: boolean }[], extras?: { id: string; enabled: boolean }[]) => Promise<{ results: PortalOutcome[]; extras: ExtraOutcome[] }>;
  findLocalities: (q: string) => Promise<LocalityChoice[]>;
  /** Contacts by name or phone, for choosing a property's owner. */
  findContacts: (q: string) => Promise<Contact[]>;
  /** The leads that answer a search, the newest first, and whether the server has more of them. */
  findLeads: (q: string) => Promise<{ leads: Lead[]; hasMore: boolean }>;

  /** Unread notifications, new leads and new matches, for the badges; read again when the app comes forward. */
  inbox: InboxCounts;
  /** Whether the CRM has answered the counts at least once since sign-in; until then the figures of Acasă show „–”. */
  inboxReady: boolean;
  /** What „Te așteaptă” says beyond the counts. */
  waiting: WaitingState;
  refreshInbox: () => void;
  /** One page of a list of the Notificări screen. `portal` is null on an older server, past the first page and on the portal list. */
  fetchNotifications: (offset: number, filter: NoticeTab) => Promise<{ notifications: Notice[]; hasMore: boolean; portal: PortalNotices | null; portalDays: PortalDay[] | null }>;
  /** Without ids, every unread notification. */
  markNotificationsRead: (ids?: string[]) => Promise<void>;

  /** „Turul cu Habi”: whether it starts by itself and the parts seen. Fails on a server older than the tour. */
  fetchHabiTour: () => Promise<NonNullable<TourServer>>;
  /** The tour started, was put off, or a part was seen to the end. Changes nothing but the account's own progress. */
  markHabiTour: (mark: MarkMobileHabiTourInput) => Promise<NonNullable<TourServer>>;

  /** The agreement for AI of the signed-in account, with the text the CRM wrote for it. */
  fetchAiConsent: () => Promise<GetMobileAiConsentOutput>;
  /** Gives or withdraws the agreement; `version` is the text the agent read. */
  saveAiConsent: (accept: boolean, version: string) => Promise<GetMobileAiConsentOutput>;
  /** „Șterge contul”: what it means for this account, then the request itself. Nothing is kept on the phone. */
  fetchAccountDeletion: () => Promise<GetMobileAccountDeletionOutput>;
  requestAccountDeletion: (input: RequestMobileAccountDeletionInput) => Promise<RequestMobileAccountDeletionOutput>;

  /** AI on a listing's title and description. A proposal is only shown; nothing is saved until the agent saves. */
  fetchAiOverview: () => Promise<AiOverview>;
  fetchPropertyTexts: (id: string) => Promise<{ title: string; description: string }>;
  proposeDescription: (id: string, choice: DescriptionChoice) => Promise<Proposal>;
  correctText: (field: "title" | "description", text: string) => Promise<{ text: string; note: string | null }>;
  savePropertyTexts: (id: string, texts: { title: string; description: string }) => Promise<void>;
  /** The listing check by the site's fixed rules; reads only. */
  fetchListingCheck: (id: string) => Promise<ListingCheck>;
  /** AI suggestions for a listing: proposals only, nothing is saved. */
  suggestListing: (id: string) => Promise<Suggestions>;
  /** The last AI analysis of a lead: score, proposed reply and the request found in the conversation. */
  fetchLeadAi: (id: string) => Promise<LeadAi>;
  /** Runs the analysis again. Nothing is sent to the client and the lead is not changed. */
  analyzeLead: (id: string, source: "lead" | "note") => Promise<LeadAi>;
  /** Saves the ticked proposals into the lead's request. */
  confirmLeadRequest: (id: string, insightId: string, fields: string[]) => Promise<LeadAi>;
  summarizeContact: (id: string) => Promise<string>;
  /** Habi as a conversation: whether the agency has it on, and the suggestions for the screen it was opened from. */
  fetchHabi: (context: HabiContext) => Promise<HabiStart>;
  /** One message to Habi. A proposed action runs only after `decideHabi` approves it. */
  sendHabi: (context: HabiContext, message: string, conversationId: string | null) => Promise<HabiTurn>;
  /**
   * The same message, with the answer shown as it is written: `live` gets the state and the text, `stopped` says the
   * agent pressed „Oprește”. Falls back to `sendHabi`'s path on an older server; after a dropped connection it asks
   * for the saved answer instead of sending the question again.
   */
  streamHabi: (
    context: HabiContext,
    message: string,
    ids: { turnId: string; conversationId: string | null; newConversationId: string | null },
    live: { onEvent: (event: HabiStreamEvent) => void; stopped: () => boolean; signal: AbortSignal },
  ) => Promise<HabiStreamOutcome<HabiTurn>>;
  stopHabi: (turnId: string) => Promise<void>;
  decideHabi: (approval: Pick<HabiApproval, "source" | "runId">, approved: boolean) => Promise<HabiDecision>;
  fetchHabiHistory: () => Promise<HabiHistory>;
  fetchHabiConversation: (id: string) => Promise<{ id: string; mine: boolean; content: string }[]>;
  /** „Anunț din poze și voce”: proposals only; nothing is written. */
  proposeAutofill: (id: string, text: string, withPhotos: boolean) => Promise<Autofill>;
  /** Writes the ticked values into the listing; returns the names of the ones refused. */
  saveAutofill: (id: string, values: Record<string, Autofill["fields"][number]["value"]>, overrides: string[]) => Promise<string[]>;
  /** A call note read by AI: proposals only. */
  analyzeCallNote: (entity: CallEntity, text: string) => Promise<CallNote>;
  fetchCallRequests: (entity: CallEntity) => Promise<{ id: string; title: string }[]>;
  confirmCallRequest: (entity: CallEntity, requestId: string | null, text: string, values: Record<string, CallNote["changes"][number]["value"]>, fields: string[]) => Promise<void>;

  /** Anunțuri particulari (MAP Habitoo). The filters are kept while the app is open. */
  ownerFilters: OwnerFilters;
  setOwnerFilters: (filters: OwnerFilters) => void;
  /** The choices of the „Sursă” filter, as the server last sent them with a list page. */
  ownerSources: OwnerSource[];
  fetchOwnerListings: (filters: OwnerFilters, page: number) => Promise<OwnerListingPage>;
  fetchOwnerListing: (id: string) => Promise<OwnerListingDetail>;
  /** One level of „Localități și zone”: the counties, what is under `parent`, or a search. */
  fetchOwnerPlaces: (ask: { q?: string; parent?: string }) => Promise<OwnerPlace[]>;
  fetchOwnerComments: (id: string) => Promise<OwnerComment[]>;
  addOwnerComment: (id: string, body: string) => Promise<OwnerComment>;
  /** The AI draft for the owner, by the site's rules and credits. Only the text comes back; nothing is sent. */
  draftOwnerApproach: (id: string) => Promise<string>;
  /** Imports the listing as a draft. `consent` is the agent's answer to „Ai obținut acordul proprietarului?”. */
  importOwnerListing: (id: string, consent: boolean) => Promise<{ propertyId: string; created: boolean; skippedPhotos: number }>;
  /** Contracte: the search and filters of the list, kept while the app is open. */
  /** Colaborare. The offers' filters and the open list are kept while the app is open; nothing of another agency is kept here. */
  collabFilters: CollabFilters;
  setCollabFilters: (filters: CollabFilters) => void;
  collabTab: CollabTab;
  setCollabTab: (tab: CollabTab) => void;
  /** Whether the agency takes part, and the choices of the filters, as on the site. The last answer stays in memory for the filters screen. */
  collabOverview: CollabOverview | null;
  fetchCollaboration: () => Promise<CollabOverview>;
  fetchCollabOffers: (filters: CollabFilters, offset: number) => Promise<CollabOfferPage>;
  fetchCollabOffer: (id: string) => Promise<CollabOfferDetail>;
  /** Asked only after the agent confirmed. A second press answers with the import the agency already has. */
  importCollabOffer: (id: string) => Promise<CollabImportResult>;
  findCollabClients: (q: string) => Promise<CollabClient[]>;
  fetchCollabProposals: () => Promise<CollabProposals>;
  proposeCollabClient: (offerId: string, client: CollabClient, message: string) => Promise<string>;
  fetchCollabThread: (id: string) => Promise<CollabThread>;
  sendCollabMessage: (id: string, body: string) => Promise<CollabThread>;
  setCollabStatus: (id: string, status: CollabThread["status"]) => Promise<CollabThread>;
  /** Reports the proposal to the Habitoo team as a ticket; the same `requestId` never opens two. */
  reportCollabProposal: (id: string, report: { reason: string; details?: string }, requestId: string) => Promise<{ ticketId: string; message: string }>;
  /** Blocks or unblocks the proposal's other agency; the server allows it only to the agency's administrator. */
  setCollabBlock: (id: string, blocked: boolean) => Promise<CollabThread>;
  /** Ansambluri: the search and status last chosen, kept while the app is open. */
  developmentFilters: DevelopmentFilters;
  setDevelopmentFilters: (filters: DevelopmentFilters) => void;
  fetchDevelopments: (filters: DevelopmentFilters, offset: number) => Promise<DevelopmentPage>;
  fetchDevelopment: (id: string) => Promise<DevelopmentDetail>;
  saveDevelopment: (id: string, changes: Partial<DevelopmentForm>) => Promise<DevelopmentDetail>;
  fetchDevelopmentUnits: (id: string, offset: number) => Promise<DevelopmentUnitsPage>;
  fetchDevelopmentPortals: (id: string) => Promise<DevelopmentPortals>;
  /** Sends only the changed ticks; a withdrawal comes back as a question until `confirmed`. */
  saveDevelopmentPortals: (id: string, changes: { portalKey: string; enabled: boolean }[], confirmed: boolean) => Promise<{ saved: boolean; message: string | null; question: string | null }>;
  resumeDevelopmentPortal: (id: string, portalKey: string) => Promise<{ started: boolean; message: string }>;
  requestDevelopmentStoria: (id: string, withdraw: boolean) => Promise<{ started: boolean; message: string }>;
  findDevelopmentCandidates: (id: string, q: string) => Promise<{ candidates: DevelopmentCandidate[]; max: number }>;
  /** Without `confirm` the answer is the question to ask; with it the allocation starts on the server. */
  allocateDevelopmentUnits: (id: string, propertyIds: string[], confirm: boolean) => Promise<{ started: boolean; message: string }>;
  resyncDevelopments: (mode: "check" | "start") => Promise<DevelopmentResync>;
  /** Comisioane, Obiective și Rapoarte: every figure comes computed by the CRM. */
  fetchCommissions: (filters: CommissionFilters, currency: Currency, offset: number) => Promise<CommissionsPage>;
  fetchCommission: (id: string) => Promise<CommissionDetail>;
  fetchCommissionForm: (from: { id?: string | null; contractId?: string | null; propertyId?: string | null }) => Promise<CommissionForm>;
  saveCommission: (input: CommissionSave) => Promise<{ id: string; message: string; repeated: boolean }>;
  setCommissionStatus: (id: string, status: CommissionStatus, collectedAt: string) => Promise<{ ok: boolean; message: string }>;
  fetchCommissionReport: (ask: { preset: string; from: string; to: string; agent: string; currency: Currency }) => Promise<CommissionReport>;
  fetchGoals: () => Promise<Goals>;
  saveGoal: (input: GoalSave) => Promise<{ id: string; message: string; repeated: boolean }>;
  fetchReports: (filters: ReportFilters) => Promise<Reports>;
  fetchAcpList: (q: string, offset: number, propertyId?: string | null) => Promise<AcpPage>;
  fetchAcpForm: (q: string, propertyId?: string | null) => Promise<AcpForm>;
  createAcp: (input: { propertyId: string; title: string; sources: Record<string, boolean> }) => Promise<{ id: string; message: string }>;
  fetchAcp: (id: string) => Promise<AcpDetail>;
  rerunAcp: (id: string) => Promise<{ ok: boolean; message: string }>;
  setAcpComparable: (id: string, key: string, override: AcpOverride) => Promise<{ ok: boolean; message: string }>;
  reviewAcp: (id: string) => Promise<{ ok: boolean; message: string }>;
  fetchAcpVersions: (id: string) => Promise<AcpVersions>;
  createAcpVersion: (id: string) => Promise<{ id: string; ok: boolean; message: string }>;
  fetchAcpReports: (id: string) => Promise<AcpReports>;
  generateAcpReport: (versionId: string, includeAppendix: boolean) => Promise<{ ok: boolean; message: string }>;
  /** The server's temporary address of a report's PDF; handed to the screen that asked and kept nowhere. */
  openAcpReport: (reportId: string) => Promise<{ url: string }>;
  /** Studio AI as the CRM sends it: operations with their cost, the credits left and the agency's results. Kept only by the screen. */
  fetchStudio: () => Promise<Studio>;
  /** Sends the photograph when there is one, then starts; the same `requestId` never starts or charges twice. */
  startStudio: (input: { requestId: string; kind: string; prompt: string; photo: PickedPhoto | null }, onStage?: (stage: "upload" | "start") => void) => Promise<{ item: StudioItem; message: string }>;
  refreshStudioItem: (id: string) => Promise<{ item: StudioItem }>;
  deleteStudioItem: (id: string) => Promise<{ ok: boolean; message: string }>;
  fetchFloorPlans: () => Promise<FloorPlans>;
  startFloorPlan: (input: { requestId: string; photo: PickedPhoto }, onStage?: (stage: "upload" | "start") => void) => Promise<{ item: FloorPlan; message: string }>;
  fetchFloorPlan: (id: string) => Promise<{ item: FloorPlan }>;
  deleteFloorPlan: (id: string) => Promise<{ ok: boolean; message: string }>;
  fetchClips: (page: number) => Promise<Clips>;
  fetchTeam: () => Promise<Team>;
  fetchTeamMember: (id: string) => Promise<TeamMemberDetail>;
  setTeamMemberActive: (id: string, active: boolean) => Promise<{ member: TeamMemberDetail; message: string }>;
  inviteAgent: (input: InviteMobileAgentInput) => Promise<{ message: string; repeated: boolean }>;
  fetchAgencySettings: () => Promise<AgencySettings>;
  /** Saves the changed fields and series; a newly chosen logo is uploaded first and saved with them. */
  saveAgencySettings: (input: Omit<SaveMobileAgencySettingsInput, "logoPath">, logo: PickedPhoto | null) => Promise<{ settings: AgencySettings; message: string }>;
  fetchTickets: () => Promise<Tickets>;
  /** The platform administrator's Acasă and requests; the CRM refuses every one of them to an agency account. */
  fetchPlatformHome: () => Promise<PlatformHome>;
  fetchPlatformRegistrations: () => Promise<PlatformRegistrations>;
  fetchPlatformRegistration: (id: string) => Promise<PlatformRegistration>;
  decidePlatformRegistration: (id: string, decision: PlatformDecision, reason: string) => Promise<PlatformRegistrationDecision>;
  fetchPlatformSubscriptions: () => Promise<PlatformSubscriptions>;
  decidePlatformSubscription: (id: string, decision: PlatformDecision, reason: string) => Promise<PlatformSubscriptionDecision>;
  /** The platform administrator's lists, read a page at a time, and what can be done from them. The CRM refuses them to an agency account. */
  fetchPlatformAgencies: (ask: { search: string; filter: AgencyFilter; offset: number }) => Promise<Page<PlatformAgencyRow>>;
  fetchPlatformAgency: (id: string) => Promise<PlatformAgency>;
  changePlatformAgency: (id: string, change: PlatformAgencyAction) => Promise<PlatformAgencyChange>;
  fetchPlatformUsers: (ask: { search: string; offset: number }) => Promise<Page<PlatformUserRow>>;
  setPlatformUserActive: (id: string, active: boolean) => Promise<PlatformUserActive>;
  fetchPlatformTickets: (ask: { filter: TicketFilter; offset: number }) => Promise<Page<PlatformTicketRow>>;
  fetchPlatformTicket: (id: string) => Promise<PlatformTicket>;
  replyPlatformTicket: (id: string, requestId: string, body: string) => Promise<PlatformTicketReplied>;
  setPlatformTicketStatus: (id: string, status: string) => Promise<PlatformTicketStatus>;
  fetchPlatformPortals: (ask: { filter: PortalFilter; offset: number }) => Promise<Page<PlatformPortalRow>>;
  decidePlatformPortal: (id: string, decision: PlatformDecision, reason: string) => Promise<PlatformPortalDecision>;
  fetchPlatformStats: () => Promise<PlatformStats>;
  fetchTicket: (id: string) => Promise<Ticket>;
  /** Opens a ticket: the pictures are measured and uploaded first, then the ticket is sent under the same key. */
  createTicket: (input: CreateMobileTicketInput, images: TicketImage[], limits: TicketLimits, onStage?: (stage: "upload" | "send") => void) => Promise<{ id: string; message: string; repeated: boolean }>;
  replyTicket: (input: { id: string; requestId: string; body: string }, images: TicketImage[], limits: TicketLimits, onStage?: (stage: "upload" | "send") => void) => Promise<{ ticket: Ticket; message: string; repeated: boolean }>;
  contractFilters: ContractFilters;
  setContractFilters: (filters: ContractFilters) => void;
  /** The contracts the agent sees on the site too, with the filter choices and their names. */
  fetchContracts: (filters: ContractFilters) => Promise<ContractList>;
  fetchContract: (id: string) => Promise<ContractDetail>;
  /** The PDF's temporary address, asked at each tap. Never kept: not in the store, not on the phone. */
  openContractDocument: (id: string) => Promise<{ url: string; signed: boolean; validMinutes: number }>;
  /** „Trimite la semnat”, by the site's checks. The links come back once and live only on the screen that asked. */
  sendContract: (id: string, partyIds: string[]) => Promise<ContractLink[]>;
  /** „Semnează pe loc”: the signing page of one party, handed straight to the in-app browser and kept nowhere. */
  signContractHere: (id: string, partyId: string) => Promise<string>;
  setContractReview: (id: string, verified: boolean) => Promise<void>;
  cancelContract: (id: string) => Promise<void>;
  /** „Contract nou”: the form with the site's types, choices and defaults; what it was opened from comes filled in. */
  fetchContractForm: (from: { propertyId?: string; contactId?: string; leadId?: string }) => Promise<ContractForm>;
  findContractProperties: (q: string) => Promise<{ id: string; label: string }[]>;
  fetchContractProperty: (id: string) => Promise<ContractPropertyPrefill>;
  fetchContractContact: (id: string) => Promise<ContractContactPrefill>;
  /** Reads the ID from photographs held only in memory. Nothing of them is kept, here or in the CRM. */
  scanContractIdentity: (ask: { contactId?: string; images: IdPhoto[]; certificate?: IdPhoto; docType?: DocType }) => Promise<IdentityScan>;
  /** The final check: what stops the creation and what is good to know, without creating anything. */
  checkContractDraft: (draft: ContractDraft) => Promise<DraftCheck>;
  createContract: (draft: ContractDraft) => Promise<{ id: string; warning: string | null }>;
  saveContractInventory: (id: string, items: InventoryItem[]) => Promise<void>;
  /** „Contract de rezervare”: the form with the site's steps, choices and defaults. Like „Contract nou”, it is never kept here. */
  fetchReservationForm: (from: { propertyId?: string; leadId?: string }) => Promise<ReservationInfo>;
  /** What the chosen property fills in, by the site's rule: what the agent typed stays. */
  fillReservationProperty: (ask: { propertyId: string; form: ReservationValues; fill: Record<string, string | undefined> }) => Promise<{ id: string; label: string; form: ReservationValues; fill: Record<string, string | undefined> }>;
  /** The text of the contract, what is missing, the equivalent in lei and the warnings, for what is filled in now. */
  checkReservation: (draft: ReservationDraft) => Promise<ReservationAnswer>;
  createReservation: (draft: ReservationDraft) => Promise<{ id: string; warning: string | null }>;
  /** Which list of Anunțuri particulari is open: MAP Habitoo or Argus. Kept while the app is open. */
  ownerTab: OwnerTab;
  setOwnerTab: (tab: OwnerTab) => void;
  argusFilters: ArgusFilters;
  setArgusFilters: (filters: ArgusFilters) => void;
  /** Whether the agency has Argus connected, and who can connect it. Never the key or the token. */
  fetchArgusStatus: () => Promise<ArgusStatus>;
  /** A live Argus search. The same search within five minutes is answered from memory, as on the site. */
  fetchArgusListings: (filters: ArgusFilters, page: number, fresh?: boolean) => Promise<ArgusPage>;
  fetchArgusListing: (id: string) => Promise<ArgusDetail>;
  /** The owner's phones. Asked from Argus only when the agent taps „Arată telefon”. */
  fetchArgusContact: (id: string) => Promise<string[]>;
  fetchArgusPlaces: (kind: ArgusPlaceKind, ask: { countyId?: number; cityId?: number; q?: string }) => Promise<ArgusPlace[]>;
  fetchArgusTypes: () => Promise<ArgusPropertyType[]>;
  draftArgusApproach: (id: string) => Promise<string>;
};

export type CallEntity = { kind: "contact" | "lead"; id: string };
export type ActivityFilter = { from?: string; to?: string; status?: ActivityStatus; mine?: boolean; newestFirst?: boolean; offset?: number };

const StoreContext = createContext<Store | null>(null);
/** The signed-in account, known from the session before the CRM answers and when it cannot (no internet). */
const AccountContext = createContext<string | null>(null);

/** The account whose things are kept on this phone: the profile's once the CRM answered, else the session's. */
export function useAccountId(): string | null {
  const store = useContext(StoreContext);
  const session = useContext(AccountContext);
  return store?.profile?.userId ?? session;
}

const NO_FILTER: PropertyFilter = { q: "", deal: null };

/** What „Te așteaptă” says beyond the counts: whom the new matches are for. Null until asked. */
export interface WaitingState {
  matches: MatchWaiting | null;
}
const NO_WAITING: WaitingState = { matches: null };

// One rule for every failed request (lib/problems.ts): the CRM's Romanian sentence, else a short text for the situation.
export { problemText, serverSentence };

/** Why an Anunțuri particulari screen could not load: no internet, no access, gone, or something else. */
export function ownerLoadProblem(error: unknown, what: "list" | "listing"): OwnerProblem {
  if (error instanceof BackendUnavailableError) return ownerProblem("preview", what);
  if (error instanceof ApiError) return ownerProblem(ownerProblemKind(error.status), what, serverSentence(error));
  // No answer at all: the request never reached the CRM.
  return ownerProblem(ownerProblemKind(null), what);
}

/** Why an Ansambluri screen could not load. */
export function resultsLoadProblem(error: unknown, what: Parameters<typeof resultsProblem>[1]): OwnerProblem {
  return resultsProblem(problemKind(error), what, serverSentence(error));
}

/** Why an Agenți, Setări agenție or Tichete screen could not load. */
export function adminLoadProblem(error: unknown, what: Parameters<typeof adminProblem>[1]): OwnerProblem {
  return adminProblem(problemKind(error), what, serverSentence(error));
}

/** Why an administrator's screen could not load: the CRM's sentence when it wrote one (a refusal to an agency account), else a short text per situation. */
export function platformLoadProblem(error: unknown, what: "requests" | "request"): OwnerProblem {
  const found = problemKind(error);
  const kind: OwnerProblem["kind"] = found === "offline" || found === "access" || found === "session" || found === "preview" ? found : found === "missing" ? "gone" : "server";
  const title =
    kind === "offline" ? "Fără internet" : kind === "access" ? "Fără acces" : kind === "session" ? "Sesiune expirată" : kind === "gone" ? "Cererea nu mai există" : kind === "preview" ? "Previzualizare fără date" : what === "request" ? "Cererea nu a putut fi încărcată" : "Cererile nu au putut fi încărcate";
  return { kind, title, message: serverSentence(error) ?? problemText(error, "Verifică internetul și încearcă din nou."), retry: kind !== "access" && kind !== "gone" && kind !== "preview" };
}

/** Why an administrator's list or sheet could not load: `failed` is the screen's own title, `gone` what it says about a row that no longer exists. */
export function platformProblem(error: unknown, failed: string, gone = "Nu mai există"): OwnerProblem {
  const found = problemKind(error);
  const kind: OwnerProblem["kind"] = found === "offline" || found === "access" || found === "session" || found === "preview" ? found : found === "missing" ? "gone" : "server";
  const title = kind === "offline" ? "Fără internet" : kind === "access" ? "Fără acces" : kind === "session" ? "Sesiune expirată" : kind === "gone" ? gone : kind === "preview" ? "Previzualizare fără date" : failed;
  return { kind, title, message: serverSentence(error) ?? problemText(error, "Verifică internetul și încearcă din nou."), retry: kind !== "access" && kind !== "gone" && kind !== "preview" };
}

/** What a failed send says: the phone's own sentence (a picture too large), else the CRM's, else the screen's. */
export function adminActionProblem(error: unknown, fallback: string): string {
  return error instanceof SaidProblem ? error.message : problemText(error, fallback);
}

/** Why a Studio AI, Floor Planner or „Clipurile mele” screen could not load. */
export function mediaLoadProblem(error: unknown, what: "studio" | "plans" | "clips"): OwnerProblem {
  return mediaProblem(problemKind(error), what, serverSentence(error));
}

export function acpLoadProblem(error: unknown, what: "list" | "analysis" | "form" | "versions" | "reports"): OwnerProblem {
  return acpProblem(problemKind(error), what, serverSentence(error));
}

export function developmentLoadProblem(error: unknown, what: "list" | "development" | "portals" | "resync"): OwnerProblem {
  return developmentProblem(problemKind(error), what, serverSentence(error));
}

/** Why a Colaborare screen could not load. */
export function collabLoadProblem(error: unknown, what: "offers" | "offer" | "proposals" | "proposal"): OwnerProblem {
  return collabProblem(problemKind(error), what, serverSentence(error));
}

/** Why a Contracte screen could not load. */
export function contractLoadProblem(error: unknown, what: "list" | "contract"): OwnerProblem {
  if (error instanceof BackendUnavailableError) return contractProblem("preview", what);
  if (error instanceof ApiError) return contractProblem(ownerProblemKind(error.status), what, serverSentence(error));
  return contractProblem(ownerProblemKind(null), what);
}

/** What a refused action says: the CRM's own sentence when it wrote one, else the situation, else what the screen says. */
export function ownerActionProblem(error: unknown, fallback: string): string {
  return problemText(error, fallback);
}

type RawViewing = Awaited<ReturnType<typeof listMobileViewings>>["viewings"][number];
const toViewing = (raw: RawViewing): Viewing => ({ ...raw, at: new Date(raw.at) });

export function StoreProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const [state, setState] = useState<LoadState>("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [properties, setProperties] = useState<PropertyListItem[]>([]);
  const [propertyFilter, setPropertyFilter] = useState<PropertyFilter>(NO_FILTER);
  const [propertiesLoading, setPropertiesLoading] = useState(false);
  const [propertiesMore, setPropertiesMore] = useState(false);
  const [propertyIndex, setPropertyIndex] = useState<Record<string, Property>>({});
  const [propertyDetails, setPropertyDetails] = useState<Record<string, PropertyDetail>>({});
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadsMore, setLeadsMore] = useState(false);
  const [leadDetails, setLeadDetails] = useState<Record<string, LeadDetail>>({});
  const [leadCounts, setLeadCounts] = useState<StageCounts | null>(null);
  const [leadStage, setLeadStage] = useState<Stage | null>(null);
  const [stageLeads, setStageLeads] = useState<Lead[]>([]);
  const [stageLeadsMore, setStageLeadsMore] = useState(false);
  const [stageLeadsState, setStageLeadsState] = useState<"loading" | "ready" | "error">("ready");
  const leadStageRef = useRef<Stage | null>(null);
  const stageTurn = useRef(0);
  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [clientsState, setClientsState] = useState<LoadState | "idle">("idle");
  const [clientsProblem, setClientsProblem] = useState<string | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactQuery, setContactQuery] = useState("");
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsMore, setContactsMore] = useState(false);
  const [contactDetails, setContactDetails] = useState<Record<string, ContactDetail>>({});
  const [requests, setRequests] = useState<ClientRequest[]>([]);
  const [requestsMore, setRequestsMore] = useState(false);
  const [requestDetails, setRequestDetails] = useState<Record<string, RequestDetail>>({});
  const [activityIndex, setActivityIndex] = useState<Record<string, Activity>>({});
  const [agendaVersion, setAgendaVersion] = useState(0);
  const [inbox, setInbox] = useState<InboxCounts>(NO_COUNTS);
  const [inboxReady, setInboxReady] = useState(false);
  const [waiting, setWaiting] = useState<WaitingState>(NO_WAITING);
  const waitingKey = useRef("");
  const agentsCache = useRef<Agent[] | null>(null);
  const contactSearch = useRef(0);
  const contactQueryRef = useRef("");
  const clientsLoaded = useRef(false);

  // Answers that arrive after the agent signed out, or after a newer search, are dropped.
  const session = useRef(0);
  const search = useRef(0);
  const filterRef = useRef(NO_FILTER);
  const busy = useRef({ properties: false, leads: false, stageLeads: false, contacts: false, requests: false });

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
    if (offset === 0 && page.stageCounts) setLeadCounts(page.stageCounts);
  }, []);

  // The list of one stage, read from the server and held apart from the general list.
  const fetchStageLeads = useCallback(async (stage: Stage, offset: number, quiet: boolean) => {
    if (stage === "__unknown__") return;
    const mine = session.current;
    const turn = offset === 0 ? ++stageTurn.current : stageTurn.current;
    const stale = () => mine !== session.current || turn !== stageTurn.current;
    if (offset === 0 && !quiet) {
      setStageLeads([]);
      setStageLeadsMore(false);
      setStageLeadsState("loading");
    }
    try {
      const page = await listMobileLeads({ offset, stage });
      if (stale()) return;
      setStageLeads((before) => (offset === 0 ? page.leads : [...before, ...page.leads.filter((l) => !before.some((b) => b.id === l.id))]));
      setStageLeadsMore(page.hasMore);
      if (page.stageCounts) setLeadCounts(page.stageCounts);
      setStageLeadsState("ready");
    } catch {
      if (!stale() && offset === 0 && !quiet) setStageLeadsState("error");
    }
  }, []);

  const chooseLeadStage = useCallback(
    (stage: Stage | null) => {
      leadStageRef.current = stage;
      stageTurn.current += 1;
      setLeadStage(stage);
      setStageLeadsMore(false);
      if (!stage || isSampleData() || !isBackendAvailable()) {
        setStageLeads(stage ? leads.filter((l) => l.stage === stage) : []);
        setStageLeadsState("ready");
        return;
      }
      void fetchStageLeads(stage, 0, false);
    },
    [fetchStageLeads, leads],
  );

  const loadMoreStageLeads = useCallback(() => {
    const stage = leadStageRef.current;
    if (!stage || !stageLeadsMore || busy.current.stageLeads) return;
    busy.current.stageLeads = true;
    fetchStageLeads(stage, stageLeads.length, true).finally(() => {
      busy.current.stageLeads = false;
    });
  }, [fetchStageLeads, stageLeads.length, stageLeadsMore]);

  /** A lead moved, arrived (`from` null) or left (`lead` null): the numbers and the stage list follow at once. */
  const leadChanged = useCallback((lead: Lead | null, from: Stage | null, removedId?: string) => {
    setLeadCounts((counts) => shiftCounts(counts, from, lead?.stage ?? null));
    const stage = leadStageRef.current;
    if (stage) setStageLeads((list) => placeInStage(list, stage, lead, removedId));
  }, []);

  /** When a change cannot be followed locally, the numbers (and the stage list) are read again. */
  const refreshLeadCounts = useCallback(() => {
    if (isSampleData() || !isBackendAvailable()) return;
    const stage = leadStageRef.current;
    if (stage) {
      void fetchStageLeads(stage, 0, true);
      return;
    }
    const mine = session.current;
    listMobileLeads({ offset: 0, stage: "new" })
      .then((page) => {
        if (mine === session.current && page.stageCounts) setLeadCounts(page.stageCounts);
      })
      .catch(() => undefined);
  }, [fetchStageLeads]);

  const fetchContacts = useCallback(async (q: string, offset: number) => {
    const mine = session.current;
    const turn = offset === 0 ? ++contactSearch.current : contactSearch.current;
    setContactsLoading(true);
    try {
      const page = await listMobileContacts({ offset, ...(q.trim() ? { q: q.trim() } : {}) });
      if (mine !== session.current || turn !== contactSearch.current) return;
      setContacts((before) => (offset === 0 ? page.contacts : [...before, ...page.contacts.filter((c) => !before.some((b) => b.id === c.id))]));
      setContactsMore(page.hasMore);
    } finally {
      if (mine === session.current && turn === contactSearch.current) setContactsLoading(false);
    }
  }, []);

  const fetchRequests = useCallback(async (offset: number) => {
    const mine = session.current;
    const page = await listMobileRequests({ offset });
    if (mine !== session.current) return;
    setRequests((before) => (offset === 0 ? page.requests : [...before, ...page.requests.filter((r) => !before.some((b) => b.id === r.id))]));
    setRequestsMore(page.hasMore);
  }, []);

  const fetchClients = useCallback(
    async (quiet: boolean) => {
      const mine = session.current;
      if (isSampleData()) {
        setContacts(sampleContacts);
        setRequests(sampleRequests());
        setClientsState("ready");
        return;
      }
      if (!isBackendAvailable()) {
        setClientsState("unavailable");
        setClientsProblem("Datele agenției nu sunt disponibile în această previzualizare.");
        return;
      }
      if (!quiet) setClientsState("loading");
      try {
        await Promise.all([fetchContacts(contactQueryRef.current, 0), fetchRequests(0)]);
        if (mine !== session.current) return;
        clientsLoaded.current = true;
        setClientsProblem(null);
        setClientsState("ready");
      } catch (error) {
        if (mine !== session.current || quiet) return;
        setClientsProblem(problemText(error, "Nu am putut încărca clienții. Verifică internetul și încearcă din nou."));
        setClientsState("error");
      }
    },
    [fetchContacts, fetchRequests],
  );

  const load = useCallback(
    async (quiet: boolean) => {
      const mine = session.current;
      if (isSampleData()) {
        // Store screenshots: made-up records in place of the CRM and the signed-in account.
        const sample = sampleProperties();
        setProfile(isSamplePlatform() ? samplePlatformProfile : sampleProfile);
        setProperties(sample);
        remember(sample);
        setLeads(sampleLeads());
        setLeadCounts(sampleStageCounts());
        setViewings(sampleViewings());
        setProblem(null);
        setState("ready");
        return;
      }
      if (!isBackendAvailable()) {
        setState("unavailable");
        setProblem("Datele agenției nu sunt disponibile în această previzualizare.");
        return;
      }
      if (!quiet) setState("loading");
      try {
        let [me] = await Promise.all([getMobileProfile(), workspaceChoiceReady()]);
        if (mine !== session.current) return;
        // A new sign-in starts in the agency on the CRM: the space chosen on this phone is asked for again (DU1).
        const ask = workspaceToAsk(me, workspaceChoice(me.userId));
        if (ask) {
          try {
            await setMobileWorkspace({ workspace: ask });
            me = await getMobileProfile();
          } catch {
            // The CRM did not change it: the app stays where the CRM says, the agency.
          }
          if (mine !== session.current) return;
        }
        setProfile(me);
        rememberServerHabi(me.userId, me.habi);
        // The platform administrator's interface reads nothing of an agency: its screens ask the CRM themselves.
        if (workspaceOf(me, workspaceChoice(me.userId)) === "platform") {
          setProblem(null);
          setState("ready");
          return;
        }
        await Promise.all([fetchViewings(), fetchLeads(0), fetchProperties(filterRef.current, 0)]);
        if (leadStageRef.current) void fetchStageLeads(leadStageRef.current, 0, true);
        if (clientsLoaded.current) void fetchClients(true);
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
    [fetchClients, fetchLeads, fetchProperties, fetchStageLeads, fetchViewings, remember],
  );

  const [spaceTurn, setSpaceTurn] = useState(0);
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
    setLeadCounts(null);
    leadStageRef.current = null;
    stageTurn.current += 1;
    setLeadStage(null);
    setStageLeads([]);
    setStageLeadsMore(false);
    setStageLeadsState("ready");
    setViewings([]);
    contactSearch.current += 1;
    contactQueryRef.current = "";
    clientsLoaded.current = false;
    setClientsState("idle");
    setClientsProblem(null);
    setContacts([]);
    setContactQuery("");
    setContactsMore(false);
    setContactDetails({});
    setRequests([]);
    setRequestsMore(false);
    setRequestDetails({});
    setActivityIndex({});
    agentsCache.current = null;
    setProblem(null);
    setState("loading");
    if (!userId) {
      // Nothing of the account's Habi stays on the phone after it leaves.
      forgetHabi();
      forgetTour();
      return;
    }
    void load(false);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void load(true);
    });
    return () => subscription.remove();
  }, [userId, load, spaceTurn]);

  const reload = useCallback(() => void load(false), [load]);

  const switchWorkspace = useCallback(
    async (target: Workspace) => {
      const me = profile;
      if (!me) return;
      // With a CRM that keeps the space per session, it changes there first; a refusal leaves everything as it is.
      if (serverKeepsWorkspace(me) && isBackendAvailable() && !isSampleData()) await setMobileWorkspace({ workspace: target });
      setWorkspaceChoice(me.userId, target);
      // Nothing read in one space stays on screen in the other: the whole store starts again.
      setSpaceTurn((turn) => turn + 1);
    },
    [profile],
  );

  const habiUser = profile?.userId;
  const saveHabi = useCallback(
    async (save: HabiSave, first = false) => {
      if (!habiUser) throw new Error("no profile");
      const before = habiRaw();
      const { named } = readHabi(before, habiUser);
      // Shown at once; the CRM's answer follows.
      rememberHabiSave(habiUser, save);
      if (isSampleData()) return;
      try {
        const answer = await saveMobileHabiLook(habiSaveRequest(save, named));
        rememberServerHabi(habiUser, answer);
      } catch (error) {
        restoreHabi(before);
        if (first) rememberHabiSave(habiUser, { kind: "later" }, true);
        throw error;
      }
    },
    [habiUser],
  );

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
      if (isSampleData()) {
        const made = samplePropertyDetail(id);
        if (made) setPropertyDetails((all) => ({ ...all, [id]: made }));
        return;
      }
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
      if (isSampleData()) {
        // Made-up records have no server behind them: the page gets the sample lead, its property and no notes.
        const lead = sampleLeads().find((l) => l.id === id);
        if (lead) setLeadDetails((all) => ({ ...all, [id]: { ...lead, notes: [], property: sampleProperties().find((p) => p.id === lead.propertyId) ?? null } }));
        return;
      }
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
    if (mine === session.current) {
      setLeads((list) => [lead, ...list.filter((l) => l.id !== lead.id)]);
      leadChanged(lead, null);
    }
    return lead;
  }, [leadChanged]);

  const removeLead = useCallback(
    async (id: string) => {
      const mine = session.current;
      const known = leads.find((l) => l.id === id) ?? stageLeads.find((l) => l.id === id) ?? leadDetails[id];
      await removeMobileLead({ id });
      if (mine !== session.current) return;
      setLeads((list) => list.filter((l) => l.id !== id));
      setLeadDetails(({ [id]: _gone, ...rest }) => rest);
      if (known) leadChanged(null, known.stage, id);
      else {
        setStageLeads((list) => list.filter((l) => l.id !== id));
        refreshLeadCounts();
      }
    },
    [leadChanged, leadDetails, leads, refreshLeadCounts, stageLeads],
  );

  const setStage = useCallback(
    async (leadId: string, stage: Stage) => {
      if (stage === "__unknown__") return;
      const known = leads.find((l) => l.id === leadId) ?? stageLeads.find((l) => l.id === leadId) ?? leadDetails[leadId];
      const before = known?.stage;
      patchLead(leadId, { stage });
      if (known && before) leadChanged({ ...known, stage }, before);
      try {
        await setMobileLeadStage({ id: leadId, stage });
        if (!known) refreshLeadCounts();
      } catch (error) {
        if (before) patchLead(leadId, { stage: before });
        if (known && before) leadChanged({ ...known, stage: before }, stage);
        throw error;
      }
    },
    [leadChanged, leadDetails, leads, patchLead, refreshLeadCounts, stageLeads],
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

  const loadClients = useCallback(() => void fetchClients(clientsLoaded.current), [fetchClients]);

  const searchContacts = useCallback(
    (q: string) => {
      contactQueryRef.current = q;
      setContactQuery(q);
      fetchContacts(q, 0).catch(() => undefined);
    },
    [fetchContacts],
  );

  const loadMoreContacts = useCallback(() => {
    if (!contactsMore || busy.current.contacts) return;
    busy.current.contacts = true;
    fetchContacts(contactQueryRef.current, contacts.length)
      .catch(() => undefined)
      .finally(() => {
        busy.current.contacts = false;
      });
  }, [contacts.length, contactsMore, fetchContacts]);

  const loadMoreRequests = useCallback(() => {
    if (!requestsMore || busy.current.requests) return;
    busy.current.requests = true;
    fetchRequests(requests.length)
      .catch(() => undefined)
      .finally(() => {
        busy.current.requests = false;
      });
  }, [fetchRequests, requests.length, requestsMore]);

  const keepRequests = useCallback((list: ClientRequest[], prepend: boolean) => {
    setRequests((before) => {
      const known = new Set(before.map((r) => r.id));
      const updated = before.map((r) => list.find((next) => next.id === r.id) ?? r);
      return prepend ? [...list.filter((r) => !known.has(r.id)), ...updated] : updated;
    });
  }, []);

  const keepContact = useCallback(
    (detail: ContactDetail, prepend: boolean) => {
      setContactDetails((all) => ({ ...all, [detail.id]: detail }));
      setContacts((before) => (before.some((c) => c.id === detail.id) ? before.map((c) => (c.id === detail.id ? detail : c)) : prepend ? [detail, ...before] : before));
      // A renamed contact shows its new name on its requests too.
      keepRequests(detail.requests, false);
    },
    [keepRequests],
  );

  const loadContact = useCallback(
    async (id: string) => {
      const mine = session.current;
      if (isSampleData()) {
        const sample = sampleContactDetail(id);
        if (sample) setContactDetails((all) => ({ ...all, [sample.id]: sample }));
        return;
      }
      const detail = await getMobileContact({ id });
      if (mine === session.current) keepContact(detail, false);
    },
    [keepContact],
  );

  const saveContact = useCallback(
    async (id: string | null, fields: ContactFields & { firstName?: string }) => {
      const mine = session.current;
      const detail = id ? await updateMobileContact({ id, ...fields }) : await createMobileContact({ ...fields, firstName: fields.firstName ?? "" });
      if (mine === session.current) keepContact(detail, id === null);
      return detail;
    },
    [keepContact],
  );

  const keepRequest = useCallback(
    (detail: RequestDetail, prepend: boolean) => {
      setRequestDetails((all) => ({ ...all, [detail.id]: detail }));
      keepRequests([detail], prepend);
      const owner = detail.contact?.id;
      if (!owner) return;
      setContactDetails((all) => {
        const contact = all[owner];
        if (!contact) return all;
        const listed = contact.requests.some((r) => r.id === detail.id);
        return { ...all, [owner]: { ...contact, requests: listed ? contact.requests.map((r) => (r.id === detail.id ? detail : r)) : [detail, ...contact.requests] } };
      });
    },
    [keepRequests],
  );

  const loadRequest = useCallback(
    async (id: string) => {
      const mine = session.current;
      const detail = await getMobileRequest({ id });
      if (mine === session.current) keepRequest(detail, false);
    },
    [keepRequest],
  );

  const saveRequest = useCallback(
    async (id: string | null, fields: RequestFields) => {
      const mine = session.current;
      const detail = id ? await updateMobileRequest({ id, ...fields }) : await createMobileRequest({ ...fields, kind: fields.kind ?? "buy" });
      if (mine === session.current) keepRequest(detail, id === null);
      return detail;
    },
    [keepRequest],
  );

  const fetchMatchAlerts = useCallback(async (filter: { status?: AlertStatus; requestId?: string }) => {
    if (isSampleData()) return [];
    return (await listMobileMatchAlerts(filter)).alerts;
  }, []);

  const setMatchAlertStatus = useCallback(async (id: string, status: AlertStatus) => {
    await setMobileMatchAlertStatus({ id, status });
    // "Am trimis" adds an activity to the client's history.
    if (status === "sent") setAgendaVersion((n) => n + 1);
  }, []);

  const matchAlertDraft = useCallback((id: string, regenerate: boolean) => requireAiConsent().then(() => prepareMobileMatchAlertDraft({ id, ...(regenerate ? { regenerate } : {}) })), []);

  const fetchMatches = useCallback(async (filter: { minScore?: number; requestId?: string; propertyId?: string; mine?: boolean }) => {
    if (isSampleData()) return [];
    const { matches } = await listMobileMatches(filter);
    remember(matches.map((m) => m.property));
    return matches;
  }, [remember]);

  const saveMatchLead = useCallback(async (requestId: string, propertyId: string) => {
    const mine = session.current;
    const lead = await createMobileMatchLead({ requestId, propertyId });
    if (mine === session.current) {
      setLeads((list) => [lead, ...list.filter((l) => l.id !== lead.id)]);
      // The CRM may answer with a lead that already existed, so the numbers are read again rather than guessed.
      const stage = leadStageRef.current;
      if (stage) setStageLeads((list) => placeInStage(list, stage, lead));
      refreshLeadCounts();
    }
    return lead;
  }, [refreshLeadCounts]);

  const fetchActivities = useCallback(async (filter: ActivityFilter) => {
    if (isSampleData()) {
      const made = sampleActivities(filter);
      setActivityIndex((index) => ({ ...index, ...Object.fromEntries(made.activities.map((a) => [a.id, a])) }));
      return made;
    }
    const mine = session.current;
    const page = await listMobileActivities(filter);
    if (mine === session.current) setActivityIndex((index) => ({ ...index, ...Object.fromEntries(page.activities.map((a) => [a.id, a])) }));
    return page;
  }, []);

  const saveActivity = useCallback(
    async (id: string | null, fields: ActivityFields) => {
      const mine = session.current;
      const { kind, title, at } = fields;
      let saved: Activity;
      if (id) saved = await updateMobileActivity({ id, ...fields });
      else if (kind && title && at) saved = await createMobileActivity({ ...fields, kind, title, at });
      else throw new Error("An activity needs a kind, a title and a start");
      if (mine !== session.current) return saved;
      setActivityIndex((index) => ({ ...index, [saved.id]: saved }));
      setAgendaVersion((n) => n + 1);
      // Azi shows the viewings among them.
      fetchViewings().catch(() => undefined);
      return saved;
    },
    [fetchViewings],
  );

  const removeActivity = useCallback(
    async (id: string) => {
      const mine = session.current;
      await removeMobileActivity({ id });
      if (mine !== session.current) return;
      setActivityIndex(({ [id]: _gone, ...rest }) => rest);
      setAgendaVersion((n) => n + 1);
      fetchViewings().catch(() => undefined);
    },
    [fetchViewings],
  );

  const fetchAgents = useCallback(async () => {
    if (isSampleData()) return [];
    if (agentsCache.current) return agentsCache.current;
    const mine = session.current;
    const { agents } = await listMobileAgents();
    if (mine === session.current) agentsCache.current = agents;
    return agents;
  }, []);

  /** After a change made on the phone, the list and the open record read the CRM again. */
  const refreshProperty = useCallback(
    (id: string) => {
      loadProperty(id).catch(() => undefined);
      fetchProperties(filterRef.current, 0).catch(() => undefined);
    },
    [loadProperty, fetchProperties],
  );

  /** A deleted property leaves the lists at once. */
  const forgetProperty = useCallback((id: string) => {
    setProperties((before) => before.filter((property) => property.id !== id));
    setPropertyIndex(({ [id]: _gone, ...rest }) => rest);
    setPropertyDetails(({ [id]: _gone, ...rest }) => rest);
  }, []);
  const propertyActions = usePropertyActionsApi(refreshProperty, forgetProperty);
  const promotionApi = usePromotionApi();
  const portalHubApi = usePortalHubApi();
  const platformControlApi = usePlatformControlApi();
  const portalToolsApi = usePortalToolsApi();
  const commToolsApi = useCommToolsApi();
  const systemToolsApi = useSystemToolsApi();
  const rewritePromotionText = useCallback(async (id: string, network: "facebook" | "instagram" | "whatsapp") => (isSampleData() ? "Text de exemplu: în modul de exemplu nu se generează nimic." : (await requireAiConsent().then(() => rewriteMobilePromotionText({ id, network }))).text), []);
  const generateOwnerReport = useCallback(async (id: string) => (isSampleData() ? { done: true, message: "Raportul PDF este gata pentru revizuire." } : requireAiConsent().then(() => generateMobileOwnerReport({ id }))), []);

  const fetchPropertyForm = useCallback(
    async (id: string): Promise<PropertyForm> => {
      if (isSampleData()) {
        const sample = propertyIndex[id];
        return {
          ...emptyFields(),
          id,
          title: sample?.title ?? "",
          forSale: sample?.deal !== "rent",
          forRent: sample?.deal === "rent",
          salePrice: sample?.deal === "rent" ? null : (sample?.price ?? null),
          rentPrice: sample?.deal === "rent" ? (sample?.price ?? null) : null,
          rooms: sample?.rooms ?? null,
          usableSurface: sample?.area ?? null,
          district: sample?.zone ?? "",
          address: sample?.address ?? "",
          status: sample?.status ?? "active",
          reference: null,
          ownerName: null,
          missing: null,
        };
      }
      return getMobilePropertyForm({ id });
    },
    [propertyIndex],
  );

  const saveProperty = useCallback(
    async (id: string | null, fields: PropertyFields) => {
      const saved = id ? await updateMobileProperty({ id, ...fields }) : await createMobileProperty(fields);
      refreshProperty(saved.id);
      return saved.id;
    },
    [refreshProperty],
  );

  const setPropertyStatus = useCallback(
    async (id: string, status: StatusChoice) => {
      const out = await setMobilePropertyStatus({ id, status });
      refreshProperty(id);
      return out.withdrawals;
    },
    [refreshProperty],
  );

  const fetchPropertyPhotos = useCallback(async (id: string) => {
    if (isSampleData()) return [];
    return (await listMobilePropertyPhotos({ id })).photos;
  }, []);

  const addPropertyPhoto = useCallback(
    async (id: string, photo: PickedPhoto) => {
      const { path, uploadUrl } = await startMobilePropertyPhoto({ id });
      await sendPhoto(uploadUrl, photo);
      const { photos } = await addMobilePropertyPhoto({ id, path, width: Math.round(photo.width), height: Math.round(photo.height) });
      refreshProperty(id);
      return photos;
    },
    [refreshProperty],
  );

  const setPropertyCover = useCallback(
    async (id: string, photoId: string) => {
      const { photos } = await setMobilePropertyCover({ id, photoId });
      refreshProperty(id);
      return photos;
    },
    [refreshProperty],
  );

  const removePropertyPhoto = useCallback(
    async (id: string, photoId: string) => {
      const { photos } = await removeMobilePropertyPhoto({ id, photoId });
      refreshProperty(id);
      return photos;
    },
    [refreshProperty],
  );

  const fetchPropertyPortals = useCallback(async (id: string): Promise<PropertyPortals> => {
    if (isSampleData()) return samplePropertyPortals();
    return getMobilePropertyPortals({ id });
  }, []);

  const publishProperty = useCallback(
    async (id: string, checks: { portalId: string; enabled: boolean }[], extras: { id: string; enabled: boolean }[] = []) => {
      // Sample mode never reaches the CRM: nothing is published or withdrawn from a screenshot.
      if (isSampleData()) return { results: [] as PortalOutcome[], extras: [] as ExtraOutcome[] };
      const answer = await publishMobileProperty({ id, selections: checks, ...(extras.length > 0 ? { extras } : {}) });
      refreshProperty(id);
      const outcomes: unknown = (answer as { extras?: unknown }).extras;
      return { results: answer.results, extras: Array.isArray(outcomes) ? (outcomes as ExtraOutcome[]) : [] };
    },
    [refreshProperty],
  );

  const findLocalities = useCallback(async (q: string) => {
    if (isSampleData()) return [];
    return (await searchMobileLocalities({ q })).localities;
  }, []);

  const findContacts = useCallback(async (q: string) => {
    if (isSampleData()) return sampleContacts;
    return (await listMobileContacts({ ...(q.trim() ? { q: q.trim() } : {}) })).contacts;
  }, []);

  const findLeads = useCallback(async (q: string) => {
    if (isSampleData()) return { leads: sampleLeads().filter((lead) => leadMatches(lead, q)), hasMore: false };
    const page = await listMobileLeads({ q: q.trim() });
    // An older server ignores the search and sends its first page; checked again here, the answer is never wrong.
    return { leads: page.leads.filter((lead) => leadMatches(lead, q)), hasMore: page.hasMore };
  }, []);

  // The counts say how many wait; this says who. Asked again only when a count changes or the app comes forward.
  const loadWaiting = useCallback((counts: InboxCounts, force: boolean) => {
    const key = String(counts.newMatches);
    if (!force && key === waitingKey.current) return;
    waitingKey.current = key;
    const mine = session.current;
    if (counts.newMatches > 0) {
      listMobileMatchAlerts({ status: "new" })
        .then(async ({ alerts }) => {
          if (mine !== session.current) return;
          const matches = matchWaiting(alerts, []);
          setWaiting((before) => ({ ...before, matches }));
          // One request: the row names it, so its title is asked for too.
          const only = matches?.requests === 1 ? alerts[0]?.requestId : null;
          if (!only) return;
          const { title } = await getMobileRequest({ id: only });
          if (mine === session.current && title.trim()) setWaiting((before) => (before.matches?.requests === 1 ? { ...before, matches: { ...before.matches, title: title.trim() } } : before));
        })
        .catch(() => undefined);
    } else setWaiting((before) => (before.matches ? { ...before, matches: null } : before));
  }, []);

  const loadInbox = useCallback(
    (force: boolean) => {
      if (isSampleData()) {
        const fresh = sampleLeads().filter((lead) => lead.stage === "new");
        const oldest = fresh.map((lead) => lead.createdAt).sort()[0] ?? null;
        setInbox({ notifications: sampleNotices().filter((n) => !n.read).length, whatsapp: 0, whatsappConnected: false, newLeads: fresh.length, oldestNewLeadAt: oldest, newMatches: 3, toSign: sampleContractList(NO_CONTRACT_FILTERS).contracts.filter((c) => c.status === "pending_signature" || c.status === "partially_signed").length });
        setInboxReady(true);
        setWaiting({ matches: null });
        return;
      }
      if (!isBackendAvailable()) return;
      const mine = session.current;
      getMobileInboxCounts()
        .then((counts) => {
          if (mine !== session.current) return;
          setInbox(counts);
          setInboxReady(true);
          loadWaiting(counts, force);
        })
        .catch(() => undefined);
    },
    [loadWaiting],
  );
  const refreshInbox = useCallback(() => loadInbox(false), [loadInbox]);

  // The badges follow the CRM: on sign-in, when the app comes forward, and every minute while it is open.
  useEffect(() => {
    setInbox(NO_COUNTS);
    setInboxReady(false);
    setWaiting(NO_WAITING);
    waitingKey.current = "";
    if (!userId) return;
    loadInbox(true);
    const timer = setInterval(() => {
      if (AppState.currentState === "active") loadInbox(false);
    }, 60_000);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") loadInbox(true);
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [userId, loadInbox]);

  const fetchNotifications = useCallback(async (offset: number, filter: NoticeTab) => {
    if (isSampleData()) return offset === 0 ? sampleNoticePage(filter) : { notifications: [], hasMore: false, portal: null, portalDays: null };
    const mine = session.current;
    const page = await listMobileNotifications(offset > 0 ? { offset, filter } : { filter });
    if (mine === session.current) setInbox((before) => ({ ...before, notifications: page.unread }));
    return { notifications: page.notifications, hasMore: page.hasMore, portal: page.portal ?? null, portalDays: page.portalDays ?? null };
  }, []);

  const markNotificationsRead = useCallback(async (ids?: string[]) => {
    if (isSampleData()) return;
    const mine = session.current;
    const { unread } = await markMobileNotificationsRead(ids ? { ids } : {});
    if (mine === session.current) setInbox((before) => ({ ...before, notifications: unread }));
  }, []);

  // The made-up records of the store screenshots keep no progress and never start the tour by themselves.
  const fetchHabiTour = useCallback(async () => (isSampleData() ? { offer: false, done: [] } : getMobileHabiTour()), []);
  const markHabiTour = useCallback(async (mark: MarkMobileHabiTourInput) => (isSampleData() ? { offer: false, done: [] } : markMobileHabiTour(mark)), []);
  const fetchAiOverview = useCallback(async () => (isSampleData() ? sampleAiOverview : getMobileAiOverview()), []);
  const fetchAiConsent = useCallback(async () => {
    const answer = await getMobileAiConsent();
    rememberAiConsent(answer);
    return answer;
  }, []);
  const saveAiConsent = useCallback(async (accept: boolean, version: string) => {
    const answer = await setMobileAiConsent({ accept, version });
    rememberAiConsent(answer);
    return answer;
  }, []);
  // The gate in front of the functions with AI reads the agreement through the same operation; another account starts unknown.
  useEffect(() => {
    forgetAiConsent();
    setAiConsentReader(userId ? getMobileAiConsent : null);
    return () => setAiConsentReader(null);
  }, [userId]);
  const fetchAccountDeletion = useCallback(() => getMobileAccountDeletion(), []);
  const requestAccountDeletion = useCallback((input: RequestMobileAccountDeletionInput) => requestMobileAccountDeletion(input), []);
  const fetchPropertyTexts = useCallback(
    async (id: string) => {
      if (isSampleData()) return { title: propertyIndex[id]?.title ?? "", description: "" };
      return getMobilePropertyTexts({ id });
    },
    [propertyIndex],
  );
  const proposeDescription = useCallback((id: string, choice: DescriptionChoice) => requireAiConsent().then(() => proposeMobilePropertyDescription({ id, ...choice })), []);
  const correctText = useCallback((field: "title" | "description", text: string) => requireAiConsent().then(() => correctMobileListingText({ field, text })), []);
  const savePropertyTexts = useCallback(
    async (id: string, texts: { title: string; description: string }) => {
      await saveMobilePropertyTexts({ id, ...texts });
      refreshProperty(id);
    },
    [refreshProperty],
  );

  const fetchListingCheck = useCallback(async (id: string) => (isSampleData() ? sampleCheck : getMobileListingCheck({ id })), []);
  const suggestListing = useCallback(async (id: string) => (isSampleData() ? sampleSuggestions : requireAiConsent().then(() => suggestMobileListing({ id }))), []);
  const fetchLeadAi = useCallback(async (id: string): Promise<LeadAi> => (isSampleData() ? { insight: null, hasNote: false, email: null } : getMobileLeadAi({ id })), []);
  const analyzeLead = useCallback(async (id: string, source: "lead" | "note") => (isSampleData() ? sampleLeadAi() : requireAiConsent().then(() => analyzeMobileLead({ id, source }))), []);
  const confirmLeadRequest = useCallback(
    async (id: string, insightId: string, fields: string[]): Promise<LeadAi> => {
      if (isSampleData()) {
        const sample = sampleLeadAi();
        return { ...sample, insight: sample.insight ? { ...sample.insight, changes: [], hasRequest: true, requestConfirmed: true } : null };
      }
      const next = await confirmMobileLeadRequest({ id, insightId, fields });
      // The lead now has a request: the Clients tab reads it on its next visit.
      setClientsState("idle");
      return next;
    },
    [],
  );
  const summarizeContact = useCallback(async (id: string) => (isSampleData() ? sampleSummary : (await requireAiConsent().then(() => summarizeMobileContact({ id }))).summary), []);

  const fetchHabi = useCallback(async (context: HabiContext) => (isSampleData() ? sampleHabiStart : getMobileHabi(context)), []);
  const sendHabi = useCallback(async (context: HabiContext, message: string, conversationId: string | null) => (isSampleData() ? sampleHabiTurn : requireAiConsent().then(() => sendMobileHabiMessage({ ...context, message, conversationId }))), []);
  const streamHabi = useCallback<Store["streamHabi"]>(async (context, message, ids, live) => {
    const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const target = ids.conversationId ?? ids.newConversationId;
    if (isSampleData()) {
      // Invented data: the same screen states, with a short pause between pieces.
      const answer = sampleHabiTurn.entries[0]?.content ?? "";
      const pieces = answer.match(/\S+\s*/g) ?? [];
      const lines: HabiStreamEvent[] = [{ t: "status", text: "Mă uit la activități…" }, ...pieces.map((d): HabiStreamEvent => ({ t: "text", d })), { t: "done", result: sampleHabiTurn }];
      return runHabiStream<HabiTurn>({
        open: async () => ({
          status: 200,
          chunks: (async function* () {
            for (const [index, line] of lines.entries()) {
              await wait(index < 2 ? 900 : 90);
              if (live.stopped()) return;
              yield habiEventBytes(line);
            }
          })(),
        }),
        legacy: async () => sampleHabiTurn,
        saved: async () => null,
        wait,
        stopped: live.stopped,
        onEvent: live.onEvent,
      });
    }
    await requireAiConsent();
    const { openHabiStream } = await import("./habi-stream-phone");
    return runHabiStream<HabiTurn>({
      open: () => openHabiStream({ surface: "mobile", turnId: ids.turnId, ...context, message, conversationId: ids.conversationId, newConversationId: ids.newConversationId }, live.signal),
      legacy: () => sendMobileHabiMessage({ ...context, message, conversationId: ids.conversationId, newConversationId: ids.newConversationId }),
      saved: async () => {
        if (!target) return null;
        const answer = savedHabiAnswer((await getMobileHabiConversation({ id: target })).messages, message);
        if (!answer) return null;
        return {
          entries: answer.failed ? [] : [{ content: answer.content, warnings: answer.stopped ? [HABI_STOPPED_NOTE] : [], note: null, copyable: false }],
          conversationId: target,
          approval: null,
          approvalTouched: false,
          error: answer.failed ? answer.content : null,
          opens: null,
        };
      },
      wait,
      stopped: live.stopped,
      onEvent: live.onEvent,
    });
  }, []);
  const stopHabi = useCallback(async (turnId: string) => {
    if (isSampleData()) return;
    const { stopHabiStream } = await import("./habi-stream-phone");
    await stopHabiStream(turnId);
  }, []);
  const decideHabi = useCallback(
    async (approval: Pick<HabiApproval, "source" | "runId">, approved: boolean): Promise<HabiDecision> => {
      if (isSampleData()) return { entries: [], approval: null, error: null };
      const result = await decideMobileHabiAction({ source: approval.source === "manager" ? "manager" : "crm", runId: approval.runId, approved });
      // An approved action may have changed leads, activities or requests: the lists read again on their next visit.
      if (approved) {
        setClientsState("idle");
        setAgendaVersion((v) => v + 1);
      }
      return result;
    },
    [],
  );
  const fetchHabiHistory = useCallback(async (): Promise<HabiHistory> => (isSampleData() ? { conversations: [], waiting: [] } : getMobileHabiHistory()), []);
  const fetchHabiConversation = useCallback(async (id: string) => (isSampleData() ? [] : (await getMobileHabiConversation({ id })).messages), []);
  const proposeAutofill = useCallback(async (id: string, text: string, withPhotos: boolean) => (isSampleData() ? sampleAutofill : requireAiConsent().then(() => proposeMobileAutofill({ id, text, withPhotos }))), []);
  const saveAutofill = useCallback(
    async (id: string, values: Record<string, Autofill["fields"][number]["value"]>, overrides: string[]) => {
      if (isSampleData()) return [];
      const result = await saveMobileAutofill({ id, values, overrides });
      refreshProperty(id);
      return result.refused;
    },
    [refreshProperty],
  );
  const analyzeCallNote = useCallback(async (entity: CallEntity, text: string) => (isSampleData() ? sampleCallNote : requireAiConsent().then(() => analyzeMobileCallNote({ ...entity, text }))), []);
  const fetchCallRequests = useCallback(async (entity: CallEntity) => (isSampleData() ? [] : (await listMobileCallRequests(entity)).requests), []);
  const confirmCallRequest = useCallback(async (entity: CallEntity, requestId: string | null, text: string, values: Record<string, CallNote["changes"][number]["value"]>, fields: string[]) => {
    if (isSampleData()) return;
    await confirmMobileCallRequest({ ...entity, requestId, text, values, fields });
    setClientsState("idle");
  }, []);

  const [ownerFilters, setOwnerFilters] = useState<OwnerFilters>(NO_OWNER_FILTERS);
  const [ownerSources, setOwnerSources] = useState<OwnerSource[]>([]);
  const fetchOwnerListings = useCallback(async (filters: OwnerFilters, page: number) => {
    const result = isSampleData() ? sampleOwnerPage(filters, page) : await listMobileOwnerListings(ownerFilterInput(filters, page));
    // Kept by reference while nothing changed, so the screens do not redraw for the same choices.
    setOwnerSources((current) => (JSON.stringify(current) === JSON.stringify(result.sources) ? current : result.sources));
    return result;
  }, []);
  const fetchOwnerListing = useCallback(async (id: string) => (isSampleData() ? sampleOwnerListing(id) : getMobileOwnerListing({ id })), []);
  const fetchOwnerPlaces = useCallback(async (ask: { q?: string; parent?: string }) => (isSampleData() ? sampleOwnerPlaces(ask) : (await listMobileOwnerPlaces(ask)).places), []);
  const fetchOwnerComments = useCallback(async (id: string) => (isSampleData() ? sampleOwnerComments() : (await listMobileOwnerListingComments({ id })).comments), []);
  const addOwnerComment = useCallback(async (id: string, body: string): Promise<OwnerComment> => {
    if (isSampleData()) return { id: `sample-${Date.now()}`, authorName: sampleProfile.name, agencyName: sampleProfile.agencyName, body, createdAt: new Date().toISOString() };
    return addMobileOwnerListingComment({ id, body });
  }, []);
  const draftOwnerApproach = useCallback(async (id: string) => {
    if (isSampleData()) return "Bună ziua, am văzut anunțul dumneavoastră pentru apartamentul din Parcul Teilor. Sunt Ana Exemplu, de la Agenția Exemplu. Vă pot ajuta cu vânzarea?";
    await requireAiConsent();
    return (await draftMobileOwnerApproach({ id })).text;
  }, []);
  const importOwnerListing = useCallback(
    async (id: string, consent: boolean) => {
      // Made-up records have nothing to import; the question and the refusal still work.
      if (isSampleData()) throw new BackendUnavailableError();
      const result = await importMobileOwnerListing({ id, consent });
      if (result.created) reload();
      return result;
    },
    [reload],
  );

  // Colaborare. Each screen asks again; only the filters and the open list are remembered.
  const [collabFilters, setCollabFilters] = useState<CollabFilters>(NO_COLLAB_FILTERS);
  const [collabTab, setCollabTab] = useState<CollabTab>("offers");
  const [collabOverview, setCollabOverview] = useState<CollabOverview | null>(null);
  const fetchCollaboration = useCallback(async () => {
    const overview = isSampleData() ? sampleCollabOverview() : await getMobileCollaboration();
    setCollabOverview(overview);
    return overview;
  }, []);
  const fetchCollabOffers = useCallback(async (filters: CollabFilters, offset: number) => (isSampleData() ? sampleCollabOffers(filters, offset) : listMobileCollaborationOffers(collabFilterInput(filters, offset))), []);
  const fetchCollabOffer = useCallback(async (id: string) => (isSampleData() ? sampleCollabOffer(id) : getMobileCollaborationOffer({ id })), []);
  const importCollabOffer = useCallback(
    async (id: string) => {
      if (isSampleData()) return sampleCollabImport(id);
      const result = await importMobileCollaborationOffer({ id, confirm: true });
      if (result.created) reload();
      return result;
    },
    [reload],
  );
  const findCollabClients = useCallback(async (q: string) => (isSampleData() ? sampleCollabClients(q) : (await listMobileCollaborationClients(q.trim() ? { q: q.trim().slice(0, 80) } : {})).clients), []);
  const fetchCollabProposals = useCallback(async () => (isSampleData() ? sampleCollabProposals() : listMobileCollaborationProposals()), []);
  const proposeCollabClient = useCallback(async (offerId: string, client: CollabClient, message: string) => {
    if (isSampleData()) return sampleCollabPropose(offerId, client, message);
    const text = message.trim();
    return (await createMobileCollaborationProposal({ offerId, kind: client.kind === "lead" ? "lead" : "contact", clientId: client.id, ...(text ? { message: text } : {}) })).id;
  }, []);
  const fetchCollabThread = useCallback(async (id: string) => (isSampleData() ? sampleCollabThread(id) : getMobileCollaborationProposal({ id })), []);
  const sendCollabMessage = useCallback(async (id: string, body: string) => (isSampleData() ? sampleCollabMessage(id, body) : postMobileCollaborationMessage({ id, body })), []);
  const setCollabStatus = useCallback(async (id: string, status: CollabThread["status"]) => {
    if (isSampleData()) return sampleCollabStatus(id, status);
    // A status this build does not know is never sent back.
    if (status === "__unknown__") throw new Error("unknown status");
    return setMobileCollaborationProposalStatus({ id, status });
  }, []);
  const reportCollabProposal = useCallback(async (id: string, report: { reason: string; details?: string }, requestId: string) => (isSampleData() ? sampleCollabReport() : reportMobileCollaborationProposal({ id, requestId, ...report })), []);
  const setCollabBlock = useCallback(async (id: string, blocked: boolean) => (isSampleData() ? sampleCollabBlock(id, blocked) : setMobileCollaborationBlock({ id, blocked })), []);

  // Ansambluri. Every screen asks the CRM again: what runs in the background lives there, never here.
  const [developmentFilters, setDevelopmentFilters] = useState<DevelopmentFilters>(NO_DEVELOPMENT_FILTERS);
  const fetchDevelopments = useCallback(async (filters: DevelopmentFilters, offset: number) => (isSampleData() ? sampleDevelopments(filters, offset) : listMobileDevelopments(developmentFilterInput(filters, offset))), []);
  const fetchDevelopment = useCallback(async (id: string) => (isSampleData() ? sampleDevelopment(id) : getMobileDevelopment({ id })), []);
  const saveDevelopment = useCallback(async (id: string, changes: Partial<DevelopmentForm>) => (isSampleData() ? sampleDevelopmentSave(id, changes) : updateMobileDevelopment({ id, form: changes })), []);
  const fetchDevelopmentUnits = useCallback(async (id: string, offset: number) => (isSampleData() ? sampleDevelopmentUnits(id, offset) : listMobileDevelopmentUnits(offset > 0 ? { id, offset } : { id })), []);
  const fetchDevelopmentPortals = useCallback(async (id: string) => (isSampleData() ? sampleDevelopmentPortals(id) : getMobileDevelopmentPortals({ id })), []);
  const saveDevelopmentPortals = useCallback(
    async (id: string, changes: { portalKey: string; enabled: boolean }[], confirmed: boolean) => (isSampleData() ? sampleDevelopmentPortalsSave(changes, confirmed) : saveMobileDevelopmentPortals({ id, changes, ...(confirmed ? { confirmed: true } : {}) })),
    [],
  );
  const resumeDevelopmentPortal = useCallback(async (id: string, portalKey: string) => (isSampleData() ? sampleDevelopmentResume(portalKey) : resumeMobileDevelopmentPortal({ id, portalKey, confirm: true })), []);
  const requestDevelopmentStoria = useCallback(async (id: string, withdraw: boolean) => (isSampleData() ? sampleDevelopmentStoria(withdraw) : requestMobileDevelopmentStoria({ id, withdraw, ...(withdraw ? { confirm: true } : {}) })), []);
  const findDevelopmentCandidates = useCallback(async (id: string, q: string) => (isSampleData() ? sampleDevelopmentCandidates(q) : listMobileDevelopmentCandidates(q.trim() ? { id, q: q.trim().slice(0, 100) } : { id })), []);
  const allocateDevelopmentUnits = useCallback(async (id: string, propertyIds: string[], confirm: boolean) => (isSampleData() ? sampleDevelopmentAllocate(propertyIds, confirm) : allocateMobileDevelopmentUnits({ id, propertyIds, confirm })), []);
  const resyncDevelopments = useCallback(async (mode: "check" | "start") => (isSampleData() ? sampleDevelopmentsResync(mode) : resyncMobileDevelopments(mode === "start" ? { mode, confirm: true } : { mode })), []);
  const fetchCommissions = useCallback(async (filters: CommissionFilters, currency: Currency, offset: number) => (isSampleData() ? sampleCommissions(filters, currency, offset) : listMobileCommissions(commissionListInput(filters, currency, offset))), []);
  const fetchCommission = useCallback(async (id: string) => (isSampleData() ? sampleCommission(id) : getMobileCommission({ id })), []);
  const fetchCommissionForm = useCallback(
    async (from: { id?: string | null; contractId?: string | null; propertyId?: string | null }) =>
      isSampleData() ? sampleCommissionForm(from) : getMobileCommissionForm({ ...(from.id ? { id: from.id } : {}), ...(from.contractId ? { contractId: from.contractId } : {}), ...(from.propertyId ? { propertyId: from.propertyId } : {}) }),
    [],
  );
  const saveCommission = useCallback(async (input: CommissionSave) => (isSampleData() ? sampleCommissionSave(input) : saveMobileCommission(input)), []);
  const setCommissionStatus = useCallback(
    async (id: string, status: CommissionStatus, collectedAt: string) => (isSampleData() ? sampleCommissionStatus(id, status, collectedAt) : setMobileCommissionStatus({ id, status, ...(status === "collected" && collectedAt ? { collectedAt } : {}) })),
    [],
  );
  const fetchCommissionReport = useCallback(async (ask: { preset: string; from: string; to: string; agent: string; currency: Currency }) => (isSampleData() ? sampleCommissionReport(ask) : getMobileCommissionReport(commissionReportInput(ask))), []);
  const fetchGoals = useCallback(async () => (isSampleData() ? sampleGoals() : getMobileGoals()), []);
  const saveGoal = useCallback(async (input: GoalSave) => (isSampleData() ? sampleGoalSave(input) : saveMobileGoal(input)), []);
  const fetchReports = useCallback(async (filters: ReportFilters) => (isSampleData() ? sampleReports(filters) : getMobileReports(reportsInput(filters))), []);
  const fetchStudio = useCallback(async () => (isSampleData() ? sampleStudio() : getMobileStudio()), []);
  const startStudio = useCallback(async (input: { requestId: string; kind: string; prompt: string; photo: PickedPhoto | null }, onStage?: (stage: "upload" | "start") => void) => {
    if (isSampleData()) return sampleStudioStart({ requestId: input.requestId, kind: input.kind, prompt: input.prompt, photoUri: input.photo?.uri ?? null });
    // Asked before the photo leaves the phone.
    await requireAiConsent();
    let sourcePath: string | undefined;
    if (input.photo) {
      onStage?.("upload");
      const { path, uploadUrl } = await startMobileStudioUpload();
      await sendPhoto(uploadUrl, input.photo);
      sourcePath = path;
    }
    onStage?.("start");
    const prompt = input.prompt.trim().slice(0, 2000);
    return startMobileStudio({ requestId: input.requestId, kind: input.kind as "photo_enhance" | "photo_video" | "marketing_image", ...(prompt ? { prompt } : {}), ...(sourcePath ? { sourcePath } : {}) });
  }, []);
  const refreshStudioItem = useCallback(async (id: string) => (isSampleData() ? sampleStudioRefresh(id) : refreshMobileStudioItem({ id })), []);
  const deleteStudioItem = useCallback(async (id: string) => (isSampleData() ? sampleStudioDelete(id) : deleteMobileStudioItem({ id })), []);
  const fetchFloorPlans = useCallback(async () => (isSampleData() ? sampleFloorPlans() : listMobileFloorPlans()), []);
  const startFloorPlan = useCallback(async (input: { requestId: string; photo: PickedPhoto }, onStage?: (stage: "upload" | "start") => void) => {
    if (isSampleData()) return sampleFloorPlanStart({ requestId: input.requestId, photoUri: input.photo.uri });
    await requireAiConsent();
    onStage?.("upload");
    const { path, uploadUrl } = await startMobileFloorPlanUpload();
    await sendPhoto(uploadUrl, input.photo);
    onStage?.("start");
    return startMobileFloorPlan({ requestId: input.requestId, sourcePath: path });
  }, []);
  const fetchFloorPlan = useCallback(async (id: string) => (isSampleData() ? sampleFloorPlan(id) : getMobileFloorPlan({ id })), []);
  const deleteFloorPlan = useCallback(async (id: string) => (isSampleData() ? sampleFloorPlanDelete(id) : deleteMobileFloorPlan({ id })), []);
  const fetchClips = useCallback(async (page: number) => (isSampleData() ? sampleClips(page) : listMobileClips(page > 1 ? { page } : {})), []);
  const fetchTeam = useCallback(async () => (isSampleData() ? sampleTeam() : getMobileTeam()), []);
  const fetchTeamMember = useCallback(async (id: string) => (isSampleData() ? sampleTeamMember(id) : getMobileTeamMember({ id })), []);
  const setTeamMemberActive = useCallback(async (id: string, active: boolean) => (isSampleData() ? sampleTeamSetActive(id, active) : setMobileTeamMemberActive({ id, active })), []);
  const inviteAgent = useCallback(async (input: InviteMobileAgentInput) => (isSampleData() ? sampleTeamInvite(input) : inviteMobileAgent(input)), []);
  const fetchAgencySettings = useCallback(async () => (isSampleData() ? sampleAgencySettings() : getMobileAgencySettings()), []);
  const saveAgencySettings = useCallback(async (input: Omit<SaveMobileAgencySettingsInput, "logoPath">, logo: PickedPhoto | null) => {
    if (isSampleData()) return sampleAgencySettingsSave(input, logo?.uri ?? null);
    let logoPath: string | undefined;
    if (logo) {
      const { path, uploadUrl } = await startMobileAgencyLogo();
      await sendPhoto(uploadUrl, logo);
      logoPath = path;
    }
    return saveMobileAgencySettings({ ...input, ...(logoPath ? { logoPath } : {}) });
  }, []);
  const fetchTickets = useCallback(async () => (isSampleData() ? sampleTickets() : getMobileTickets()), []);
  const fetchPlatformHome = useCallback(async () => (isSampleData() ? samplePlatformHome() : getMobilePlatformHome()), []);
  const fetchPlatformRegistrations = useCallback(async () => (isSampleData() ? samplePlatformRegistrations() : listMobilePlatformRegistrations()), []);
  const fetchPlatformRegistration = useCallback(async (id: string) => (isSampleData() ? samplePlatformRegistration(id) : getMobilePlatformRegistration({ id })), []);
  // A reason is sent only when one was written; the CRM decides again whether the request can still be answered.
  const decidePlatformRegistration = useCallback(
    async (id: string, decision: PlatformDecision, reason: string) =>
      isSampleData() ? samplePlatformRegistrationDecide(id, decision, reason) : decideMobilePlatformRegistration({ id, decision, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    [],
  );
  const fetchPlatformSubscriptions = useCallback(async () => (isSampleData() ? samplePlatformSubscriptions() : listMobilePlatformSubscriptions()), []);
  const decidePlatformSubscription = useCallback(
    async (id: string, decision: PlatformDecision, reason: string) =>
      isSampleData() ? samplePlatformSubscriptionDecide(id, decision, reason) : decideMobilePlatformSubscription({ id, decision, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    [],
  );
  const fetchTicket = useCallback(async (id: string) => (isSampleData() ? sampleTicket(id) : getMobileTicket({ id })), []);
  // The pictures of a message: each is measured before anything is sent, then goes to the address the CRM prepared for it.
  const sendTicketImages = useCallback(async (ticketId: string, messageId: string, images: TicketImage[], limits: TicketLimits) => {
    const files: Blob[] = [];
    for (const image of images) {
      const file = await (await fetch(image.uri)).blob();
      if (imageProblem({ uri: image.uri, bytes: file.size }, limits)) throw new SaidProblem(IMAGE_TOO_BIG);
      files.push(file);
    }
    for (const [index, file] of files.entries()) {
      const { uploadUrl } = await startMobileTicketImage({ ticketId, messageId, index });
      const answer = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "image/jpeg", "cache-control": "max-age=3600" }, body: file });
      if (!answer.ok) throw new SaidProblem("O imagine nu a putut fi încărcată. Încearcă din nou.");
    }
  }, []);
  const createTicket = useCallback(
    async (input: CreateMobileTicketInput, images: TicketImage[], limits: TicketLimits, onStage?: (stage: "upload" | "send") => void) => {
      if (isSampleData()) return sampleTicketCreate(input, images.map((image) => image.uri));
      if (images.length > 0) {
        onStage?.("upload");
        await sendTicketImages(input.requestId, input.requestId, images, limits);
      }
      onStage?.("send");
      return createMobileTicket(input);
    },
    [sendTicketImages],
  );
  const replyTicket = useCallback(
    async (input: { id: string; requestId: string; body: string }, images: TicketImage[], limits: TicketLimits, onStage?: (stage: "upload" | "send") => void) => {
      if (isSampleData()) return sampleTicketReply(input.id, input.requestId, input.body, images.map((image) => image.uri));
      if (images.length > 0) {
        onStage?.("upload");
        await sendTicketImages(input.id, input.requestId, images, limits);
      }
      onStage?.("send");
      return replyMobileTicket({ ...input, ...(images.length > 0 ? { images: images.length } : {}) });
    },
    [sendTicketImages],
  );
  const fetchAcpList = useCallback(async (q: string, offset: number, propertyId?: string | null) => (isSampleData() ? sampleAcpList(q, offset, propertyId) : listMobileAcp(acpListInput(q, offset, propertyId))), []);
  const fetchAcpForm = useCallback(async (q: string, propertyId?: string | null) => (isSampleData() ? sampleAcpForm(q, propertyId) : getMobileAcpForm({ ...(q.trim() ? { q: q.trim().slice(0, 100) } : {}), ...(propertyId ? { propertyId } : {}) })), []);
  const createAcp = useCallback(
    async (input: { propertyId: string; title: string; sources: Record<string, boolean> }) =>
      isSampleData() ? sampleAcpCreate() : createMobileAcp({ propertyId: input.propertyId, sources: input.sources, ...(input.title.trim() ? { title: input.title.trim().slice(0, 200) } : {}) }),
    [],
  );
  const fetchAcp = useCallback(async (id: string) => (isSampleData() ? sampleAcp(id) : getMobileAcp({ id })), []);
  const rerunAcp = useCallback(async (id: string) => (isSampleData() ? sampleAcpRerun() : rerunMobileAcp({ id })), []);
  const setAcpComparable = useCallback(async (id: string, key: string, override: AcpOverride) => (isSampleData() ? sampleAcpOverride(key, override) : setMobileAcpComparable({ id, key, override })), []);
  const reviewAcp = useCallback(async (id: string) => (isSampleData() ? sampleAcpReview() : requireAiConsent().then(() => reviewMobileAcpComparables({ id }))), []);
  const fetchAcpVersions = useCallback(async (id: string) => (isSampleData() ? sampleAcpVersions(id) : listMobileAcpVersions({ id })), []);
  const createAcpVersion = useCallback(async (id: string) => (isSampleData() ? sampleAcpNewVersion() : createMobileAcpVersion({ id })), []);
  const fetchAcpReports = useCallback(async (id: string) => (isSampleData() ? sampleAcpReports(id) : listMobileAcpReports({ id })), []);
  const generateAcpReport = useCallback(async (versionId: string, includeAppendix: boolean) => (isSampleData() ? sampleAcpReport(versionId) : generateMobileAcpReport({ id: versionId, ...(includeAppendix ? { includeAppendix: true } : {}) })), []);
  const openAcpReport = useCallback(async (reportId: string) => (isSampleData() ? sampleAcpReportUrl() : getMobileAcpReportUrl({ reportId })), []);

  const fetchPlatformAgencies = useCallback(async (ask: { search: string; filter: AgencyFilter; offset: number }): Promise<Page<PlatformAgencyRow>> => {
    if (isSampleData()) return samplePlatformAgencies(ask);
    const answer = await listMobilePlatformAgencies({ filter: ask.filter, offset: ask.offset, ...(ask.search ? { search: ask.search } : {}) });
    return { rows: answer.agencies, next: answer.next, empty: answer.empty };
  }, []);
  const fetchPlatformAgency = useCallback(async (id: string) => (isSampleData() ? samplePlatformAgency(id) : getMobilePlatformAgency({ id })), []);
  const changePlatformAgency = useCallback(
    async (id: string, change: PlatformAgencyAction) => (isSampleData() ? samplePlatformAgencyChange(id, change) : changeMobilePlatformAgency({ id, ...change })),
    [],
  );
  const fetchPlatformUsers = useCallback(async (ask: { search: string; offset: number }): Promise<Page<PlatformUserRow>> => {
    if (isSampleData()) return samplePlatformUsers(ask);
    const answer = await listMobilePlatformUsers({ offset: ask.offset, ...(ask.search ? { search: ask.search } : {}) });
    return { rows: answer.users, next: answer.next, empty: answer.empty };
  }, []);
  const setPlatformUserActive = useCallback(async (id: string, active: boolean) => (isSampleData() ? samplePlatformUserActive(id, active) : setMobilePlatformUserActive({ id, active })), []);
  const fetchPlatformTickets = useCallback(async (ask: { filter: TicketFilter; offset: number }): Promise<Page<PlatformTicketRow>> => {
    if (isSampleData()) return samplePlatformTickets(ask);
    const answer = await listMobilePlatformTickets(ask);
    return { rows: answer.tickets, next: answer.next, empty: answer.empty };
  }, []);
  const fetchPlatformTicket = useCallback(async (id: string) => (isSampleData() ? samplePlatformTicket(id) : getMobilePlatformTicket({ id })), []);
  const replyPlatformTicket = useCallback(
    async (id: string, requestId: string, body: string) => (isSampleData() ? samplePlatformTicketReply(id, requestId, body) : replyMobilePlatformTicket({ id, requestId, body })),
    [],
  );
  const setPlatformTicketStatus = useCallback(
    async (id: string, status: string) => (isSampleData() ? samplePlatformTicketStatus(id, status) : setMobilePlatformTicketStatus({ id, status: status as "open" | "in_progress" | "resolved" | "closed" })),
    [],
  );
  const fetchPlatformPortals = useCallback(async (ask: { filter: PortalFilter; offset: number }): Promise<Page<PlatformPortalRow>> => {
    if (isSampleData()) return samplePlatformPortals(ask);
    const answer = await listMobilePlatformPortalRequests(ask);
    return { rows: answer.requests, next: answer.next, empty: answer.empty };
  }, []);
  const decidePlatformPortal = useCallback(
    async (id: string, decision: PlatformDecision, reason: string) =>
      isSampleData() ? samplePlatformPortalDecide(id, decision, reason) : decideMobilePlatformPortalRequest({ id, decision, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    [],
  );
  const fetchPlatformStats = useCallback(async () => (isSampleData() ? samplePlatformStats() : getMobilePlatformStats()), []);

  // Contracte. Nothing a contract holds is kept here: each screen asks again, and the PDF address and the signing
  // links pass through to the screen that asked for them.
  // Contract nou. The form is never kept here: it lives in its screen, so nothing typed from an ID outlives the screen.
  const fetchContractForm = useCallback(async (from: { propertyId?: string; contactId?: string; leadId?: string }) => (isSampleData() ? sampleContractForm(from) : readContractForm(await getMobileContractForm(from))), []);
  const findContractProperties = useCallback(async (q: string) => (isSampleData() ? sampleContractProperties(q) : (await listMobileContractProperties(q.trim() ? { q: q.trim() } : {})).properties), []);
  const fetchContractProperty = useCallback(async (id: string) => {
    if (!isSampleData()) return readPropertyPrefill(await getMobileContractProperty({ id }));
    const found = sampleContractProperty(id);
    if (!found) throw new Error("Sample property missing");
    return found;
  }, []);
  const fetchContractContact = useCallback(async (id: string) => {
    if (!isSampleData()) return getMobileContractContact({ id });
    const found = sampleContractContact(id);
    if (!found) throw new Error("Sample contact missing");
    return found;
  }, []);
  const scanContractIdentity = useCallback(
    async (ask: { contactId?: string; images: IdPhoto[]; certificate?: IdPhoto; docType?: DocType }) => (isSampleData() ? sampleContractScan() : readScan(await requireAiConsent().then(() => scanMobileContractIdentity(ask)))),
    [],
  );
  const checkContractDraft = useCallback(async (draft: ContractDraft) => (isSampleData() ? sampleContractCheck(draft) : checkMobileContractDraft(draft)), []);
  const createContract = useCallback(async (draft: ContractDraft) => (isSampleData() ? sampleContractCreate(draft) : (draft.secondLanguage ? requireAiConsent() : Promise.resolve()).then(() => createMobileContract(draft))), []);
  // Contract de rezervare. The form lives in its screen, like „Contract nou”; nothing of it is kept here.
  const fetchReservationForm = useCallback(async (from: { propertyId?: string; leadId?: string }) => (isSampleData() ? sampleReservationForm() : getMobileReservationForm({ ...from, knows: RESERVATION_FORM_KNOWS })), []);
  const fillReservationProperty = useCallback(async (ask: { propertyId: string; form: ReservationValues; fill: Record<string, string | undefined> }) => {
    if (!isSampleData()) return fillMobileReservationProperty(ask);
    const found = sampleReservationProperty(ask);
    if (!found) throw new ApiError(404, "Proprietatea nu există sau nu ai acces la ea.");
    return found;
  }, []);
  const checkReservation = useCallback(async (draft: ReservationDraft) => (isSampleData() ? sampleReservationCheck(draft) : checkMobileReservation(draft)), []);
  const createReservation = useCallback(
    async (draft: ReservationDraft) => (isSampleData() ? sampleReservationCreate(draft, sampleReservationCheck(draft).text) : (draft.secondLanguage ? requireAiConsent() : Promise.resolve()).then(() => createMobileReservation(draft))),
    [],
  );
  const saveContractInventory = useCallback(async (id: string, items: InventoryItem[]) => {
    if (isSampleData()) sampleContractInventory(id, items);
    else await updateMobileContractInventory({ id, items });
  }, []);
  const [contractFilters, setContractFilters] = useState<ContractFilters>(NO_CONTRACT_FILTERS);
  useEffect(() => setContractFilters(NO_CONTRACT_FILTERS), [userId]);
  const fetchContracts = useCallback(async (filters: ContractFilters) => (isSampleData() ? sampleContractList(filters) : listMobileContracts({ ...contractFilterInput(filters), knows: CONTRACT_KNOWS })), []);
  const fetchContract = useCallback(async (id: string) => (isSampleData() ? sampleContractDetail(id) : getMobileContract({ id })), []);
  const openContractDocument = useCallback(async (id: string) => (isSampleData() ? sampleContractDocument() : openMobileContractDocument({ id })), []);
  const sendContract = useCallback(async (id: string, partyIds: string[]) => (isSampleData() ? sampleContractSend(id, partyIds) : (await sendMobileContractForSignature({ id, partyIds })).links), []);
  const signContractHere = useCallback(async (id: string, partyId: string) => (isSampleData() ? sampleContractSignHere(id, partyId) : await startMobileContractSigning({ id, partyId })).url, []);
  const setContractReview = useCallback(async (id: string, verified: boolean) => {
    if (isSampleData()) sampleContractReview(id, verified);
    else await setMobileContractTranslationReview({ id, verified });
  }, []);
  const cancelContract = useCallback(async (id: string) => {
    if (isSampleData()) sampleContractCancel(id);
    else await cancelMobileContract({ id });
  }, []);

  const [ownerTab, setOwnerTab] = useState<OwnerTab>("map");
  const [argusFilters, setArgusFilters] = useState<ArgusFilters>(NO_ARGUS_FILTERS);
  // Argus answers kept for five minutes, per signed-in user: nothing is stored on the phone or in the CRM.
  const argusKept = useRef(new Map<string, { at: number; value: unknown }>());
  useEffect(() => {
    argusKept.current.clear();
    setOwnerTab("map");
    setArgusFilters(NO_ARGUS_FILTERS);
  }, [userId]);
  const argusAsk = useCallback(async <T,>(key: string, ask: () => Promise<T>, fresh = false): Promise<T> => {
    const kept = fresh ? undefined : (freshAnswer(argusKept.current, key, Date.now()) as T | undefined);
    if (kept !== undefined) return kept;
    const value = await ask();
    argusKept.current.set(key, { at: Date.now(), value });
    if (argusKept.current.size > 80) for (const [k, entry] of argusKept.current) if (Date.now() - entry.at >= ARGUS_CACHE_MS) argusKept.current.delete(k);
    return value;
  }, []);
  const fetchArgusStatus = useCallback(async () => (isSampleData() ? sampleArgusStatus() : getMobileArgusStatus()), []);
  const fetchArgusListings = useCallback(
    async (filters: ArgusFilters, page: number, fresh = false) => {
      if (isSampleData()) return sampleArgusPage(filters, page);
      const input = argusSearchInput(filters, page);
      return argusAsk(`search:${JSON.stringify(input)}`, () => searchMobileArgusListings(input), fresh);
    },
    [argusAsk],
  );
  const fetchArgusListing = useCallback(async (id: string) => (isSampleData() ? sampleArgusListing(id) : argusAsk(`detail:${id}`, () => getMobileArgusListing({ id }))), [argusAsk]);
  const fetchArgusContact = useCallback(async (id: string) => (isSampleData() ? sampleArgusContact(id) : argusAsk(`contact:${id}`, async () => (await getMobileArgusContact({ id })).phones)), [argusAsk]);
  const fetchArgusPlaces = useCallback(
    async (kind: ArgusPlaceKind, ask: { countyId?: number; cityId?: number; q?: string }) =>
      isSampleData() ? sampleArgusPlaces(kind, ask) : argusAsk(`places:${kind}:${JSON.stringify(ask)}`, async () => (await listMobileArgusPlaces({ kind, ...ask })).places),
    [argusAsk],
  );
  const fetchArgusTypes = useCallback(async () => (isSampleData() ? sampleArgusTypes() : argusAsk("types", async () => (await listMobileArgusPropertyTypes()).types)), [argusAsk]);
  const draftArgusApproach = useCallback(async (id: string) => {
    if (isSampleData()) return "Bună ziua, am văzut anunțul dumneavoastră pentru apartamentul din Parcul Teilor. Sunt Ana Exemplu, de la Agenția Exemplu. Vă pot ajuta cu vânzarea?";
    await requireAiConsent();
    return (await draftMobileArgusApproach({ id })).text;
  }, []);

  const value = useMemo<Store>(
    () => ({
      state,
      problem,
      profile,
      reload,
      switchWorkspace,
      saveHabi,
      fetchHabiTour,
      markHabiTour,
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
      leadCounts,
      leadStage,
      chooseLeadStage,
      stageLeads,
      stageLeadsState,
      stageLeadsMore,
      loadMoreStageLeads,
      lead: (id) => leads.find((l) => l.id === id) ?? stageLeads.find((l) => l.id === id) ?? leadDetails[id],
      leadDetail: (id) => leadDetails[id],
      loadLead,
      addLead,
      removeLead,
      setStage,
      addNote,
      viewings,
      setViewingDone,
      clientsState,
      clientsProblem,
      loadClients,
      contacts,
      contactQuery,
      contactsLoading,
      contactsMore,
      searchContacts,
      loadMoreContacts,
      contactDetail: (id) => contactDetails[id],
      loadContact,
      saveContact,
      requests,
      requestsMore,
      loadMoreRequests,
      requestDetail: (id) => requestDetails[id],
      loadRequest,
      saveRequest,
      fetchMatchAlerts,
      setMatchAlertStatus,
      matchAlertDraft,
      fetchMatches,
      saveMatchLead,
      agendaVersion,
      fetchActivities,
      activity: (id) => activityIndex[id],
      saveActivity,
      removeActivity,
      fetchAgents,
      fetchPropertyForm,
      saveProperty,
      setPropertyStatus,
      fetchPropertyPhotos,
      addPropertyPhoto,
      setPropertyCover,
      removePropertyPhoto,
      fetchPropertyPortals,
      publishProperty,
      findLocalities,
      findContacts,
      findLeads,
      inbox,
      inboxReady,
      waiting,
      refreshInbox,
      fetchNotifications,
      markNotificationsRead,
      fetchAiOverview,
      fetchAiConsent,
      saveAiConsent,
      fetchAccountDeletion,
      requestAccountDeletion,
      fetchPropertyTexts,
      proposeDescription,
      correctText,
      savePropertyTexts,
      fetchListingCheck,
      suggestListing,
      fetchLeadAi,
      analyzeLead,
      confirmLeadRequest,
      summarizeContact,
      fetchHabi,
      sendHabi,
      streamHabi,
      stopHabi,
      decideHabi,
      fetchHabiHistory,
      fetchHabiConversation,
      proposeAutofill,
      saveAutofill,
      analyzeCallNote,
      fetchCallRequests,
      confirmCallRequest,
      ownerFilters,
      setOwnerFilters,
      ownerSources,
      fetchOwnerListings,
      fetchOwnerListing,
      fetchOwnerPlaces,
      fetchOwnerComments,
      addOwnerComment,
      draftOwnerApproach,
      importOwnerListing,
      ownerTab,
      setOwnerTab,
      argusFilters,
      setArgusFilters,
      fetchArgusStatus,
      fetchArgusListings,
      fetchArgusListing,
      fetchArgusContact,
      fetchArgusPlaces,
      fetchArgusTypes,
      draftArgusApproach,
      collabFilters,
      setCollabFilters,
      collabTab,
      setCollabTab,
      collabOverview,
      fetchCollaboration,
      fetchCollabOffers,
      fetchCollabOffer,
      importCollabOffer,
      findCollabClients,
      fetchCollabProposals,
      proposeCollabClient,
      fetchCollabThread,
      sendCollabMessage,
      setCollabStatus,
      reportCollabProposal,
      setCollabBlock,
      developmentFilters,
      setDevelopmentFilters,
      fetchDevelopments,
      fetchDevelopment,
      saveDevelopment,
      fetchDevelopmentUnits,
      fetchDevelopmentPortals,
      saveDevelopmentPortals,
      resumeDevelopmentPortal,
      requestDevelopmentStoria,
      findDevelopmentCandidates,
      allocateDevelopmentUnits,
      resyncDevelopments,
      fetchCommissions,
      fetchCommission,
      fetchCommissionForm,
      saveCommission,
      setCommissionStatus,
      fetchCommissionReport,
      fetchGoals,
      saveGoal,
      fetchTeam,
      fetchTeamMember,
      setTeamMemberActive,
      inviteAgent,
      fetchAgencySettings,
      saveAgencySettings,
      fetchTickets,
      fetchPlatformHome,
      fetchPlatformRegistrations,
      fetchPlatformRegistration,
      decidePlatformRegistration,
      fetchPlatformSubscriptions,
      decidePlatformSubscription,
      fetchPlatformAgencies,
      fetchPlatformAgency,
      changePlatformAgency,
      fetchPlatformUsers,
      setPlatformUserActive,
      fetchPlatformTickets,
      fetchPlatformTicket,
      replyPlatformTicket,
      setPlatformTicketStatus,
      fetchPlatformPortals,
      decidePlatformPortal,
      fetchPlatformStats,
      fetchTicket,
      createTicket,
      replyTicket,
      fetchReports,
      fetchStudio,
      startStudio,
      refreshStudioItem,
      deleteStudioItem,
      fetchFloorPlans,
      startFloorPlan,
      fetchFloorPlan,
      deleteFloorPlan,
      fetchClips,
      fetchAcpList,
      fetchAcpForm,
      createAcp,
      fetchAcp,
      rerunAcp,
      setAcpComparable,
      reviewAcp,
      fetchAcpVersions,
      createAcpVersion,
      fetchAcpReports,
      generateAcpReport,
      openAcpReport,
      contractFilters,
      setContractFilters,
      fetchContracts,
      fetchContract,
      openContractDocument,
      sendContract,
      signContractHere,
      setContractReview,
      cancelContract,
      fetchContractForm,
      findContractProperties,
      fetchContractProperty,
      fetchContractContact,
      scanContractIdentity,
      checkContractDraft,
      createContract,
      saveContractInventory,
      fetchReservationForm,
      fillReservationProperty,
      checkReservation,
      createReservation,
      ...propertyActions,
      generateOwnerReport,
      ...promotionApi,
      ...portalHubApi,
      ...platformControlApi,
      ...portalToolsApi,
      ...commToolsApi,
      ...systemToolsApi,
      rewritePromotionText,
    }),
    [developmentFilters, setDevelopmentFilters, fetchDevelopments, fetchDevelopment, saveDevelopment, fetchDevelopmentUnits, fetchDevelopmentPortals, saveDevelopmentPortals, resumeDevelopmentPortal, requestDevelopmentStoria, findDevelopmentCandidates, allocateDevelopmentUnits, resyncDevelopments, fetchCommissions, fetchCommission, fetchCommissionForm, saveCommission, setCommissionStatus, fetchCommissionReport, fetchGoals, saveGoal, fetchTeam, fetchTeamMember, setTeamMemberActive, inviteAgent, fetchAgencySettings, saveAgencySettings, fetchTickets, fetchPlatformHome, fetchPlatformRegistrations, fetchPlatformRegistration, decidePlatformRegistration, fetchPlatformSubscriptions, decidePlatformSubscription, fetchTicket, createTicket, replyTicket, fetchReports, fetchStudio, startStudio, refreshStudioItem, deleteStudioItem, fetchFloorPlans, startFloorPlan, fetchFloorPlan, deleteFloorPlan, fetchClips, fetchAcpList, fetchAcpForm, createAcp, fetchAcp, rerunAcp, setAcpComparable, reviewAcp, fetchAcpVersions, createAcpVersion, fetchAcpReports, generateAcpReport, openAcpReport, collabFilters, collabTab, collabOverview, fetchCollaboration, fetchCollabOffers, fetchCollabOffer, importCollabOffer, findCollabClients, fetchCollabProposals, proposeCollabClient, fetchCollabThread, sendCollabMessage, setCollabStatus, reportCollabProposal, setCollabBlock, fetchContractForm, findContractProperties, fetchContractProperty, fetchContractContact, scanContractIdentity, checkContractDraft, createContract, saveContractInventory, contractFilters, fetchContracts, fetchContract, openContractDocument, sendContract, signContractHere, setContractReview, cancelContract, ownerTab, argusFilters, fetchArgusStatus, fetchArgusListings, fetchArgusListing, fetchArgusContact, fetchArgusPlaces, fetchArgusTypes, draftArgusApproach, ownerFilters, ownerSources, fetchOwnerListings, fetchOwnerListing, fetchOwnerPlaces, fetchOwnerComments, addOwnerComment, draftOwnerApproach, importOwnerListing, fetchHabi, sendHabi, streamHabi, stopHabi, decideHabi, fetchHabiHistory, fetchHabiConversation, proposeAutofill, saveAutofill, analyzeCallNote, fetchCallRequests, confirmCallRequest, fetchListingCheck, suggestListing, fetchLeadAi, analyzeLead, confirmLeadRequest, summarizeContact, fetchAiOverview, fetchAiConsent, saveAiConsent, fetchAccountDeletion, requestAccountDeletion, fetchPropertyTexts, proposeDescription, correctText, savePropertyTexts, inbox, inboxReady, waiting, refreshInbox, fetchNotifications, markNotificationsRead, fetchPropertyForm, saveProperty, setPropertyStatus, fetchPropertyPhotos, addPropertyPhoto, setPropertyCover, removePropertyPhoto, fetchPropertyPortals, publishProperty, findLocalities, findContacts, findLeads, fetchMatchAlerts, setMatchAlertStatus, matchAlertDraft, fetchMatches, saveMatchLead, agendaVersion, fetchActivities, activityIndex, saveActivity, removeActivity, fetchAgents, clientsState, clientsProblem, loadClients, contacts, contactQuery, contactsLoading, contactsMore, searchContacts, loadMoreContacts, contactDetails, loadContact, saveContact, requests, requestsMore, loadMoreRequests, requestDetails, loadRequest, saveRequest, state, problem, profile, reload, switchWorkspace, saveHabi, fetchHabiTour, markHabiTour, properties, propertyFilter, propertiesLoading, propertiesMore, searchProperties, loadMoreProperties, propertyDetails, propertyIndex, loadProperty, leads, leadsMore, loadMoreLeads, leadCounts, leadStage, chooseLeadStage, stageLeads, stageLeadsState, stageLeadsMore, loadMoreStageLeads, leadDetails, loadLead, addLead, removeLead, setStage, addNote, viewings, setViewingDone, propertyActions, generateOwnerReport, promotionApi, portalHubApi, platformControlApi, portalToolsApi, commToolsApi, systemToolsApi, rewritePromotionText],
  );

  return (
    <AccountContext.Provider value={userId}>
      <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
    </AccountContext.Provider>
  );
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore needs StoreProvider above it");
  return store;
}
