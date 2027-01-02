import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";

import { PagedList } from "@/components/app/PlatformAdminParts";
import { type DecideAsk, DecideModal, PlatformLine, PlatformNote, PlatformStatus } from "@/components/app/PlatformParts";
import { Rise, useRise } from "@/components/app/Rise";
import { SearchField } from "@/components/app/SearchField";
import { TopBar, TopBarTitle } from "@/components/app/TopBar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import { USERS_TITLE } from "@/lib/platform";
import { type PlatformUserRow, searchText } from "@/lib/platform-admin";
import { platformProblem, problemText, useStore } from "@/lib/store";
import { usePaged } from "@/lib/use-paged";

/**
 * Utilizatori: every account of the platform, with its role, agency and last sign-in. An account can be deactivated
 * or reactivated, after a question; „Deschide contul” leads to its full card, with every other action.
 */
export default function UsersScreen() {
  const rise = useRise();
  const { fetchPlatformUsers, setPlatformUserActive } = useStore();
  const toast = useToast();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText(typed)), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const list = usePaged<PlatformUserRow>(
    search,
    (offset) => fetchPlatformUsers({ search, offset }),
    (error) => platformProblem(error, "Utilizatorii nu au putut fi încărcați"),
  );
  const [asking, setAsking] = useState<PlatformUserRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [already, setAlready] = useState<{ id: string; message: string } | null>(null);
  const sending = useRef(false);

  const send = () => {
    // One change at a time: a second tap while the first is on its way sends nothing.
    const user = asking;
    if (!user?.toggle || sending.current) return;
    sending.current = true;
    setBusy(true);
    setPlatformUserActive(user.id, user.toggle.active)
      .then((result) => {
        list.replace(result.user);
        setAlready(result.done ? null : { id: user.id, message: result.message });
        setAsking(null);
        if (result.done) toast.show({ message: result.message });
      })
      .catch((error: unknown) => toast.error(problemText(error, "Contul nu a putut fi schimbat. Încearcă din nou.")))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };
  const ask: DecideAsk | null = asking?.toggle?.ask ?? null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <TopBar icon="platform-users" title={USERS_TITLE}>
        <TopBarTitle>{USERS_TITLE}</TopBarTitle>
      </TopBar>
      <View style={readable} className="px-[18px]">
        <SearchField accessibilityLabel="Caută un utilizator" placeholder="Caută după nume, email sau agenție" value={typed} onChangeText={setTyped} />
      </View>
      <PagedList
        list={list}
        loadingLabel="Se încarcă utilizatorii"
        renderItem={({ item, index }) => (
          <Rise by={rise} index={index}>
            <UserCard user={item} note={already?.id === item.id ? already.message : null} busy={busy} onToggle={() => setAsking(item)} onOpen={() => router.push({ pathname: "/platform/users/[id]", params: { id: item.id } })} />
          </Rise>
        )}
      />
      <DecideModal ask={ask} busy={busy} onConfirm={send} onCancel={() => (busy ? undefined : setAsking(null))} />
    </KeyboardAvoidingView>
  );
}

function UserCard({ user, note, busy, onToggle, onOpen }: { user: PlatformUserRow; note: string | null; busy: boolean; onToggle: () => void; onOpen: () => void }) {
  return (
    <View className="gap-[12px] rounded-[20px] bg-card p-[16px]">
      <View className="flex-row items-start gap-[10px]">
        <View className="min-w-0 flex-1 gap-[2px]">
          <Text accessibilityRole="header" className="font-mx text-[17px] leading-[23px] text-foreground">
            {user.name}
          </Text>
          {user.email ? (
            <Text selectable className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">
              {user.email}
            </Text>
          ) : null}
        </View>
        <PlatformStatus label={user.state.label} tone={user.state.tone} />
      </View>
      <View className="gap-[10px]">
        <PlatformLine label="Rol" value={user.role} />
        <PlatformLine label="Agenție" value={user.agency} />
      </View>
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">{user.lastSignIn}</Text>
      {note ? <PlatformNote tone="warning">{note}</PlatformNote> : null}
      <Button className="min-h-[48px]" accessibilityLabel={`Deschide contul ${user.name}`} onPress={onOpen}>
        Deschide contul
      </Button>
      {user.toggle ? (
        <Button variant="tinted" className="min-h-[48px]" disabled={busy} accessibilityLabel={`${user.toggle.label} contul ${user.name}`} onPress={onToggle}>
          {user.toggle.label}
        </Button>
      ) : null}
    </View>
  );
}
