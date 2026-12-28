import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/common/button';
import { useTheme } from '@/hooks/use-theme';
import { myProfile } from '@/services/live-auth-runtime';
import { draftOf, readDraft, withSoftware } from '@/services/my-profile';
import type { DetailsDraft, PersonDetails } from '@/services/my-profile';
import { currentIndianYear } from '@/services/studio-calendar';
import { FormField, FormSheet } from './form-sheet';
import { GearEditor } from './gear-editor';
import type { NewGear } from './gear-editor';
import { RemovableItem } from './removable-item';

const MAX_LOCATION_LENGTH = 100;
const MAX_SOFTWARE_LENGTH = 60;

interface DetailsFormProps {
  saved: PersonDetails;
  hasGear: boolean;
  hasSoftware: boolean;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

export function DetailsForm({ saved, hasGear, hasSoftware, onSaved, onClose }: DetailsFormProps) {
  const { colors, typography } = useTheme();
  // What was on the screen when the form opened: a repeated read behind the form must not change what counts as edited.
  const [opened] = useState(saved);
  const [draft, setDraft] = useState(() => draftOf(saved));
  const [newGear, setNewGear] = useState<NewGear | null>(null);
  const [softwareName, setSoftwareName] = useState('');
  const [softwareProblem, setSoftwareProblem] = useState<string | null>(null);
  const change = (changes: Partial<DetailsDraft>) => setDraft(known => ({ ...known, ...changes }));

  const addSoftware = () => {
    try {
      change({ software: withSoftware(draft.software, softwareName) });
      setSoftwareName('');
      setSoftwareProblem(null);
    } catch (error) {
      setSoftwareProblem(error instanceof Error ? error.message : 'Could not add this.');
    }
  };

  const save = async () => {
    if (newGear?.model.trim()) throw new Error(`Press "Add this item" for ${newGear.model.trim()}, or "Do not add".`);
    if (softwareName.trim()) throw new Error(`Press "Add software" for ${softwareName.trim()}, or clear the field.`);
    const changes = readDraft(opened, draft, currentIndianYear());
    if (Object.keys(changes).length === 0) return;
    await myProfile.saveDetails(changes);
    await onSaved();
  };

  return (
    <FormSheet title="Edit my profile" saveTitle="Save" save={save} onClose={onClose}>
      <Text style={[typography.subhead, { color: colors.textSecondary }]}>Every studio you work with sees this.</Text>
      <FormField label="Birth year" value={draft.birthYear} onChangeText={birthYear => change({ birthYear })} inputMode="numeric" maxLength={4} />
      <FormField label="Working since (year)" value={draft.experienceSinceYear} onChangeText={experienceSinceYear => change({ experienceSinceYear })} inputMode="numeric" maxLength={4} />
      <FormField label="Based in" value={draft.location} onChangeText={location => change({ location })} maxLength={MAX_LOCATION_LENGTH} />
      {hasGear && <GearEditor gear={draft.gear} newGear={newGear} onChange={gear => change({ gear })} onNewGear={setNewGear} />}
      {hasSoftware && (
        <View style={styles.software}>
          <Text accessibilityRole="header" style={[typography.headline, { color: colors.textPrimary }]}>Software</Text>
          {draft.software.map(name => (
            <RemovableItem key={name} name={name} onRemove={() => change({ software: draft.software.filter(known => known !== name) })} />
          ))}
          <FormField label="Software name" value={softwareName} onChangeText={setSoftwareName} maxLength={MAX_SOFTWARE_LENGTH} autoCorrect={false} />
          {softwareProblem && <Text accessibilityRole="alert" style={[typography.body, { color: colors.dangerText }]}>{softwareProblem}</Text>}
          <Button title="Add software" variant="outline" onPress={addSoftware} />
        </View>
      )}
    </FormSheet>
  );
}

const styles = StyleSheet.create({ software: { gap: 8 } });
