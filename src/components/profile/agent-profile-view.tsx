import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  TextInput,
  Alert,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useAuth } from '@/context/auth-context';
import { useDemoStore } from '@/context/demo-store-context';
import { useTheme } from '@/hooks/use-theme';
import { AchievementBadge } from '@/components/achievements/achievement-badge';
import { AchievementsModal } from '@/components/achievements/achievements-modal';
import { SecureStorage } from '@/services/secure-storage';
import { GearLockerModal, GearKitData } from './gear-locker-modal';

const STUDIO_AVATAR_PRESETS = [
  {
    id: 'karan',
    label: 'Studio Lead (Karan)',
    role: 'Lead Photographer',
    url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'aarav',
    label: 'Studio Director (Aarav)',
    role: 'Studio Owner',
    url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'vikram',
    label: 'Creative Editor (Vikram)',
    role: 'Colorist & Video Editor',
    url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'priya',
    label: 'Producer (Priya)',
    role: 'Shoot Manager',
    url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'neha',
    label: 'Cinematographer (Neha)',
    role: 'Drone Specialist',
    url: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'rohan',
    label: 'Photographer (Rohan)',
    role: 'Portrait & Candid Lead',
    url: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=400&q=80',
  },
];

export interface AgentProfileViewProps {
  onBack?: () => void;
  showBack?: boolean;
}

