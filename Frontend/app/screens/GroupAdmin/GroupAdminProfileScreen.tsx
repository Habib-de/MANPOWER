import React, { useEffect, useState } from 'react';
import {
  SafeAreaView, ScrollView, StyleSheet, Text, View, Image, TouchableOpacity,
  ActivityIndicator, RefreshControl, Modal, TextInput, useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import GroupAdminBottomNav from '../../components/GroupAdminBottomNav';
import { API_BASE_URL as BASE_URL } from '../../../utils/config';

interface Group {
  id: string;
  groupName: string;
  description: string;
  creationDate: string;
  status: string;
  members?: any[];
}

interface Popup {
  type?: 'profile' | 'password' | 'group'; // no type = plain message
  title: string;
  message?: string;
  error?: string;
  id?: string;
  values?: Record<string, string>;
}

const LABELS: Record<string, string> = {
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email',
  phoneNumber: 'Phone number',
  currentPassword: 'Current password',
  newPassword: 'New password (8 characters or more)',
  confirmPassword: 'Repeat new password',
  groupName: 'Group name',
  description: 'Description',
};

const STORED = [
  'userId', 'userFirstName', 'userLastName', 'userEmail', 'userPhoneNumber',
  'userJoinDate', 'userStatus', 'userRole',
];

const formatDate = (value?: string) => (value ? new Date(value).toLocaleDateString() : 'Not available');

function GroupAdminProfileScreen(): React.JSX.Element {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [user, setUser] = useState<Record<string, string>>({});
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [popup, setPopup] = useState<Popup | null>(null);

  const showAlert = (title: string, message: string) => setPopup({ title, message });

  const setValue = (key: string, text: string) =>
    setPopup((p) => p && { ...p, error: '', values: { ...p.values, [key]: text } });

  const load = async () => {
    try {
      const pairs = await AsyncStorage.multiGet(STORED);
      const data = Object.fromEntries(pairs.map(([k, v]) => [k, v || '']));
      setUser(data);
      if (!data.userId) return;

      const res = await fetch(`${BASE_URL}/groups/groupadmin/${data.userId}`);
      if (!res.ok) throw new Error(`Status ${res.status}`);
      setGroups(await res.json());
    } catch (error) {
      console.error('Error loading profile:', error);
      showAlert('Could not load', 'Check your connection and pull down to try again.');
    }
  };

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const editProfile = () =>
    setPopup({
      type: 'profile',
      title: 'Edit profile',
      values: {
        firstName: user.userFirstName || '',
        lastName: user.userLastName || '',
        email: user.userEmail || '',
        phoneNumber: user.userPhoneNumber || '',
      },
    });

  const changePassword = () =>
    setPopup({
      type: 'password',
      title: 'Change password',
      values: { currentPassword: '', newPassword: '', confirmPassword: '' },
    });

  const editGroup = (group: Group) =>
    setPopup({
      type: 'group',
      title: 'Edit group',
      id: group.id,
      values: {
        groupName: group.groupName || '',
        description: group.description || '',
        status: group.status || 'Active',
      },
    });

  const save = async () => {
    if (!popup?.type || !popup.values) return;
    const { type, id, values } = popup;

    if (type === 'password' && values.newPassword !== values.confirmPassword) {
      setPopup({ ...popup, error: 'New passwords do not match' });
      return;
    }

    const [method, path] =
      type === 'profile' ? ['PATCH', '/me']
      : type === 'password' ? ['PUT', '/me/password']
      : ['PATCH', `/groups/${id}/details`];

    try {
      setSaving(true);
      const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setPopup({ ...popup, error: data.message || 'Could not save. Check the details.' });
        return;
      }

      if (type === 'profile') {
        const saved = await res.json();
        await AsyncStorage.multiSet([
          ['userFirstName', saved.firstName],
          ['userLastName', saved.lastName],
          ['userEmail', saved.email],
          ['userPhoneNumber', saved.phoneNumber],
        ]);
      }

      if (type !== 'password') await load();
      showAlert('Saved', type === 'password' ? 'Your password has changed.' : 'Your changes are saved.');
    } catch {
      setPopup({ ...popup, error: 'No connection. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color="#1976D2" />
      </SafeAreaView>
    );
  }

  const details = [
    { icon: 'mail-outline', label: 'Email', value: user.userEmail },
    { icon: 'call-outline', label: 'Phone', value: user.userPhoneNumber || 'Not provided' },
    { icon: 'calendar-outline', label: 'Joined', value: formatDate(user.userJoinDate) },
    { icon: 'shield-checkmark-outline', label: 'Status', value: user.userStatus },
  ];

  return (
    <SafeAreaView style={styles.screen}>
      {/* Phone header only: desktop uses the layout header */}
      {!isDesktop && (
        <View style={styles.header}>
          <View style={styles.row}>
            <Image source={require('../../../assets/images/logo.png')} style={styles.logo} resizeMode="contain" />
            <Text style={styles.logoText}>MAN<Text style={styles.logoGreen}>POWER</Text></Text>
          </View>
          <TouchableOpacity style={styles.row} onPress={() => router.replace('/(groupadmin)/dashboard')}>
            <Ionicons name="home" size={20} color="#1565C0" />
            <Text style={styles.link}>Home</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <LinearGradient
          colors={['#FFE7D1', '#DCEBFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{user.userFirstName?.[0]}{user.userLastName?.[0]}</Text>
          </View>
          <Text style={styles.name}>{user.userFirstName} {user.userLastName}</Text>
          <Text style={styles.role}>{user.userRole}</Text>

          <View style={styles.actions}>
            <TouchableOpacity style={styles.heroButton} onPress={editProfile}>
              <Ionicons name="create-outline" size={16} color="#1F4E9C" />
              <Text style={styles.heroButtonText}>Edit profile</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.heroButton} onPress={changePassword}>
              <Ionicons name="key-outline" size={16} color="#1F4E9C" />
              <Text style={styles.heroButtonText}>Change password</Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        <View style={styles.panel}>
          {details.map((item) => (
            <View key={item.label} style={styles.detail}>
              <Ionicons name={item.icon as any} size={18} color="#1976D2" />
              <Text style={styles.detailLabel}>{item.label}</Text>
              <Text style={styles.detailValue}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>My groups ({groups.length})</Text>
          <TouchableOpacity style={styles.createButton} onPress={() => router.push('/(groupadmin)/create-group')}>
            <Ionicons name="add" size={16} color="#FFF" />
            <Text style={styles.createText}>Create group</Text>
          </TouchableOpacity>
        </View>

        {groups.length === 0 && <Text style={styles.empty}>No groups yet. Create your first one.</Text>}

        {groups.map((group) => (
          <View key={group.id} style={[styles.panel, styles.groupRow]}>
            <TouchableOpacity
              style={styles.flex}
              onPress={() => router.push(`/(groupadmin)/group-details?id=${group.id}`)}
            >
              <Text style={styles.groupName}>{group.groupName}</Text>
              <Text style={styles.muted} numberOfLines={2}>{group.description || 'No description'}</Text>
              <Text style={styles.meta}>
                <Text style={group.status === 'Active' ? styles.active : styles.inactive}>{group.status}</Text>
                {`   ${group.members?.length || 0} members   Since ${formatDate(group.creationDate)}`}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconButton} onPress={() => editGroup(group)} accessibilityLabel="Edit group">
              <Ionicons name="create-outline" size={20} color="#1976D2" />
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>

      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
        <View style={styles.overlay}>
          <ScrollView style={styles.modal} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle}>{popup?.title}</Text>
            {!!popup?.message && <Text style={styles.message}>{popup.message}</Text>}

            {Object.keys(popup?.values || {}).filter((k) => k !== 'status').map((key) => {
              const secret = key.includes('Password');
              return (
                <View key={key}>
                  <Text style={styles.inputLabel}>{LABELS[key]}</Text>
                  <TextInput
                    style={styles.input}
                    value={popup?.values?.[key]}
                    onChangeText={(text) => setValue(key, text)}
                    secureTextEntry={secret}
                    autoCapitalize={secret || key === 'email' ? 'none' : 'sentences'}
                    keyboardType={key === 'email' ? 'email-address' : key === 'phoneNumber' ? 'phone-pad' : 'default'}
                    multiline={key === 'description'}
                  />
                </View>
              );
            })}

            {popup?.type === 'group' && popup.values?.status !== 'Terminated' && (
              <View style={styles.statusRow}>
                {['Active', 'Inactive'].map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={[styles.chip, popup.values?.status === s && styles.chipOn]}
                    onPress={() => setValue('status', s)}
                  >
                    <Text style={popup.values?.status === s ? styles.createText : styles.muted}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {!!popup?.error && <Text style={styles.error}>{popup.error}</Text>}

            <View style={styles.actions}>
              {popup?.type && (
                <TouchableOpacity style={[styles.button, styles.cancel]} disabled={saving} onPress={() => setPopup(null)}>
                  <Text>Cancel</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.button} disabled={saving} onPress={popup?.type ? save : () => setPopup(null)}>
                <Text style={styles.createText}>{!popup?.type ? 'OK' : saving ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <GroupAdminBottomNav current="none" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F2F7FC' },
  center: { justifyContent: 'center', alignItems: 'center' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, backgroundColor: '#BBDEFB' },
  logo: { width: 35, height: 35, marginRight: 8 },
  logoText: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  logoGreen: { color: '#4CAF50' },
  link: { color: '#1565C0', fontWeight: '600', marginLeft: 4 },
  content: { width: '100%', padding: 16, paddingBottom: 100 },
  hero: { borderRadius: 20, padding: 24, alignItems: 'center', marginBottom: 12 },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#FFF', justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontSize: 26, fontWeight: 'bold', color: '#E07A2F' },
  name: { fontSize: 22, fontWeight: 'bold', color: '#1F2A44', marginTop: 12 },
  role: { color: '#5B6785', marginBottom: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  heroButton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFF', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20 },
  heroButtonText: { color: '#1F4E9C', fontWeight: '600', fontSize: 13 },
  panel: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, marginBottom: 12 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  detailLabel: { color: '#666', width: 60 },
  detailValue: { flex: 1, textAlign: 'right', color: '#222', fontWeight: '500' },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#222' },
  createButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#1976D2', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
  createText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  empty: { textAlign: 'center', color: '#666', padding: 32 },
  groupRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  groupName: { fontSize: 16, fontWeight: 'bold', color: '#222', marginBottom: 4 },
  muted: { color: '#666', fontSize: 13 },
  meta: { color: '#666', fontSize: 12, marginTop: 8 },
  active: { color: '#2E7D32', fontWeight: 'bold' },
  inactive: { color: '#C62828', fontWeight: 'bold' },
  iconButton: { backgroundColor: '#E3F2FD', padding: 8, borderRadius: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modal: { flexGrow: 0, width: '100%', maxWidth: 400, backgroundColor: '#FFF', borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 12 },
  message: { color: '#333', marginBottom: 16 },
  inputLabel: { fontSize: 12, color: '#666', marginBottom: 4 },
  input: { borderWidth: 1, borderColor: '#CFD8DC', borderRadius: 8, padding: 10, marginBottom: 10 },
  statusRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#EEE' },
  chipOn: { backgroundColor: '#1976D2' },
  error: { color: '#C62828', fontSize: 13, marginBottom: 10 },
  button: { minWidth: 120, backgroundColor: '#1976D2', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8, alignItems: 'center', marginBottom: 24 },
  cancel: { backgroundColor: '#EEE' },
});

export default GroupAdminProfileScreen;