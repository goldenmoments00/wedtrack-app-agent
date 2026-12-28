import React, { useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/common/button';
import { useTheme } from '@/hooks/use-theme';
import { myProfile } from '@/services/live-auth-runtime';
import { initialsOf } from '@/services/my-profile';
import type { MyProfile } from '@/services/my-profile';
import { CameraError, choosePhoto, takePhoto } from '@/services/photo-picker';
import type { ChosenPhoto } from '@/services/photo-picker';
import { FormSheet } from './form-sheet';

const CANNOT_OPEN = 'Could not open this picture. Try another one.';

interface ProfilePhotoProps {
  saved: MyProfile;
  onSaved: () => Promise<void>;
}

export function ProfilePhotoSection({ saved, onSaved }: ProfilePhotoProps) {
  const [isEditing, setIsEditing] = useState(false);
  return (
    <View style={styles.section}>
      <Photo uri={saved.avatarUrl} saved={saved} size={88} />
      <Button title={saved.avatarUrl ? 'Change photo' : 'Add photo'} variant="outline" onPress={() => setIsEditing(true)} />
      {isEditing && <PhotoForm saved={saved} onSaved={onSaved} onClose={() => setIsEditing(false)} />}
    </View>
  );
}

function PhotoForm({ saved, onSaved, onClose }: ProfilePhotoProps & { onClose: () => void }) {
  const { colors, typography } = useTheme();
  const [choice, setChoice] = useState<ChosenPhoto | 'removed' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isBusy = isPicking || isSaving;
  // Two quick taps both arrive before the button is drawn disabled.
  const picking = useRef(false);
  // A save whose answer was lost may still have reached the studio.
  const wasSent = useRef(false);

  let shownUri = saved.avatarUrl;
  if (choice === 'removed') shownUri = null;
  else if (choice) shownUri = choice.uri;

  const pick = async (from: () => Promise<ChosenPhoto | null>) => {
    if (picking.current) return;
    picking.current = true;
    setIsPicking(true);
    setProblem(null);
    try {
      const chosen = await from();
      if (chosen) setChoice(chosen);
    } catch (error) {
      setProblem(error instanceof CameraError ? error.message : CANNOT_OPEN);
    }
    picking.current = false;
    setIsPicking(false);
  };

  const send = async () => {
    if (choice === null) return;
    wasSent.current = true;
    if (choice === 'removed') await myProfile.removePhoto();
    else await myProfile.savePhoto(choice.jpeg);
    await onSaved();
    wasSent.current = false;
  };

  const save = () => {
    setIsSaving(true);
    return send().finally(() => setIsSaving(false));
  };

  const remove = () => setChoice(saved.avatarUrl || wasSent.current ? 'removed' : null);

  const close = () => {
    if (wasSent.current) void onSaved();
    onClose();
  };

  return (
    <FormSheet title="Profile photo" saveTitle="Save photo" save={save} isSaveDisabled={isPicking || choice === null} onClose={close}>
      <Text style={[typography.subhead, { color: colors.textSecondary }]}>Every studio you work with sees this.</Text>
      <View style={styles.preview}><Photo uri={shownUri} saved={saved} size={200} /></View>
      <Button title="Choose from gallery" variant="outline" disabled={isBusy} onPress={() => { void pick(choosePhoto); }} />
      <Button title="Take a photo" variant="outline" disabled={isBusy} onPress={() => { void pick(takePhoto); }} />
      {shownUri && <Button title="Remove photo" variant="outline" disabled={isBusy} onPress={remove} />}
      {problem && <Text accessibilityRole="alert" style={[typography.body, { color: colors.dangerText }]}>{problem}</Text>}
    </FormSheet>
  );
}

function Photo({ uri, saved, size }: { uri: string | null; saved: MyProfile; size: number }) {
  const { colors } = useTheme();
  // Each read of the profile is a new object, so a picture that did not load is tried again after the next read.
  const [failed, setFailed] = useState<{ uri: string; saved: MyProfile } | null>(null);
  const didFail = failed !== null && failed.uri === uri && failed.saved === saved;
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (uri && !didFail) {
    return <Image accessible accessibilityLabel="Your photo" source={{ uri }} onError={() => setFailed({ uri, saved })} style={[circle, { backgroundColor: colors.border }]} />;
  }
  return (
    <View accessible accessibilityLabel={uri ? 'Your photo did not load' : 'No photo'} style={[circle, styles.initials, { backgroundColor: colors.border }]}>
      <Text style={{ color: colors.textPrimary, fontSize: size * 0.36, fontWeight: '600' }}>{initialsOf(saved.name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 16 },
  preview: { alignItems: 'center', paddingVertical: 8 },
  initials: { alignItems: 'center', justifyContent: 'center' },
});