export function AgentProfileView({ onBack, showBack = true }: AgentProfileViewProps) {
  const insets = useSafeAreaInsets();
  const { session, updateProfile, updateAvatar, signOut, mode } = useAuth();
  const { events, team, mascotEnabled, toggleMascotEnabled } = useDemoStore();
  const { isDark } = useTheme();

  const [achievementsModalVisible, setAchievementsModalVisible] = useState(false);

  // Exact Colors Extracted from User References:
  // Night Mode reference: media_1794850244491_0e838404.png
  // Day Mode reference:   media_1794850384669_ab8d54f4.png
  const themeColors = isDark
    ? {
        bg: '#0E1319',                 // Deep Obsidian Slate (sampled #0E1319)
        bgCard: '#151B22',             // Elevated Dark Surface Slate (sampled #151B22)
        bgSubtle: '#1E2530',           // Metric Pill / Inner Container (sampled #1E2530)
        border: '#1E2530',             // Subtle Border / Divider line
        borderCard: 'rgba(255, 255, 255, 0.08)', // Card Outer Border
        accent: '#F47730',             // Vibrant Terracotta Orange (sampled #F47730 / #F67027)
        accentBox: '#2B1F1A',          // Warm Terracotta Dark Container (sampled #2B1F1A)
        accentText: '#F47730',         // Terracotta Text
        textPrimary: '#FFFFFF',        // Primary Heading White
        textSecondary: '#8B949E',      // Muted Secondary Text
        textMuted: '#6E7681',          // Hint / Subtext
        switchTrack: '#FFFFFF',        // Signature Inverted Switch Track
        switchThumb: '#0E1319',        // Dark Thumb on Right
        btnGlass: '#151B22',
        badgeBg: 'rgba(244, 119, 48, 0.15)',
        badgeText: '#F47730',
      }
    : {
        bg: '#F8F9FA',                 // Luminous clean porcelain background
        bgCard: '#FFFFFF',             // Pure White Card Surface
        bgSubtle: '#F3F4F6',           // Soft Warm Pill Surface
        border: '#E5E7EB',             // Clean Soft Divider Line
        borderCard: '#E5E7EB',         // Card Outer Border
        accent: '#FF5500',             // Signature Calfo Radiant Orange
        accentBox: '#FFF7ED',          // Soft Warm Peach-Orange Tint
        accentText: '#FF5500',         // Vibrant Orange Text
        textPrimary: '#111827',        // Deep Slate Ink Text
        textSecondary: '#4B5563',      // Slate Gray
        textMuted: '#9CA3AF',          // Hint / Subtext
        switchTrack: '#FF5500',        // Radiant Orange Switch Track
        switchThumb: '#FFFFFF',        // Clean White Thumb
        btnGlass: '#FFFFFF',
        badgeBg: '#FFF7ED',
        badgeText: '#FF5500',
      };

  // State for toggles and editable fields
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [statsMode, setStatsMode] = useState<'PHYSICAL' | 'CREW'>('PHYSICAL');
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [activeSubModal, setActiveSubModal] = useState<string | null>(null);

  // Profile data
  const [name, setName] = useState(session?.name || 'Karan Malhotra');
  const [location, setLocation] = useState('Mumbai, India');
  const [phone, setPhone] = useState(session?.phone || '+91 98200 77889');
  const [age, setAge] = useState('27');
  const [height, setHeight] = useState('170');
  const [weight, setWeight] = useState('52');
  const [gearKit, setGearKit] = useState('Sony FX3 · 24-70 GM · 70-200 GM');
  const [upiId, setUpiId] = useState('karan.shoots@okhdfcbank');

  // Display Picture (DP) State & Handlers
  const defaultAvatar =
    session?.avatarUrl ||
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80';
  const [avatarUrl, setAvatarUrl] = useState<string>(defaultAvatar);
  const [dpModalVisible, setDpModalVisible] = useState(false);

  useEffect(() => {
    if (session?.avatarUrl) {
      setAvatarUrl(session.avatarUrl);
    }
  }, [session?.avatarUrl]);

  // Gear Locker State & Handlers
  const [gearModalVisible, setGearModalVisible] = useState(false);
  const [gearKitData, setGearKitData] = useState<GearKitData | undefined>(undefined);

  useEffect(() => {
    const loadGearKit = async () => {
      const storedKit = await SecureStorage.getItem('agent_gear_kit_' + (session?.id || 'usr-agt-01'));
      if (storedKit) {
        try {
          const parsed = JSON.parse(storedKit);
          setGearKitData(parsed);
        } catch {}
      }
      const storedSummary = await SecureStorage.getItem('agent_gear_summary_' + (session?.id || 'usr-agt-01'));
      if (storedSummary) {
        setGearKit(storedSummary);
      }
    };
    loadGearKit().catch(() => {});
  }, [session?.id]);

  const handleSaveGearKit = async (kit: GearKitData, summary: string) => {
    setGearKitData(kit);
    setGearKit(summary);
    await SecureStorage.setItem('agent_gear_kit_' + (session?.id || 'usr-agt-01'), JSON.stringify(kit)).catch(() => {});
    await SecureStorage.setItem('agent_gear_summary_' + (session?.id || 'usr-agt-01'), summary).catch(() => {});
    Alert.alert('Gear Locker Updated', 'Your cameras, lenses, lighting and gear details have been saved.');
  };

  const handlePickFromGallery = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Required', 'Please allow photo gallery access to select a profile picture.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        await handleSaveNewAvatar(res.assets[0].uri);
      }
    } catch (e: any) {
      Alert.alert('Gallery Error', e.message || 'Could not pick image.');
    }
  };

  const handleTakePhoto = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Required', 'Please allow camera access to take a profile photo.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        await handleSaveNewAvatar(res.assets[0].uri);
      }
    } catch (e: any) {
      Alert.alert('Camera Error', e.message || 'Could not take photo.');
    }
  };

  const handleSaveNewAvatar = async (newUri: string) => {
    setAvatarUrl(newUri);
    if (updateAvatar) {
      await updateAvatar(newUri);
    } else if (updateProfile) {
      await updateProfile(name, phone, newUri);
    }
    setDpModalVisible(false);
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {}
    Alert.alert('Profile Picture Updated', 'Your new display picture (DP) has been saved.');
  };

  // Count agent events
  const agentId = session?.id || 'usr-agt-01';
  const myShootsCount = events.filter(e => e.assignments.some(a => a.agentId === agentId)).length;

  const currentMember = team.find(m => m.id === agentId || m.name === name);
  const myAchievements = currentMember?.achievements || [];
  const topAchievement = myAchievements[0];

  const handleToggleSound = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch {}
    setSoundEnabled(prev => !prev);
  };

  const handleToggleStats = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch {}
    setStatsMode(prev => (prev === 'PHYSICAL' ? 'CREW' : 'PHYSICAL'));
  };

  const handleSaveProfile = async () => {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {}
    if (updateProfile) {
      await updateProfile(name, phone);
    }
    setEditModalVisible(false);
    Alert.alert('Profile Saved', 'Your agent profile and equipment details have been updated.');
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of WedTrack?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/(auth)/sign-in');
        },
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
      {/* Top Glass Navigation Bar */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: Math.max(insets.top, 14),
            borderBottomColor: themeColors.border,
          },
        ]}
      >
        {showBack ? (
          <TouchableOpacity
            style={[
              styles.circleGlassBtn,
              {
                backgroundColor: themeColors.btnGlass,
                borderColor: themeColors.border,
              },
            ]}
            onPress={onBack || (() => router.back())}
            activeOpacity={0.7}
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={20} color={themeColors.textPrimary} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 44 }} />
        )}

        <Text style={[styles.topBarTitle, { color: themeColors.textPrimary }]}>Profile</Text>

        <TouchableOpacity
          style={[
            styles.circleGlassBtn,
            {
              backgroundColor: themeColors.btnGlass,
              borderColor: themeColors.border,
            },
          ]}
          onPress={() => setEditModalVisible(true)}
          activeOpacity={0.7}
          accessibilityLabel="Edit profile"
        >
          <Ionicons name="create-outline" size={20} color={themeColors.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 90 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Hero Card (Using exact reference layout and colors) */}
        <View
          style={[
            styles.heroGlassCard,
            {
              backgroundColor: themeColors.bgCard,
              borderColor: themeColors.borderCard,
            },
          ]}
        >
          {/* Top Row: Avatar & Name */}
          <View style={styles.heroTopRow}>
            {/* Avatar Photo with Camera Edit Badge & Achievement Pin */}
            <View style={{ width: 78, height: 78, position: 'relative' }}>
              <TouchableOpacity
                style={{ width: 74, height: 74 }}
                onPress={() => setDpModalVisible(true)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Change profile picture (DP)"
              >
                <View style={[styles.avatarBorder, { borderColor: themeColors.border }]}>
                  <Image
                    source={{ uri: avatarUrl }}
                    style={styles.avatarImg}
                  />
                </View>

                {/* Camera Edit Badge on bottom-right of DP */}
                <View style={styles.dpCameraBadge}>
                  <Ionicons name="camera" size={13} color="#FFFFFF" />
                </View>
              </TouchableOpacity>

              {/* Achievement Pin on Top-Right */}
              {topAchievement && (
                <TouchableOpacity
                  style={styles.dpAchievementPin}
                  onPress={() => setAchievementsModalVisible(true)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  activeOpacity={0.8}
                  accessibilityLabel="View achievements"
                >
                  <AchievementBadge achievement={topAchievement} size="mini" />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.heroInfoCol}>
              <Text style={[styles.heroNameText, { color: themeColors.textPrimary }]} numberOfLines={1}>
                {name}
              </Text>
              <Text style={[styles.heroSubtitleText, { color: themeColors.textSecondary }]} numberOfLines={1}>
                {location}
              </Text>
              <View
                style={[
                  styles.roleBadgeContainer,
                  { backgroundColor: themeColors.badgeBg },
                ]}
              >
                <Text style={[styles.heroRolePillText, { color: themeColors.badgeText }]} numberOfLines={1}>
                  {session?.roles.includes('EDITOR')
                    ? '🎬 Lead Video Editor & Colorist'
                    : session?.agentProfession === 'BOTH'
                    ? '📸 Lead Photographer & Cinematographer'
                    : '📸 Lead Photographer'}
                </Text>
              </View>
            </View>
          </View>

          {/* 3 Metric Stat Pills */}
          <TouchableOpacity
            style={styles.statPillsRow}
            onPress={handleToggleStats}
            activeOpacity={0.85}
          >
            {statsMode === 'PHYSICAL' ? (
              <>
                {/* Pill 1: Age */}
                <View
                  style={[
                    styles.metricPill,
                    {
                      backgroundColor: themeColors.bgSubtle,
                      borderColor: themeColors.border,
                    },
                  ]}
                >
                  <Text style={[styles.metricLabel, { color: themeColors.textSecondary }]}>Age</Text>
                  <View style={styles.metricValueRow}>
                    <Text style={[styles.metricValueNum, { color: themeColors.textPrimary }]}>{age}</Text>
                    <Text style={[styles.metricUnit, { color: themeColors.textSecondary }]}>y.o</Text>
                  </View>
                </View>

                {/* Pill 2: Height */}
                <View
                  style={[
                    styles.metricPill,
                    {
                      backgroundColor: themeColors.bgSubtle,
                      borderColor: themeColors.border,
                    },
                  ]}
                >
                  <Text style={[styles.metricLabel, { color: themeColors.textSecondary }]}>Height</Text>
                  <View style={styles.metricValueRow}>
                    <Text style={[styles.metricValueNum, { color: themeColors.textPrimary }]}>{height}</Text>
                    <Text style={[styles.metricUnit, { color: themeColors.textSecondary }]}>cm</Text>
                  </View>
                </View>

                {/* Pill 3: Weight */}
                <View
                  style={[
                    styles.metricPill,
                    {
                      backgroundColor: themeColors.bgSubtle,
                      borderColor: themeColors.border,
                    },
                  ]}
                >
                  <Text style={[styles.metricLabel, { color: themeColors.textSecondary }]}>Weight</Text>
                  <View style={styles.metricValueRow}>
                    <Text style={[styles.metricValueNum, { color: themeColors.textPrimary }]}>{weight}</Text>
                    <Text style={[styles.metricUnit, { color: themeColors.textSecondary }]}>kg</Text>
                  </View>
                </View>
              </>
            ) : (
              <>
                {/* Pill 1: Shoots */}
                <View
                  style={[
                    styles.metricPill,
                    {
                      backgroundColor: themeColors.bgSubtle,
                      borderColor: themeColors.border,
                    },
                  ]}
                >
                  <Text style={[styles.metricLabel, { color: themeColors.textSecondary }]}>Shoots</Text>
                  <View style={styles.metricValueRow}>
                    <Text style={[styles.metricValueNum, { color: themeColors.textPrimary }]}>{myShootsCount || 5}</Text>
                    <Text style={[styles.metricUnit, { color: themeColors.textSecondary }]}>evts</Text>
                  </View>
                </View>

                {/* Pill 2: Rating */}
                <View
                  style={[
                    styles.metricPill,
                    {
                      backgroundColor: themeColors.bgSubtle,
                      borderColor: themeColors.border,
                    },
                  ]}
                >
                  <Text style={[styles.metricLabel, { color: themeColors.textSecondary }]}>Rating</Text>
                  <View style={styles.metricValueRow}>
                    <Text style={[styles.metricValueNum, { color: themeColors.textPrimary }]}>4.9</Text>
                    <Text style={[styles.metricUnit, { color: themeColors.textSecondary }]}>★</Text>
                  </View>
                </View>

                {/* Pill 3: Experience */}
                <View
                  style={[
                    styles.metricPill,
                    {
                      backgroundColor: themeColors.bgSubtle,
                      borderColor: themeColors.border,
                    },
                  ]}
                >
                  <Text style={[styles.metricLabel, { color: themeColors.textSecondary }]}>Experience</Text>
                  <View style={styles.metricValueRow}>
                    <Text style={[styles.metricValueNum, { color: themeColors.textPrimary }]}>4+</Text>
                    <Text style={[styles.metricUnit, { color: themeColors.textSecondary }]}>yrs</Text>
                  </View>
                </View>
              </>
            )}
          </TouchableOpacity>

          <Text style={[styles.statsToggleHint, { color: themeColors.textMuted }]}>
            Tap pills to switch between physical & crew stats
          </Text>

          {/* Honors & Achievements Showcase */}
          {myAchievements.length > 0 && (
            <TouchableOpacity
              style={[
                styles.achievementsCard,
                {
                  backgroundColor: themeColors.bgSubtle,
                  borderColor: themeColors.border,
                },
              ]}
              onPress={() => setAchievementsModalVisible(true)}
              activeOpacity={0.8}
            >
              <View style={styles.achievementsCardHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="ribbon" size={16} color={themeColors.accent} />
                  <Text style={[styles.achievementsCardTitle, { color: themeColors.textPrimary }]}>
                    Studio Honors & Credentials
                  </Text>
                </View>
                <View style={[styles.badgeCountPill, { backgroundColor: themeColors.badgeBg }]}>
                  <Text style={[styles.badgeCountText, { color: themeColors.badgeText }]}>
                    {myAchievements.length} Badges
                  </Text>
                </View>
              </View>

              <View style={styles.achievementsRow}>
                {myAchievements.slice(0, 3).map(ach => (
                  <View key={ach.id} style={styles.achievementMiniItem}>
                    <AchievementBadge achievement={ach} size="sm" />
                    <Text
                      style={[styles.achievementMiniTitle, { color: themeColors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {ach.title}
                    </Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>
          )}
        </View>

        {/* Section 1: Account settings (using sampled colors) */}
        <Text style={[styles.sectionTitle, { color: themeColors.textPrimary }]}>Account settings</Text>

        <View
          style={[
            styles.sectionGlassCard,
            {
              backgroundColor: themeColors.bgCard,
              borderColor: themeColors.borderCard,
            },
          ]}
        >
          {/* Item 1: Personal Information (Highlighted with signature Terracotta accent box) */}
          <TouchableOpacity
            style={[styles.capsuleRow, { backgroundColor: themeColors.bgSubtle }]}
            onPress={() => setActiveSubModal('PERSONAL')}
            activeOpacity={0.7}
          >
            <View style={[styles.capsuleIconBox, { backgroundColor: themeColors.accentBox }]}>
              <Ionicons name="person-outline" size={18} color={themeColors.accent} />
            </View>
            <Text style={[styles.capsuleRowTitle, { color: themeColors.textPrimary }]}>Personal Information</Text>
            <Ionicons name="chevron-forward" size={18} color={themeColors.textSecondary} />
          </TouchableOpacity>

          {/* Item 2: Remainder */}
          <TouchableOpacity
            style={[styles.capsuleRow, { backgroundColor: themeColors.bgSubtle }]}
            onPress={() => router.push('/(tabs)/work')}
            activeOpacity={0.7}
          >
            <View style={[styles.capsuleIconBox, { backgroundColor: isDark ? '#151B22' : '#EDE5DC' }]}>
              <Ionicons name="list-outline" size={18} color={themeColors.textSecondary} />
            </View>
            <Text style={[styles.capsuleRowTitle, { color: themeColors.textPrimary }]}>Remainder</Text>
            <Ionicons name="chevron-forward" size={18} color={themeColors.textSecondary} />
          </TouchableOpacity>

          {/* Item 3: Sound (with Signature Inverted Toggle Switch) */}
          <TouchableOpacity
            style={[styles.capsuleRow, { backgroundColor: themeColors.bgSubtle }]}
            onPress={handleToggleSound}
            activeOpacity={0.8}
          >
            <View style={[styles.capsuleIconBox, { backgroundColor: isDark ? '#151B22' : '#EDE5DC' }]}>
              <Ionicons name="volume-medium-outline" size={18} color={themeColors.textSecondary} />
            </View>
            <Text style={[styles.capsuleRowTitle, { color: themeColors.textPrimary }]}>Sound</Text>

            {/* Signature Switch: Pill track with round thumb */}
            <View
              style={[
                styles.switchTrack,
                {
                  backgroundColor: soundEnabled
                    ? themeColors.switchTrack
                    : (isDark ? '#262F3D' : '#D5CEC7'),
                },
              ]}
            >
              <View
                style={[
                  styles.switchThumb,
                  {
                    backgroundColor: soundEnabled
                      ? themeColors.switchThumb
                      : (isDark ? '#8B949E' : '#FFFFFF'),
                  },
                  soundEnabled ? styles.switchThumbRight : styles.switchThumbLeft,
                ]}
              />
            </View>
          </TouchableOpacity>

          {/* Item 4: Studio Companion Mascot (Chhotu) */}
          <TouchableOpacity
            style={[styles.capsuleRow, { backgroundColor: themeColors.bgSubtle, marginTop: 8 }]}
            onPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              } catch {}
              toggleMascotEnabled();
            }}
            activeOpacity={0.8}
          >
            <View style={[styles.capsuleIconBox, { backgroundColor: isDark ? 'rgba(244, 119, 48, 0.15)' : '#F3DED5' }]}>
              <Ionicons name="sparkles" size={18} color={themeColors.accent} />
            </View>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.capsuleRowTitle, { color: themeColors.textPrimary }]}>Studio Companion (Chhotu)</Text>
              <Text style={{ fontSize: 11, color: themeColors.textSecondary, marginTop: 2 }}>
                Shoot tips, editing advice & interactive banter
              </Text>
            </View>

            {/* Signature Switch */}
            <View
              style={[
                styles.switchTrack,
                {
                  backgroundColor: mascotEnabled
                    ? themeColors.switchTrack
                    : (isDark ? '#262F3D' : '#D5CEC7'),
                },
              ]}
            >
              <View
                style={[
                  styles.switchThumb,
                  {
                    backgroundColor: mascotEnabled
                      ? themeColors.switchThumb
                      : (isDark ? '#8B949E' : '#FFFFFF'),
                  },
                  mascotEnabled ? styles.switchThumbRight : styles.switchThumbLeft,
                ]}
              />
            </View>
          </TouchableOpacity>
        </View>

        {/* Section 2: Preferences */}
        <Text style={[styles.sectionTitle, { color: themeColors.textPrimary }]}>Preferences</Text>

        <View
          style={[
            styles.sectionGlassCard,
            {
              backgroundColor: themeColors.bgCard,
              borderColor: themeColors.borderCard,
            },
          ]}
        >
          {/* Gear Locker */}
          <TouchableOpacity
            style={[styles.capsuleRow, { backgroundColor: themeColors.bgSubtle }]}
            onPress={() => setGearModalVisible(true)}
            activeOpacity={0.7}
          >
            <View style={[styles.capsuleIconBox, { backgroundColor: isDark ? '#151B22' : '#EDE5DC' }]}>
              <Ionicons name="camera-outline" size={18} color={themeColors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.capsuleRowTitle, { color: themeColors.textPrimary }]}>
                {session?.roles.includes('EDITOR') ? 'Editing Suite & Software' : 'Camera Kit & Gear Locker'}
              </Text>
              <Text style={[styles.capsuleRowSubtitle, { color: themeColors.textSecondary }]} numberOfLines={1}>
                {session?.roles.includes('EDITOR') ? 'DaVinci Resolve Studio · Premiere Pro · After Effects' : gearKit}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={themeColors.textSecondary} />
          </TouchableOpacity>

          {/* Bank & UPI Payments */}
          <TouchableOpacity
            style={[styles.capsuleRow, { backgroundColor: themeColors.bgSubtle }]}
            onPress={() => setActiveSubModal('UPI')}
            activeOpacity={0.7}
          >
            <View style={[styles.capsuleIconBox, { backgroundColor: isDark ? '#151B22' : '#EDE5DC' }]}>
              <Ionicons name="wallet-outline" size={18} color={themeColors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.capsuleRowTitle, { color: themeColors.textPrimary }]}>Payout UPI & Settlement</Text>
              <Text style={[styles.capsuleRowSubtitle, { color: themeColors.textSecondary }]} numberOfLines={1}>{upiId}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={themeColors.textSecondary} />
          </TouchableOpacity>

          {/* Studio Affiliation */}
          <View style={[styles.capsuleRow, { backgroundColor: themeColors.bgSubtle }]}>
            <View style={[styles.capsuleIconBox, { backgroundColor: isDark ? '#151B22' : '#EDE5DC' }]}>
              <Ionicons name="business-outline" size={18} color={themeColors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.capsuleRowTitle, { color: themeColors.textPrimary }]}>Studio Affiliation</Text>
              <Text style={[styles.capsuleRowSubtitle, { color: themeColors.textSecondary }]}>Golden Moment.in · Verified Crew</Text>
            </View>
            <View style={[styles.verifiedBadge, { backgroundColor: themeColors.badgeBg }]}>
              <Text style={[styles.verifiedBadgeText, { color: themeColors.badgeText }]}>PRO</Text>
            </View>
          </View>

          {/* Sign Out */}
          <TouchableOpacity
            style={[styles.capsuleRow, { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : '#FEE2E2' }]}
            onPress={handleSignOut}
            activeOpacity={0.7}
          >
            <View style={[styles.capsuleIconBox, { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.25)' : '#FECACA' }]}>
              <Ionicons name="log-out-outline" size={18} color="#EF4444" />
            </View>
            <Text style={[styles.capsuleRowTitle, { color: '#EF4444' }]}>Sign Out</Text>
            <Ionicons name="chevron-forward" size={18} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setEditModalVisible(false)}
        >
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: themeColors.bgCard,
                borderColor: themeColors.border,
              },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>Edit Profile Information</Text>
              <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                <Ionicons name="close" size={22} color={themeColors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalInputLabel, { color: themeColors.textSecondary }]}>Full Name</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: themeColors.bgSubtle,
                    borderColor: themeColors.border,
                    color: themeColors.textPrimary,
                  },
                ]}
                placeholderTextColor={themeColors.textMuted}
              />

              <Text style={[styles.modalInputLabel, { color: themeColors.textSecondary }]}>Location</Text>
              <TextInput
                value={location}
                onChangeText={setLocation}
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: themeColors.bgSubtle,
                    borderColor: themeColors.border,
                    color: themeColors.textPrimary,
                  },
                ]}
                placeholderTextColor={themeColors.textMuted}
              />

              <Text style={[styles.modalInputLabel, { color: themeColors.textSecondary }]}>Contact Phone</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: themeColors.bgSubtle,
                    borderColor: themeColors.border,
                    color: themeColors.textPrimary,
                  },
                ]}
                placeholderTextColor={themeColors.textMuted}
              />

              {/* Physical Stats */}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalInputLabel, { color: themeColors.textSecondary }]}>Age</Text>
                  <TextInput
                    value={age}
                    onChangeText={setAge}
                    keyboardType="numeric"
                    style={[
                      styles.modalInput,
                      {
                        backgroundColor: themeColors.bgSubtle,
                        borderColor: themeColors.border,
                        color: themeColors.textPrimary,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalInputLabel, { color: themeColors.textSecondary }]}>Height (cm)</Text>
                  <TextInput
                    value={height}
                    onChangeText={setHeight}
                    keyboardType="numeric"
                    style={[
                      styles.modalInput,
                      {
                        backgroundColor: themeColors.bgSubtle,
                        borderColor: themeColors.border,
                        color: themeColors.textPrimary,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalInputLabel, { color: themeColors.textSecondary }]}>Weight (kg)</Text>
                  <TextInput
                    value={weight}
                    onChangeText={setWeight}
                    keyboardType="numeric"
                    style={[
                      styles.modalInput,
                      {
                        backgroundColor: themeColors.bgSubtle,
                        borderColor: themeColors.border,
                        color: themeColors.textPrimary,
                      },
                    ]}
                  />
                </View>
              </View>

              <Text style={[styles.modalInputLabel, { color: themeColors.textSecondary }]}>Payout UPI ID</Text>
              <TextInput
                value={upiId}
                onChangeText={setUpiId}
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: themeColors.bgSubtle,
                    borderColor: themeColors.border,
                    color: themeColors.textPrimary,
                  },
                ]}
                placeholderTextColor={themeColors.textMuted}
              />

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: themeColors.accent }]}
                onPress={handleSaveProfile}
                activeOpacity={0.8}
              >
                <Text style={styles.saveBtnText}>Save Profile</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Sub Modals (Personal Info, UPI) */}
      {activeSubModal && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setActiveSubModal(null)}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setActiveSubModal(null)}
          >
            <View
              style={[
                styles.subModalCard,
                {
                  backgroundColor: themeColors.bgCard,
                  borderColor: themeColors.border,
                },
              ]}
              onStartShouldSetResponder={() => true}
            >
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>
                  {activeSubModal === 'PERSONAL'
                    ? 'Personal Information'
                    : 'Payout UPI Details'}
                </Text>
                <TouchableOpacity onPress={() => setActiveSubModal(null)}>
                  <Ionicons name="close" size={22} color={themeColors.textPrimary} />
                </TouchableOpacity>
              </View>

              {activeSubModal === 'PERSONAL' && (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Name: {name}</Text>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Location: {location}</Text>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Phone: {phone}</Text>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Studio Email: {session?.email}</Text>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Role: {session?.primaryRole} (Staff Crew)</Text>
                </View>
              )}

              {activeSubModal === 'UPI' && (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• UPI ID: {upiId}</Text>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Payee Name: {name}</Text>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Settlement Mode: Monthly Bank Transfer</Text>
                  <Text style={[styles.subModalText, { color: themeColors.textPrimary }]}>• Status: Verified with Studio Accounts Desk</Text>
                </View>
              )}

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: themeColors.accent, marginTop: 16 }]}
                onPress={() => setActiveSubModal(null)}
              >
                <Text style={styles.saveBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Modal>
      )}

      {/* Dedicated Camera Kit & Gear Locker Modal */}
      <GearLockerModal
        visible={gearModalVisible}
        onClose={() => setGearModalVisible(false)}
        initialKit={gearKitData}
        onSave={handleSaveGearKit}
        isDark={isDark}
      />

      {/* Modal: Change Profile Picture (DP) */}
      <Modal
        visible={dpModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDpModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDpModalVisible(false)} />
          <View
            style={[
              styles.dpModalSheet,
              {
                backgroundColor: isDark ? '#1C222B' : '#FFFFFF',
                borderColor: themeColors.border,
              },
            ]}
          >
            {/* Header */}
            <View style={styles.dpModalHeader}>
              <View>
                <Text style={[styles.dpModalTitle, { color: themeColors.textPrimary }]}>
                  Change Profile Picture
                </Text>
                <Text style={[styles.dpModalSubtitle, { color: themeColors.textSecondary }]}>
                  Select photo from gallery, camera, or studio presets
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setDpModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={24} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Current DP Large Preview */}
            <View style={styles.dpPreviewContainer}>
              <View style={[styles.dpPreviewRing, { borderColor: themeColors.accent }]}>
                <Image source={{ uri: avatarUrl }} style={styles.dpPreviewImg} />
              </View>
              <Text style={[styles.dpPreviewName, { color: themeColors.textPrimary }]}>
                {name}
              </Text>
              <Text style={[styles.dpPreviewRole, { color: themeColors.textMuted }]}>
                Current Display Picture (DP)
              </Text>
            </View>

            {/* Action Cards: Gallery & Camera */}
            <View style={styles.dpActionsRow}>
              <TouchableOpacity
                style={[
                  styles.dpActionCard,
                  {
                    backgroundColor: isDark ? '#252D3A' : '#F8FAFC',
                    borderColor: isDark ? '#374151' : '#E2E8F0',
                  },
                ]}
                onPress={handlePickFromGallery}
                activeOpacity={0.75}
              >
                <View style={[styles.dpActionIconBox, { backgroundColor: 'rgba(255, 85, 0, 0.12)' }]}>
                  <Ionicons name="images" size={22} color="#FF5500" />
                </View>
                <Text style={[styles.dpActionCardTitle, { color: themeColors.textPrimary }]}>
                  Choose Photo
                </Text>
                <Text style={[styles.dpActionCardSub, { color: themeColors.textSecondary }]}>
                  From Gallery
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dpActionCard,
                  {
                    backgroundColor: isDark ? '#252D3A' : '#F8FAFC',
                    borderColor: isDark ? '#374151' : '#E2E8F0',
                  },
                ]}
                onPress={handleTakePhoto}
                activeOpacity={0.75}
              >
                <View style={[styles.dpActionIconBox, { backgroundColor: 'rgba(13, 148, 136, 0.12)' }]}>
                  <Ionicons name="camera" size={22} color="#0D9488" />
                </View>
                <Text style={[styles.dpActionCardTitle, { color: themeColors.textPrimary }]}>
                  Take Photo
                </Text>
                <Text style={[styles.dpActionCardSub, { color: themeColors.textSecondary }]}>
                  Use Camera
                </Text>
              </TouchableOpacity>
            </View>

            {/* Studio Avatar Presets */}
            <View style={styles.dpPresetsSection}>
              <Text style={[styles.dpPresetsTitle, { color: themeColors.textPrimary }]}>
                Studio Avatar Presets
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.dpPresetsScroll}
              >
                {STUDIO_AVATAR_PRESETS.map(preset => {
                  const isSelected = avatarUrl === preset.url;
                  return (
                    <TouchableOpacity
                      key={preset.id}
                      style={[
                        styles.dpPresetItem,
                        isSelected && { borderColor: '#FF5500', borderWidth: 2 },
                      ]}
                      onPress={() => handleSaveNewAvatar(preset.url)}
                      activeOpacity={0.75}
                    >
                      <Image source={{ uri: preset.url }} style={styles.dpPresetImg} />
                      {isSelected && (
                        <View style={styles.dpPresetCheckmark}>
                          <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                        </View>
                      )}
                      <Text
                        style={[
                          styles.dpPresetLabel,
                          { color: isSelected ? '#FF5500' : themeColors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {preset.label.split(' ')[0]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: View & Award Agent Achievements */}
      <AchievementsModal
        visible={achievementsModalVisible}
        onClose={() => setAchievementsModalVisible(false)}
        memberId={agentId}
        memberName={name}
        memberAvatar={avatarUrl}
        memberRole={session?.agentProfession === 'BOTH' ? 'Lead Photographer & Cinematographer' : 'Lead Photographer'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 20,
    paddingRight: 64,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  circleGlassBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBarTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
  },

  /* Hero Card */
  heroGlassCard: {
    borderRadius: 28,
    borderWidth: 1.2,
    padding: 18,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarBorder: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    overflow: 'hidden',
  },
  dpCameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FF5500',
    borderColor: '#FFFFFF',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 11,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 5,
  },
  dpAchievementPin: {
    position: 'absolute',
    top: -4,
    right: -4,
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 4,
    elevation: 6,
  },
  achievementsCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 14,
  },
  achievementsCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  achievementsCardTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  badgeCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeCountText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  achievementsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  achievementMiniItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
  },
  achievementMiniTitle: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 4,
    textAlign: 'center',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  heroInfoCol: {
    flex: 1,
  },
  heroNameText: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  heroSubtitleText: {
    fontSize: 13,
    marginTop: 2,
  },
  roleBadgeContainer: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 5,
  },
  heroRolePillText: {
    fontSize: 11,
    fontWeight: '600',
  },

  /* Metric Stat Pills */
  statPillsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  metricPill: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
    marginTop: 4,
  },
  metricValueNum: {
    fontSize: 18,
    fontWeight: '800',
  },
  metricUnit: {
    fontSize: 11,
    fontWeight: '600',
  },
  statsToggleHint: {
    fontSize: 10,
    textAlign: 'center',
    marginTop: 10,
  },

  /* Section Styles */
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 22,
    marginBottom: 10,
    letterSpacing: 0.2,
  },
  sectionGlassCard: {
    borderRadius: 26,
    borderWidth: 1.2,
    padding: 12,
    gap: 10,
  },
  capsuleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  capsuleIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  capsuleRowTitle: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  capsuleRowSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  verifiedBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  verifiedBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },

  /* Signature Inverted Switch: Pill track with round thumb */
  switchTrack: {
    width: 48,
    height: 26,
    borderRadius: 13,
    padding: 3,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  switchThumbRight: {
    alignSelf: 'flex-end',
  },
  switchThumbLeft: {
    alignSelf: 'flex-start',
  },

  /* Modals */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    borderWidth: 1,
    maxHeight: '85%',
  },
  subModalCard: {
    margin: 24,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1.2,
    alignSelf: 'center',
    width: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalInputLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 4,
  },
  modalInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  saveBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 10,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  subModalText: {
    fontSize: 14,
    lineHeight: 22,
  },
  dpModalSheet: {
    width: '92%',
    maxWidth: 420,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  dpModalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  dpModalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  dpModalSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  dpPreviewContainer: {
    alignItems: 'center',
    marginVertical: 12,
  },
  dpPreviewRing: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 3,
    overflow: 'hidden',
    shadowColor: '#FF5500',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  dpPreviewImg: {
    width: '100%',
    height: '100%',
  },
  dpPreviewName: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 8,
  },
  dpPreviewRole: {
    fontSize: 11.5,
    marginTop: 2,
  },
  dpActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  dpActionCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    alignItems: 'center',
  },
  dpActionIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  dpActionCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  dpActionCardSub: {
    fontSize: 11,
    marginTop: 2,
  },
  dpPresetsSection: {
    marginTop: 18,
  },
  dpPresetsTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
  },
  dpPresetsScroll: {
    gap: 10,
    paddingVertical: 4,
  },
  dpPresetItem: {
    alignItems: 'center',
    width: 58,
    padding: 3,
    borderRadius: 30,
    position: 'relative',
  },
  dpPresetImg: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  dpPresetCheckmark: {
    position: 'absolute',
    top: 0,
    right: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FF5500',
    borderColor: '#FFFFFF',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dpPresetLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
  },
});
