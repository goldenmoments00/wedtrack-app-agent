import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { Button } from '@/components/common/button';
import { useTheme } from '@/hooks/use-theme';
import { GEAR_BRANDS, GEAR_SECTIONS, gearName, MAX_LIST_ITEMS } from '@/services/my-profile';
import type { GearLocker, GearSection } from '@/services/my-profile';
import { FormField } from './form-sheet';
import { RemovableItem } from './removable-item';

const MAX_MODEL_LENGTH = 80;

/** The item being typed. The form holds it, so that Save can say when it was not added yet. */
export interface NewGear {
  section: GearSection;
  brand: string;
  model: string;
}

interface GearEditorProps {
  gear: GearLocker;
  newGear: NewGear | null;
  onChange: (gear: GearLocker) => void;
  onNewGear: (newGear: NewGear | null) => void;
}

export function GearEditor({ gear, newGear, onChange, onNewGear }: GearEditorProps) {
  const { colors, typography } = useTheme();
  const add = ({ section, brand, model }: NewGear) => {
    onChange({ ...gear, [section]: [...gear[section], { id: randomUUID(), brand, model: model.trim() }] });
    onNewGear(null);
  };
  // Opening another section would drop what is typed here.
  const isTyping = Boolean(newGear?.model.trim());
  return GEAR_SECTIONS.map(({ section, title }) => (
    <View key={section} style={styles.section}>
      <Text accessibilityRole="header" style={[typography.headline, { color: colors.textPrimary }]}>{title}</Text>
      {gear[section].map(item => (
        <RemovableItem key={item.id} name={gearName(item)}
          onRemove={() => onChange({ ...gear, [section]: gear[section].filter(({ id }) => id !== item.id) })} />
      ))}
      {newGear?.section === section
        ? <NewGearFields newGear={newGear} onChange={onNewGear} onAdd={() => add(newGear)} />
        : gear[section].length < MAX_LIST_ITEMS && (
          <Button title={`Add to ${title.toLowerCase()}`} variant="outline" disabled={isTyping} onPress={() => onNewGear({ section, brand: GEAR_BRANDS[0].brand, model: '' })} />
        )}
    </View>
  ));
}

function NewGearFields({ newGear, onChange, onAdd }: { newGear: NewGear; onChange: (newGear: NewGear | null) => void; onAdd: () => void }) {
  const { colors, typography, radii } = useTheme();
  return (
    <View style={[styles.newGear, { borderColor: colors.border, borderRadius: radii.lg }]}>
      <View style={styles.brands}>
        {GEAR_BRANDS.map(({ brand, name }) => {
          const isChosen = brand === newGear.brand;
          return (
            <Pressable key={brand} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: isChosen }} onPress={() => onChange({ ...newGear, brand })}
              style={[styles.brand, { borderRadius: radii.md, borderColor: isChosen ? colors.textPrimary : colors.border, backgroundColor: isChosen ? colors.textPrimary : colors.surface }]}>
              <Text style={[typography.subhead, { color: isChosen ? colors.surface : colors.textPrimary }]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      <FormField label="Model" value={newGear.model} onChangeText={model => onChange({ ...newGear, model })} maxLength={MAX_MODEL_LENGTH} autoCorrect={false} />
      <View style={styles.actions}>
        <Button title="Do not add" variant="outline" onPress={() => onChange(null)} style={styles.action} />
        <Button title="Add this item" variant="secondary" disabled={!newGear.model.trim()} onPress={onAdd} style={styles.action} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  newGear: { borderWidth: 1, padding: 12, gap: 12 },
  brands: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  brand: { minHeight: 44, justifyContent: 'center', borderWidth: 1, paddingHorizontal: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
});
