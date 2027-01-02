// Gesture handler must load before navigation modules (Expo Router requirement).
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "../global.css";
import { useFonts } from "expo-font";
import { Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Linking, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { LovablePreviewErrorReporter } from "../components/lovable-preview-error-reporter";
import { isEmbeddedWeb, LovablePreviewSafeArea } from "../components/lovable-preview-safe-area";
import { LovablePreviewTextSelection } from "../components/lovable-preview-text-selection";
import { LovableSimulatorGuard } from "../components/lovable-simulator-guard";
import { platformStackOptions } from "../components/native/stackOptions";
import { LovableApiGate } from "../components/lovable-api-gate";
import { ChooseHabiGate } from "../components/app/ChooseHabi";
import { HabiBubble } from "../components/app/HabiBubble";
import { HabiTourGate } from "../components/app/HabiTour";
import { RoleGate } from "../components/app/RoleGate";
import { ViewingReminders } from "../components/app/ViewingReminders";
import { OSBridge } from "../components/os/OSBridge";
import { ExpandHost } from "../components/ui/ExpandCard";
import { useAppearanceReady } from "../lib/appearance-store";
import { ReduceMotionSync, useEntranceReady } from "../lib/motion";
import { applySampleDataLink, isSampleData, SAMPLE_USER_ID, subscribeSampleData } from "../lib/sample-data";
import { useSignInGate } from "../lib/sign-in-gate";
import { StoreProvider } from "../lib/store";
import { useSession } from "../lib/supabase-auth";
import { FONT_WAIT_MS, fontsSettled } from "../lib/font-gate";
import { useHabiReady } from "../lib/habi-look-store";
import { font, fontFiles, navigationThemes, useAppColorScheme, useThemeColors } from "../lib/theme";
import { ToastHost } from "../components/ui/Toast";
import { HABI_TEXT } from "@/lib/habi-texts";

// Only Quick view has a document; the phone's type check has no DOM types.
declare const document: {
  documentElement: { classList: { toggle(token: string, force?: boolean): void } };
};

// A screen opened directly by a reload gets the home screen under it, so back works.
// Resolved from existing routes: an anchor naming a missing route throws on launch.
const homeRoutes =
  __DEV__ && isEmbeddedWeb
    ? require.context("./", true, /^\.\/(?:(?:\([^/]+\)\/)?index|\([^/]+\)\/_layout)\.[jt]sx?$/)
    : null;

/** Returns the route name of the app's home screen, or undefined when there is no single one. */
function findHomeRoute(routeFiles: string[]): string | undefined {
  const groups = routeFiles
    .filter((file) => /\/index\.[jt]sx?$/.test(file))
    .map((file) => /^\.\/(\([^/]+\))\//.exec(file)?.[1]);
  if (groups.includes(undefined)) return "index";
  if (groups.length !== 1) return undefined;
  // A group without its own _layout names its home route "(group)/index".
  const group = groups[0];
  // Expo Router splits an array group such as "(home,search)" into routes named per member.
  if (group?.includes(",")) return undefined;
  return routeFiles.some((file) => file.startsWith(`./${group}/_layout.`)) ? group : `${group}/index`;
}

export const unstable_settings = {
  get anchor() {
    return homeRoutes ? findHomeRoute(homeRoutes.keys()) : undefined;
  },
};

export default function RootLayout() {
  const scheme = useAppColorScheme();
  const entranceReady = useEntranceReady();
  const colors = useThemeColors();
  const { session, loading: sessionLoading } = useSession();
  // Store screenshots open the app with made-up records, without an account (lib/sample-data.ts).
  const sample = useSyncExternalStore(subscribeSampleData, isSampleData, isSampleData);
  // A session just received from Google stays on the sign-in screen until the CRM confirms its agency.
  const signInGate = useSignInGate();
  const account = signInGate.held ? null : session;
  const signedIn = Boolean(account) || sample;

  useEffect(() => {
    Linking.getInitialURL().then(applySampleDataLink).catch(() => undefined);
    const subscription = Linking.addEventListener("url", ({ url }) => applySampleDataLink(url));
    return () => subscription.remove();
  }, []);
  // Onest ships inside the app (assets/fonts). A failed or slow load must not hold the app on a blank screen.
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  const [fontWaitOver, setFontWaitOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setFontWaitOver(true), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const fontsReady = fontsSettled(fontsLoaded, fontError, fontWaitOver);

  // The saved choice of light, dark or the phone's setting (lib/appearance-store.ts) seeds NativeWind's store,
  // on web too, where nothing reads app.json's userInterfaceStyle.
  const appearanceReady = useAppearanceReady();
  // The kept choice of Habi is read before the first frame, so the gold one never shows first.
  const habiReady = useHabiReady();

  useLayoutEffect(() => {
    // NativeWind's web store follows the OS while unpinned but only toggles <html>'s `dark` class from set().
    if (Platform.OS !== "web") return;
    document.documentElement.classList.toggle("dark", scheme === "dark");
  }, [scheme]);

  // The window behind the screens (start-up, transitions, the keyboard's gap) takes the theme's ground, not white.
  useEffect(() => {
    if (Platform.OS === "web") return;
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);

  // A few milliseconds on Android and web, while storage answers which screens have had their entrance.
  if (!entranceReady || !appearanceReady || !habiReady || !fontsReady || sessionLoading || !signInGate.ready) return null;

  return (
    // Native gesture components need this root, and Expo Router does not provide it.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LovablePreviewErrorReporter>
          <LovablePreviewSafeArea>
            <LovableSimulatorGuard>
              <ThemeProvider value={navigationThemes[scheme]}>
                <LovablePreviewTextSelection />
                <ReduceMotionSync />
                <OSBridge />
                <StatusBar style={scheme === "dark" ? "light" : "dark"} />
                <StoreProvider userId={sample ? SAMPLE_USER_ID : (account?.user.id ?? null)}>
                  {/* Real viewings only: the made-up records of the store screenshots never schedule anything. */}
                  <ViewingReminders signedIn={Boolean(account) && !sample} />
                  <LovableApiGate>
                  <ExpandHost>
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        ...platformStackOptions,
                        headerShadowVisible: false,
                        headerTintColor: colors.foreground,
                        headerTitleStyle: { fontFamily: font.ui, color: colors.foreground },
                        headerBackButtonDisplayMode: "minimal",
                        headerStyle: Platform.OS === "web" ? { backgroundColor: colors.background } : undefined,
                        contentStyle: { backgroundColor: colors.background },
                      }}
                    >
                      <Stack.Protected guard={signedIn}>
                        <Stack.Screen name="(tabs)" />
                        <Stack.Screen name="property/[id]" />
                        <Stack.Screen name="lead/[id]" options={{ title: "Lead" }} />
                        <Stack.Screen name="account" options={{ title: "Cont" }} />
                        <Stack.Screen name="delete-account" options={{ title: "Șterge contul" }} />
                        <Stack.Screen name="ai-consent" options={{ title: "Acord pentru AI" }} />
                        <Stack.Screen name="notification-settings" options={{ title: "Setări notificări" }} />
                        <Stack.Screen name="my-habi" options={{ title: "Asistentul meu" }} />
                        <Stack.Screen name="contact/[id]" options={{ headerShown: true, title: "" }} />
                        <Stack.Screen name="request/[id]" options={{ headerShown: true, title: "" }} />
                        <Stack.Screen name="contact-form" options={{ headerShown: true, title: "Contact" }} />
                        <Stack.Screen name="request-form" options={{ headerShown: true, title: "Cerere" }} />
                        <Stack.Screen name="calendar" options={{ title: "Calendar" }} />
                        <Stack.Screen name="activity-form" options={{ headerShown: true, title: "Activitate" }} />
                        <Stack.Screen name="property-form" options={{ headerShown: true, title: "Proprietate" }} />
                        <Stack.Screen name="property-photos" options={{ headerShown: true, title: "Poze" }} />
                        <Stack.Screen name="property-portals" options={{ headerShown: true, title: "Publicare" }} />
                        <Stack.Screen name="property-text" options={{ headerShown: true, title: "Titlu și descriere" }} />
                        <Stack.Screen name="property-check" options={{ headerShown: true, title: "Verificarea anunțului" }} />
                        <Stack.Screen name="property-autofill" options={{ headerShown: true, title: "Anunț din poze și voce" }} />
                        <Stack.Screen name="property-offer" options={{ headerShown: true, title: "Trimite oferta" }} />
                        <Stack.Screen name="property-more" options={{ headerShown: true, title: "Mai multe acțiuni" }} />
                        <Stack.Screen name="property-documents" options={{ headerShown: true, title: "Documente" }} />
                        <Stack.Screen name="property-stats" options={{ headerShown: true, title: "Statistici portaluri" }} />
                        <Stack.Screen name="property-promotion" options={{ headerShown: true, title: "Promovare" }} />
                        <Stack.Screen name="property-poster" options={{ headerShown: true, title: "Poster" }} />
                        <Stack.Screen name="property-post" options={{ headerShown: true, title: "Postează" }} />
                        <Stack.Screen name="property-owner-report" options={{ headerShown: true, title: "Raport pentru proprietar" }} />
                        <Stack.Screen name="agency-portals/index" options={{ headerShown: true, title: "Portaluri" }} />
                        <Stack.Screen name="agency-portals/[id]" options={{ headerShown: true, title: "Portaluri" }} />
                        <Stack.Screen name="portal-bulk" options={{ headerShown: true, title: "Portaluri" }} />
                        <Stack.Screen name="portal-republish" options={{ headerShown: true, title: "Republică anunțurile" }} />
                        <Stack.Screen name="habi" options={{ title: HABI_TEXT.full }} />
                        <Stack.Screen name="call-note" options={{ headerShown: true, title: "Notiță de apel" }} />
                        <Stack.Screen name="notifications" options={{ title: "Notificări" }} />
                        <Stack.Screen name="today" options={{ title: "Astăzi" }} />
                        {/* „Mai mult” and the conversation screens are gone; an old address opens Acasă, or the lead or contact it was about. */}
                        <Stack.Screen name="more" options={{ title: "Acasă" }} />
                        <Stack.Screen name="owner-listings/index" options={{ title: "Anunțuri particulari" }} />
                        <Stack.Screen name="owner-listings/filters" options={{ title: "Filtre" }} />
                        <Stack.Screen name="owner-listings/[id]" options={{ title: "Anunț" }} />
                        <Stack.Screen name="owner-listings/argus-filters" options={{ title: "Filtre Argus" }} />
                        <Stack.Screen name="owner-listings/argus/[id]" options={{ title: "Anunț Argus" }} />
                        <Stack.Screen name="collaboration/index" options={{ title: "Colaborare" }} />
                        <Stack.Screen name="collaboration/filters" options={{ title: "Filtre" }} />
                        <Stack.Screen name="collaboration/offer/[id]" options={{ title: "Ofertă" }} />
                        <Stack.Screen name="collaboration/propose" options={{ title: "Propune unui client" }} />
                        <Stack.Screen name="collaboration/proposal/[id]" options={{ title: "Propunere" }} />
                        <Stack.Screen name="collaboration/moderation" options={{ title: "Raportează sau blochează" }} />
                        <Stack.Screen name="acp/index" options={{ title: "ACP" }} />
                        <Stack.Screen name="acp/new" options={{ title: "Analiză nouă" }} />
                        <Stack.Screen name="acp/[id]" options={{ title: "Analiză" }} />
                        <Stack.Screen name="acp/versions" options={{ title: "Versiuni analiză" }} />
                        <Stack.Screen name="acp/report" options={{ title: "Raport pentru client" }} />
                        <Stack.Screen name="studio/index" options={{ title: "Studio AI" }} />
                        <Stack.Screen name="floor-planner/index" options={{ title: "Floor Planner" }} />
                        <Stack.Screen name="clips" options={{ title: "Clipurile mele" }} />
                        <Stack.Screen name="commissions/index" options={{ title: "Comisioane" }} />
                        <Stack.Screen name="commissions/[id]" options={{ title: "Comision" }} />
                        <Stack.Screen name="commissions/edit" options={{ title: "Adaugă comision" }} />
                        <Stack.Screen name="commissions/report" options={{ title: "Rapoarte comisioane" }} />
                        <Stack.Screen name="goals/index" options={{ title: "Obiective" }} />
                        <Stack.Screen name="team/index" options={{ title: "Agenți" }} />
                        <Stack.Screen name="team/[id]" options={{ title: "Agent" }} />
                        <Stack.Screen name="team/invite" options={{ title: "Adaugă agent" }} />
                        <Stack.Screen name="agency-settings" options={{ title: "Setări agenție" }} />
                        <Stack.Screen name="tickets/index" options={{ title: "Tichetele mele" }} />
                        <Stack.Screen name="tickets/new" options={{ title: "Tichet nou" }} />
                        <Stack.Screen name="tickets/[id]" options={{ title: "Tichet" }} />
                        <Stack.Screen name="goals/edit" options={{ title: "Obiectiv" }} />
                        <Stack.Screen name="platform/registrations/index" options={{ title: "Cereri de înscriere" }} />
                        <Stack.Screen name="platform/registrations/[id]" options={{ title: "Cerere de înscriere" }} />
                        <Stack.Screen name="platform/subscriptions/index" options={{ title: "Cereri abonament" }} />
                        <Stack.Screen name="platform/users/[id]" options={{ title: "Utilizator" }} />
                        <Stack.Screen name="platform/edit" options={{ title: "Editează" }} />
                        <Stack.Screen name="platform/deletion" options={{ title: "Ștergere" }} />
                        <Stack.Screen name="platform/states/index" options={{ title: "Stare agenții" }} />
                        <Stack.Screen name="platform/audit/index" options={{ title: "Jurnal audit" }} />
                        <Stack.Screen name="platform/deleted/index" options={{ title: "Elemente șterse" }} />
                        <Stack.Screen name="platform/qa/index" options={{ title: "Date de test" }} />
                        <Stack.Screen name="platform/portal-tools/[tool]" options={{ title: "Portaluri" }} />
                        <Stack.Screen name="platform/portal-form" options={{ title: "Formular" }} />
                        <Stack.Screen name="platform/comm-tools/[tool]" options={{ title: "Comunicare" }} />
                        <Stack.Screen name="platform/comm-form" options={{ title: "Formular" }} />
                        <Stack.Screen name="platform/system-tools/[tool]" options={{ title: "Sistem" }} />
                        <Stack.Screen name="platform/system-form" options={{ title: "Formular" }} />
                        <Stack.Screen name="reports/index" options={{ title: "Rapoarte" }} />
                        <Stack.Screen name="developments/index" options={{ title: "Ansambluri" }} />
                        <Stack.Screen name="developments/[id]" options={{ title: "Ansamblu" }} />
                        <Stack.Screen name="developments/portals" options={{ title: "Portalurile ansamblului" }} />
                        <Stack.Screen name="developments/allocate" options={{ title: "Alocă proprietăți" }} />
                        <Stack.Screen name="developments/edit" options={{ title: "Editează ansamblul" }} />
                        <Stack.Screen name="developments/resync" options={{ title: "Resincronizează toate" }} />
                        <Stack.Screen name="contracts/index" options={{ title: "Contracte" }} />
                        <Stack.Screen name="contracts/[id]" options={{ title: "Contract" }} />
                        <Stack.Screen name="contracts/new" options={{ title: "Contract nou" }} />
                        <Stack.Screen name="whatsapp/index" options={{ title: "Acasă" }} />
                        <Stack.Screen name="whatsapp/thread" options={{ title: "Acasă" }} />
                        <Stack.Screen name="match-alert/[id]" options={{ headerShown: true, title: "Mesaj către client" }} />
                        {/* The model's sheet, drawn by the app over the dimmed screen (app/quick-add.tsx). */}
                        <Stack.Screen
                          name="quick-add"
                          options={{ title: "Adăugare rapidă", presentation: "transparentModal", animation: "fade", contentStyle: { backgroundColor: "transparent" } }}
                        />
                        <Stack.Screen
                          name="new-lead"
                          options={{
                            headerShown: true,
                            title: "Lead nou",
                            presentation: "formSheet",
                            sheetAllowedDetents: "fitToContents",
                            sheetGrabberVisible: true,
                          }}
                        />
                      </Stack.Protected>
                      <Stack.Protected guard={!signedIn}>
                        <Stack.Screen name="sign-in" />
                      </Stack.Protected>
                      {/* Android also opens the Google return link as a route; it only steps back (generated). */}
                      <Stack.Screen name="oauth-callback" />
                      {/* Linkul „Înapoi în aplicație” de pe pagina Habitoo: schimbă codul pe sesiune și iese. */}
                      <Stack.Screen name="google-return" />
                    </Stack>
                    {/* Habi in the corner of the agency's screens, under the tour and „Alege-ți asistentul”. */}
                    <HabiBubble signedIn={signedIn} />
                    {/* „Alege-ți asistentul”, once per account, over Acasă; real accounts only. */}
                    {/* „Turul cu Habi”, over Acasă: once per account after that choice, and again from Cont. */}
                    <HabiTourGate signedIn={signedIn} />
                    <ChooseHabiGate signedIn={signedIn} />
                    {/* In front of every screen until the CRM has said whether this is an agency account or the platform administrator. */}
                    <RoleGate signedIn={signedIn} />
                  </ExpandHost>
                  </LovableApiGate>
                </StoreProvider>
                <ToastHost />
              </ThemeProvider>
            </LovableSimulatorGuard>
          </LovablePreviewSafeArea>
        </LovablePreviewErrorReporter>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
