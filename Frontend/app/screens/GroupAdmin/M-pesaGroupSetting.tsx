import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  SafeAreaView,
  TouchableOpacity,
  Image,
  TextInput,
  Switch,
  Modal,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import GroupAdminBottomNav from '../../components/GroupAdminBottomNav';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';

interface Group {
  id: string;
  groupName: string;
  mpesaConsumerKey: string;
  mpesaConsumerSecret: string;
  mpesaBusinessShortcode: string;
  mpesaPasskey: string;
  mpesaCallbackUrl: string;
  mpesaIsActive: boolean;
  mpesaLastConfigured: string;
}

interface MpesaConfig {
  groupId: string;
  groupName: string;
  businessShortcode: string;
  callbackUrl: string;
  isActive: boolean;
  lastConfigured: string;
  hasConsumerKey: boolean;
  hasConsumerSecret: boolean;
  hasPasskey: boolean;
}

export default function GroupMpesaSettingsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showSecrets, setShowSecrets] = useState(false);
  const [configStatus, setConfigStatus] = useState<MpesaConfig | null>(null);

  // Collapsible cards
  const [editOpen, setEditOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Popup modals
  const [popup, setPopup] = useState<{ title: string; message: string; onOk?: () => void } | null>(null);
  const showAlert = (title: string, message: string, onOk?: () => void) => setPopup({ title, message, onOk });
  const closePopup = () => {
    const cb = popup?.onOk;
    setPopup(null);
    if (cb) cb();
  };
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Form fields
  const [mpesaConsumerKey, setMpesaConsumerKey] = useState('');
  const [mpesaConsumerSecret, setMpesaConsumerSecret] = useState('');
  const [mpesaBusinessShortcode, setMpesaBusinessShortcode] = useState('');
  const [mpesaPasskey, setMpesaPasskey] = useState('');
  const [mpesaCallbackUrl, setMpesaCallbackUrl] = useState('');
  const [mpesaIsActive, setMpesaIsActive] = useState(true);

  useFocusEffect(
    React.useCallback(() => {
      fetchGroups();
    }, [])
  );

  const fetchGroups = async () => {
    try {
      const userId = await AsyncStorage.getItem('userId');
      if (!userId) {
        setLoading(false);
        return;
      }

      const response = await fetch(`${BASE_URL}/groups/groupadmin/${userId}`);
      if (!response.ok) throw new Error('Failed to fetch groups');

      const data = await response.json();
      setGroups(data);

      if (data.length > 0) {
        await selectGroup(data[0], true);
      }
    } catch (error) {
      console.error('Error fetching groups:', error);
      showAlert('Error', 'Failed to load groups');
    } finally {
      setLoading(false);
    }
  };

  // silent = refresh in place without the full-screen loader
  const selectGroup = async (group: Group, silent = false) => {
    setSelectedGroup(group);

    if (!silent) {
      setLoading(true);
      setEditOpen(false);
      setConfigStatus(null);
      setMpesaBusinessShortcode('');
      setMpesaCallbackUrl('');
    }

    try {
      const configResponse = await fetch(`${BASE_URL}/groups/${group.id}/mpesa/config`);
      if (configResponse.ok) {
        const configData = await configResponse.json();
        if (configData.status === 200 && configData.config) {
          const config = configData.config;
          setConfigStatus(config);
          setMpesaBusinessShortcode(config.businessShortcode || '');
          setMpesaCallbackUrl(config.callbackUrl || '');
          setMpesaIsActive(config.isActive !== undefined ? config.isActive : true);
        }
      }
      // Secrets are never shown. The fields start empty every time.
      setMpesaConsumerKey('');
      setMpesaConsumerSecret('');
      setMpesaPasskey('');
    } catch (error) {
      console.error('Error fetching MPESA config:', error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleSaveSettings = () => {
    if (!selectedGroup) return;

    if (!mpesaBusinessShortcode.trim()) {
      showAlert('Missing information', 'Business Shortcode is required.');
      return;
    }

    if (!mpesaConsumerKey.trim() || !mpesaConsumerSecret.trim() || !mpesaPasskey.trim()) {
      showAlert(
        'Missing information',
        'For security, enter the Consumer Key, Consumer Secret and Passkey again to save changes.'
      );
      return;
    }

    setConfirmOpen(true);
  };

  const performSave = async () => {
    if (!selectedGroup) return;

    setConfirmOpen(false);
    setSaving(true);

    try {
      const userId = await AsyncStorage.getItem('userId');

      const payload = {
        consumerKey: mpesaConsumerKey.trim(),
        consumerSecret: mpesaConsumerSecret.trim(),
        businessShortcode: mpesaBusinessShortcode.trim(),
        passkey: mpesaPasskey.trim(),
        callbackUrl: mpesaCallbackUrl.trim(),
      };

      const response = await fetch(`${BASE_URL}/groups/${selectedGroup.id}/mpesa/configure`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': userId || '',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (response.ok && data.status === 200) {
        showAlert('Saved', data.message || 'M-PESA settings updated successfully.', () => {
          setEditOpen(false);
          setShowSecrets(false);
          selectGroup(selectedGroup, true);
        });
      } else {
        showAlert('Could not save', data.message || 'Failed to update M-PESA settings.');
      }
    } catch (error) {
      console.error('Error saving MPESA config:', error);
      showAlert('Error', 'Something went wrong while saving. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMpesa = async (active: boolean) => {
    if (!selectedGroup) return;

    setSaving(true);

    try {
      const userId = await AsyncStorage.getItem('userId');

      const response = await fetch(
        `${BASE_URL}/groups/${selectedGroup.id}/mpesa/toggle?active=${active}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-User-Id': userId || '',
          },
        }
      );

      const data = await response.json();

      if (response.ok && data.status === 200) {
        setMpesaIsActive(active);
        showAlert('Done', data.message || `M-PESA ${active ? 'turned on' : 'turned off'}.`);
        selectGroup(selectedGroup, true);
      } else {
        showAlert('Error', data.message || 'Failed to change M-PESA status.');
      }
    } catch (error) {
      console.error('Error toggling MPESA:', error);
      showAlert('Error', 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConfiguration = async () => {
    if (!selectedGroup) return;

    setTesting(true);

    try {
      const response = await fetch(`${BASE_URL}/groups/${selectedGroup.id}/mpesa/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      const data = await response.json();

      if (response.ok && data.status === 200) {
        const t = data.testResult;
        let message = 'Your M-PESA configuration is valid.\n\n';
        message += `Group: ${t.group}\n`;
        message += `Shortcode: ${t.businessShortcode}\n`;
        message += `Callback URL: ${t.callbackUrl || 'Not set'}\n`;
        message += `Status: ${t.isActive ? 'Active' : 'Inactive'}\n`;
        message += `Last configured: ${t.lastConfigured ? new Date(t.lastConfigured).toLocaleString() : 'Never'}`;
        showAlert('Test passed', message);
      } else {
        showAlert('Test failed', data.message || 'M-PESA configuration test failed.');
      }
    } catch (error) {
      console.error('Error testing MPESA:', error);
      showAlert('Error', 'Failed to test M-PESA configuration.');
    } finally {
      setTesting(false);
    }
  };

  const handleUpdateCallbackUrl = async () => {
    if (!selectedGroup || !mpesaCallbackUrl.trim()) {
      showAlert('Missing information', 'Enter a callback URL first.');
      return;
    }

    setSaving(true);

    try {
      const userId = await AsyncStorage.getItem('userId');

      const response = await fetch(
        `${BASE_URL}/groups/${selectedGroup.id}/mpesa/callback?callbackUrl=${encodeURIComponent(
          mpesaCallbackUrl.trim()
        )}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-User-Id': userId || '',
          },
        }
      );

      const data = await response.json();

      if (response.ok && data.status === 200) {
        showAlert('Saved', data.message || 'Callback URL updated.');
        selectGroup(selectedGroup, true);
      } else {
        showAlert('Could not save', data.message || 'Failed to update callback URL.');
      }
    } catch (error) {
      console.error('Error updating callback URL:', error);
      showAlert('Error', 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'Never';
    try {
      return new Date(dateString).toLocaleString();
    } catch {
      return 'Invalid date';
    }
  };

  const hasMpesaConfig =
    !!configStatus &&
    (configStatus.hasConsumerKey || configStatus.hasConsumerSecret || configStatus.hasPasskey);

  const renderHeader = () =>
    !isDesktop ? (
      <View style={styles.headerContainer}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
          <View style={styles.appTitleContainer}>
            <Text style={styles.titleBlack}>MAN</Text>
            <Text style={styles.titleGreen}>POWER</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => router.replace('/(groupadmin)/dashboard')}>
          <Text style={styles.headerButtonText}>← Home</Text>
        </TouchableOpacity>
      </View>
    ) : null;

  const renderGroupSelector = () => {
    if (groups.length <= 1) return null;

    return (
      <View style={styles.groupSelectorContainer}>
        <Text style={styles.groupSelectorLabel}>Group</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {groups.map((group) => (
            <TouchableOpacity
              key={group.id}
              style={[
                styles.groupSelectorButton,
                selectedGroup?.id === group.id && styles.groupSelectorButtonActive,
              ]}
              onPress={() => selectGroup(group)}
            >
              <Text
                style={[
                  styles.groupSelectorText,
                  selectedGroup?.id === group.id && styles.groupSelectorTextActive,
                ]}
                numberOfLines={1}
              >
                {group.groupName}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  };

  const renderCredential = (label: string, isSet?: boolean) => (
    <View style={styles.credItem}>
      <Text style={styles.credLabel}>{label}</Text>
      <View style={[styles.credBadge, isSet ? styles.credBadgeOk : styles.credBadgeMissing]}>
        <Text style={[styles.credBadgeText, isSet ? styles.credTextOk : styles.credTextMissing]}>
          {isSet ? 'Saved' : 'Missing'}
        </Text>
      </View>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        {renderHeader()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2196F3" />
          <Text style={styles.loadingText}>Loading M-PESA settings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      {renderHeader()}

      <ScrollView contentContainerStyle={[styles.container, isDesktop && styles.containerDesktop]}>
        <Text style={styles.screenTitle}>M-PESA Configuration</Text>
        <Text style={styles.screenSubtitle}>Payment settings for your group</Text>

        {renderGroupSelector()}

        {selectedGroup ? (
          <>
            {/* ===== STATUS CARD (always visible) ===== */}
            <View style={styles.card}>
              <View style={styles.statusRow}>
                <View style={{ flex: 1 }}>
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: mpesaIsActive ? '#E8F5E9' : '#FFEBEE' },
                    ]}
                  >
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: mpesaIsActive ? '#4CAF50' : '#F44336' },
                      ]}
                    />
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: mpesaIsActive ? '#2E7D32' : '#C62828' },
                      ]}
                    >
                      {mpesaIsActive ? 'Active' : 'Inactive'}
                    </Text>
                  </View>
                  <Text style={styles.lastConfiguredText}>
                    {configStatus?.lastConfigured
                      ? `Last configured ${formatDate(configStatus.lastConfigured)}`
                      : 'Not configured yet'}
                  </Text>
                </View>

                <View style={styles.switchWrap}>
                  <Text style={styles.switchLabel}>Accept M-PESA</Text>
                  <Switch
                    value={mpesaIsActive}
                    onValueChange={handleToggleMpesa}
                    trackColor={{ false: '#B0BEC5', true: '#4CAF50' }}
                    thumbColor="#fff"
                    disabled={saving}
                  />
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Business shortcode</Text>
                <Text style={styles.summaryValue}>{configStatus?.businessShortcode || 'Not set'}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Callback URL</Text>
                <Text style={styles.summaryValue} numberOfLines={2}>
                  {configStatus?.callbackUrl || 'Not set'}
                </Text>
              </View>

              <View style={styles.credRow}>
                {renderCredential('Key', configStatus?.hasConsumerKey)}
                {renderCredential('Secret', configStatus?.hasConsumerSecret)}
                {renderCredential('Passkey', configStatus?.hasPasskey)}
              </View>

              <TouchableOpacity
                style={styles.testButton}
                onPress={handleTestConfiguration}
                disabled={testing}
              >
                {testing ? (
                  <ActivityIndicator size="small" color="#1976D2" />
                ) : (
                  <>
                    <Ionicons name="pulse-outline" size={16} color="#1976D2" />
                    <Text style={styles.testButtonText}>Test configuration</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* ===== EDIT CARD (collapsible) ===== */}
            <View style={styles.card}>
              <TouchableOpacity
                style={styles.collapseHeader}
                onPress={() => setEditOpen(!editOpen)}
                activeOpacity={0.85}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.collapseTitle}>
                    {hasMpesaConfig ? 'Update credentials' : 'Set up M-PESA'}
                  </Text>
                  <Text style={styles.collapseHint}>
                    {editOpen
                      ? 'Fill in the fields, then save'
                      : hasMpesaConfig
                      ? 'Change the shortcode, keys or callback URL'
                      : 'Add your Safaricom credentials to start accepting payments'}
                  </Text>
                </View>
                <Ionicons
                  name={editOpen ? 'chevron-up' : 'chevron-down'}
                  size={22}
                  color="#1565C0"
                />
              </TouchableOpacity>

              {editOpen && (
                <View style={styles.collapseBody}>
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Business shortcode *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g., 174379"
                      placeholderTextColor="#999"
                      value={mpesaBusinessShortcode}
                      onChangeText={setMpesaBusinessShortcode}
                      keyboardType="numeric"
                    />
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Consumer key *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={configStatus?.hasConsumerKey ? 'Saved. Enter a new value' : 'Enter consumer key'}
                      placeholderTextColor="#999"
                      value={mpesaConsumerKey}
                      onChangeText={setMpesaConsumerKey}
                      secureTextEntry={!showSecrets}
                      autoCapitalize="none"
                    />
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Consumer secret *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={configStatus?.hasConsumerSecret ? 'Saved. Enter a new value' : 'Enter consumer secret'}
                      placeholderTextColor="#999"
                      value={mpesaConsumerSecret}
                      onChangeText={setMpesaConsumerSecret}
                      secureTextEntry={!showSecrets}
                      autoCapitalize="none"
                    />
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Passkey *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={configStatus?.hasPasskey ? 'Saved. Enter a new value' : 'Enter passkey'}
                      placeholderTextColor="#999"
                      value={mpesaPasskey}
                      onChangeText={setMpesaPasskey}
                      secureTextEntry={!showSecrets}
                      autoCapitalize="none"
                    />
                  </View>

                  <TouchableOpacity style={styles.showToggle} onPress={() => setShowSecrets(!showSecrets)}>
                    <Ionicons
                      name={showSecrets ? 'eye-off-outline' : 'eye-outline'}
                      size={16}
                      color="#1976D2"
                    />
                    <Text style={styles.showToggleText}>{showSecrets ? 'Hide values' : 'Show values'}</Text>
                  </TouchableOpacity>

                  {hasMpesaConfig && (
                    <Text style={styles.noteText}>
                      Saved keys are never shown. Enter all three again to change any of them.
                    </Text>
                  )}

                  <TouchableOpacity
                    style={[styles.saveButton, saving && styles.saveButtonDisabled]}
                    onPress={handleSaveSettings}
                    disabled={saving}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.saveButtonText}>Save M-PESA settings</Text>
                    )}
                  </TouchableOpacity>

                  <View style={styles.divider} />

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Callback URL</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="https://your-server.com/mpesa/callback"
                      placeholderTextColor="#999"
                      value={mpesaCallbackUrl}
                      onChangeText={setMpesaCallbackUrl}
                      autoCapitalize="none"
                    />
                    <TouchableOpacity
                      style={styles.callbackButton}
                      onPress={handleUpdateCallbackUrl}
                      disabled={saving}
                    >
                      <Text style={styles.callbackButtonText}>Update callback URL only</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {/* ===== HELP CARD (collapsible) ===== */}
            <View style={styles.card}>
              <TouchableOpacity
                style={styles.collapseHeader}
                onPress={() => setHelpOpen(!helpOpen)}
                activeOpacity={0.85}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.collapseTitle}>Where do I find these?</Text>
                </View>
                <Ionicons
                  name={helpOpen ? 'chevron-up' : 'chevron-down'}
                  size={22}
                  color="#1565C0"
                />
              </TouchableOpacity>

              {helpOpen && (
                <View style={styles.collapseBody}>
                  <Text style={styles.helpText}>
                    Get the Consumer Key, Consumer Secret and Passkey from the Safaricom Developer Portal.
                  </Text>
                  <Text style={styles.helpText}>The business shortcode is your Paybill or Till number.</Text>
                  <Text style={styles.helpText}>
                    The callback URL must be publicly reachable. Use HTTPS if you can.
                  </Text>
                </View>
              )}
            </View>
          </>
        ) : (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No groups found</Text>
            <Text style={styles.emptySubtext}>You need to be a group admin to configure M-PESA.</Text>
          </View>
        )}
      </ScrollView>

      {/* ===== CONFIRM SAVE MODAL ===== */}
      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>Update M-PESA settings?</Text>
            <Text style={styles.popupMessage}>
              This replaces the saved credentials for {selectedGroup?.groupName}.
            </Text>
            <View style={styles.popupRow}>
              <TouchableOpacity
                style={[styles.popupBtn, styles.popupBtnGhost]}
                onPress={() => setConfirmOpen(false)}
              >
                <Text style={styles.popupBtnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.popupBtn} onPress={performSave}>
                <Text style={styles.popupBtnText}>Update</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===== MESSAGE MODAL ===== */}
      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={closePopup}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{popup?.title}</Text>
            <Text style={styles.popupMessage}>{popup?.message}</Text>
            <TouchableOpacity style={styles.popupBtnFull} onPress={closePopup}>
              <Text style={styles.popupBtnText}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <GroupAdminBottomNav current="none" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#E3F2FD' },

  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: '#90CAF9',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(100, 181, 246, 1)',
    elevation: 3,
  },
  logo: { width: 40, height: 40, resizeMode: 'contain', marginRight: 8 },
  appTitleContainer: { flexDirection: 'row', alignItems: 'center' },
  titleBlack: { fontSize: 22, fontWeight: 'bold', color: '#000' },
  titleGreen: { fontSize: 22, fontWeight: 'bold', color: '#4CAF50', marginLeft: 4 },
  headerButtonText: { fontSize: 14, color: '#1565C0', fontWeight: '600' },

  container: { padding: 16, paddingBottom: 100 },
  containerDesktop: { width: '100%' },
  screenTitle: { fontSize: 22, fontWeight: 'bold', color: '#1733a5', marginBottom: 2 },
  screenSubtitle: { fontSize: 13, color: '#607D8B', marginBottom: 16 },

  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, fontSize: 15, color: '#666' },

  groupSelectorContainer: { marginBottom: 14 },
  groupSelectorLabel: { fontSize: 12, fontWeight: '600', color: '#607D8B', marginBottom: 6 },
  groupSelectorButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD',
    marginRight: 8,
  },
  groupSelectorButtonActive: { backgroundColor: '#2196F3', borderColor: '#2196F3' },
  groupSelectorText: { fontSize: 13, color: '#333', fontWeight: '600' },
  groupSelectorTextActive: { color: '#fff' },

  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    elevation: 1,
  },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  statusPillText: { fontSize: 13, fontWeight: 'bold' },
  lastConfiguredText: { fontSize: 11, color: '#78909C', marginTop: 6 },
  switchWrap: { alignItems: 'center' },
  switchLabel: { fontSize: 11, color: '#607D8B', marginBottom: 2 },

  divider: { height: 1, backgroundColor: '#ECEFF1', marginVertical: 12 },

  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    gap: 12,
  },
  summaryLabel: { fontSize: 12, color: '#78909C' },
  summaryValue: { fontSize: 13, color: '#263238', fontWeight: '600', flex: 1, textAlign: 'right' },

  credRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  credItem: {
    flex: 1,
    backgroundColor: '#F5F7FA',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  credLabel: { fontSize: 11, color: '#78909C', marginBottom: 4 },
  credBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  credBadgeOk: { backgroundColor: '#E8F5E9' },
  credBadgeMissing: { backgroundColor: '#FFEBEE' },
  credBadgeText: { fontSize: 11, fontWeight: 'bold' },
  credTextOk: { color: '#2E7D32' },
  credTextMissing: { color: '#C62828' },

  testButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#E3F2FD',
  },
  testButtonText: { color: '#1976D2', fontSize: 14, fontWeight: '600' },

  collapseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  collapseTitle: { fontSize: 15, fontWeight: 'bold', color: '#1565C0' },
  collapseHint: { fontSize: 12, color: '#78909C', marginTop: 2 },
  collapseBody: { marginTop: 14 },

  inputGroup: { marginBottom: 12 },
  inputLabel: { fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 5 },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#333',
    backgroundColor: '#FAFAFA',
  },

  showToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    marginBottom: 6,
  },
  showToggleText: { color: '#1976D2', fontSize: 13, fontWeight: '600' },
  noteText: { fontSize: 12, color: '#78909C', marginBottom: 12 },

  saveButton: {
    backgroundColor: '#2196F3',
    paddingVertical: 13,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonDisabled: { backgroundColor: '#90CAF9' },
  saveButtonText: { color: '#fff', fontSize: 15, fontWeight: 'bold' },

  callbackButton: {
    marginTop: 8,
    paddingVertical: 9,
    backgroundColor: '#E3F2FD',
    borderRadius: 8,
    alignItems: 'center',
  },
  callbackButtonText: { color: '#1976D2', fontSize: 13, fontWeight: '600' },

  helpText: { fontSize: 13, color: '#555', marginBottom: 6, lineHeight: 18 },

  emptyContainer: { alignItems: 'center', padding: 40 },
  emptyText: { fontSize: 18, fontWeight: 'bold', color: '#666' },
  emptySubtext: { fontSize: 14, color: '#999', marginTop: 8, textAlign: 'center' },

  popupOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  popupCard: { width: '100%', maxWidth: 380, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 17, fontWeight: 'bold', color: '#000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 14, color: '#333', textAlign: 'center', marginBottom: 18, lineHeight: 20 },
  popupRow: { flexDirection: 'row', gap: 10 },
  popupBtn: { flex: 1, backgroundColor: '#1976D2', paddingVertical: 11, borderRadius: 8, alignItems: 'center' },
  popupBtnFull: { backgroundColor: '#1976D2', paddingVertical: 11, borderRadius: 8, alignItems: 'center' },
  popupBtnGhost: { backgroundColor: '#EEEEEE' },
  popupBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
  popupBtnGhostText: { color: '#333', fontWeight: 'bold', fontSize: 14 },
});