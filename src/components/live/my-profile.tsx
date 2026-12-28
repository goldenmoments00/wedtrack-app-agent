import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useCanGoBack } from 'expo-router';
import { Button } from '@/components/common/button';
import { useAuth } from '@/context/auth-context';
import { liveAccountValues } from '@/context/auth-state';
import { useLiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';
import { myProfile } from '@/services/live-auth-runtime';
import { ageText, experienceText, GEAR_SECTIONS, gearName } from '@/services/my-profile';
import type { PersonDetails } from '@/services/my-profile';
import { currentIndianYear } from '@/services/studio-calendar';
import { BadgesSection } from './badges';
import { DetailsForm } from './details-form';
import { LivePage, PageTitle, SectionTitle } from './live-page';
import { PayoutUpiSection } from './payout-upi';
import { ProfilePhotoSection } from './profile-photo';

const NOT_ADDED = 'Not added yet';
const readProfile = () => myProfile.profile();

/** The signed-in person: who they are, what they tell their studios, and signing out, which works also when nothing loads. */
export function MyProfile({ isTab }: { isTab: boolean }) {
  const { session, showSavedName } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const isAgent = session?.roles.includes('AGENT') ?? false;
  const isEditor = session?.roles.includes('EDITOR') ?? false;
  const isCrewOrEditor = isAgent || isEditor;
  const currentYear = currentIndianYear();

  const profile = useLiveRead(readProfile, 'my-profile');
  // Not inside the read: an answer that a newer one has overtaken must not bring an old name back.
  useEffect(() => {
    if (profile.data) showSavedName(profile.data);
  }, [profile.data, showSavedName]);
  // Each is read apart from the details, so that one that fails does not hide the others. Only crew and editors have a
  // payout UPI (others get a 403) and are given badges.
  const readBadges = useCallback(async () => (isCrewOrEditor ? myProfile.badges() : undefined), [isCrewOrEditor]);
  const badges = useLiveRead(readBadges, 'badges');
  const readPayout = useCallback(async () => (isCrewOrEditor ? myProfile.payoutUpi() : undefined), [isCrewOrEditor]);
  const payout = useLiveRead(readPayout, 'payout-upi');
  const readAll = async () => {
    await Promise.all([profile.readAgain(), badges.readAgain(), payout.readAgain()]);
  };

  const footer = (
    <>
      {isCrewOrEditor && <BadgesSection badges={badges} />}
      {isCrewOrEditor && <PayoutUpiSection payout={payout} />}
      <SignOut />
    </>
  );
  return (
    <LivePage live={{ ...profile, readAgain: readAll }} place="tab" header={<Identity isTab={isTab} />} footer={footer}>
      {saved => (
        <>
          <ProfilePhotoSection saved={saved} onSaved={profile.readAgain} />
          <Card>
            <Row label="Phone" value={saved.phone} />
            <Row label="Age" value={saved.details.birthYear && ageText(saved.details.birthYear, currentYear)} />
            <Row label="Experience" value={saved.details.experienceSinceYear && experienceText(saved.details.experienceSinceYear, currentYear)} />
            <Row label="Based in" value={saved.details.location} />
          </Card>
          {isAgent && <Gear details={saved.details} />}
          {isEditor && (
            <>
              <SectionTitle title="My software" />
              <Card><Value>{saved.details.software.join('\n') || NOT_ADDED}</Value></Card>
            </>
          )}
          <Button title="Edit my profile" variant="outline" onPress={() => setIsEditing(true)} style={styles.edit} />
          {isEditing && (
            <DetailsForm saved={saved} hasGear={isAgent} hasSoftware={isEditor}
              onSaved={profile.readAgain} onClose={() => setIsEditing(false)} />
          )}
        </>
      )}
    </LivePage>
  );
}

function Identity({ isTab }: { isTab: boolean }) {
  const { session } = useAuth();
  const { colors, typography } = useTheme();
  // Opened cold from a link there is nothing to go back to and no tab bar.
  const canGoBack = useCanGoBack();
  const back = canGoBack
    ? <Button title="Back" variant="outline" onPress={() => router.back()} style={styles.back} />
    : <Button title="Home" variant="outline" onPress={() => router.replace('/(tabs)')} style={styles.back} />;
  return (
    <>
      {!isTab && back}
      <PageTitle title="My profile" />
      <View style={styles.identity}>
        {liveAccountValues(session).map((value, index) => <Text key={index} selectable style={[typography.body, { color: colors.textPrimary }]}>{value}</Text>)}
      </View>
    </>
  );
}

function SignOut() {
  const { signOut, isPending, authError } = useAuth();
  const { colors, typography } = useTheme();
  return (
    <View style={styles.signOut}>
      {authError && <Text accessibilityRole="alert" style={[typography.body, { color: colors.dangerText }]}>{authError.message}</Text>}
      <Button title="Sign out" variant="secondary" disabled={isPending} onPress={() => { void signOut(); }} />
    </View>
  );
}

function Gear({ details }: { details: PersonDetails }) {
  const filled = GEAR_SECTIONS.filter(({ section }) => details.gear[section].length > 0);
  return (
    <>
      <SectionTitle title="My gear" />
      <Card>
        {filled.length === 0 && <Value>{NOT_ADDED}</Value>}
        {filled.map(({ section, title }) => <Row key={section} label={title} value={details.gear[section].map(gearName).join('\n')} />)}
      </Card>
    </>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const { colors, radii } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>{children}</View>;
}

function Value({ children }: { children: string }) {
  const { colors, typography } = useTheme();
  return <Text style={[typography.body, styles.value, { color: children === NOT_ADDED ? colors.textSecondary : colors.textPrimary }]}>{children}</Text>;
}

function Row({ label, value }: { label: string; value: string | 0 | null }) {
  const { colors, typography } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[typography.subhead, styles.label, { color: colors.textSecondary }]}>{label}</Text>
      <Value>{value || NOT_ADDED}</Value>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', marginBottom: 12 },
  identity: { gap: 2, marginBottom: 14 },
  card: { borderWidth: 1, padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 12 },
  label: { width: 96, paddingTop: 2 },
  value: { flex: 1 },
  edit: { marginTop: 14 },
  signOut: { marginTop: 32, gap: 12 },
});
