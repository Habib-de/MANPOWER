import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity,
  ScrollView, ActivityIndicator, SafeAreaView, Image, Platform, RefreshControl,
  Modal, Linking
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useRouter } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GroupAdminBottomNav from '../../components/GroupAdminBottomNav';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';



const toWhatsappNumber = (phone?: string) => {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('254')) return digits;
  if (digits.startsWith('0')) return '254' + digits.slice(1);
  return digits;
};

const WHATSAPP_TYPES = ['Alert', 'Information', 'Reminder', 'Urgent'];

const buildWhatsappText = (type: string, message: string) => {
  const words = (message || '').trim().split(/\s+/);
  const preview = words.slice(0, 3).join(' ') + (words.length > 3 ? '...' : '');
  return `${type}: ${preview}\nRead more on the Manpower notifications page.`;
};

const GroupAdminNotificationScreen = () => {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isPhone = width < 768;
  
  // Form State
  const [type, setType] = useState('');
  const [messageContent, setMessageContent] = useState('');
  const [channel, setChannel] = useState('InApp'); // 👈 Defaulted to InApp
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [user, setUser] = useState<any>(null);

  // Data State
  const [notifications, setNotifications] = useState<any[]>([]);
  const [fetchingNotifications, setFetchingNotifications] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [whatsappKey, setWhatsappKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Popup modals (replace window.alert / Alert.alert / window.confirm)
  const [popup, setPopup] = useState<{ title: string; message: string; onOk?: () => void } | null>(null);
  const showAlert = (title: string, message: string, onOk?: () => void) => setPopup({ title, message, onOk });
  const closePopup = () => {
    const cb = popup?.onOk;
    setPopup(null);
    if (cb) cb();
  };
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [waError, setWaError] = useState('');
  const closeWhatsapp = () => {
    setWhatsappKey(null);
    setWaError('');
  };

  const fetchUserAndNotifications = async () => {
    try {
      const id = await AsyncStorage.getItem('userId');
      const email = await AsyncStorage.getItem('userEmail');
      const groupId = await AsyncStorage.getItem('userGroupId');
      const mansoftTenantId = await AsyncStorage.getItem('userTenantId');

      if (!id || !email || !groupId || !mansoftTenantId) {
        showAlert('Error', 'Missing user data. Please log in again.', () => {
          router.replace('/(auth)');
        });
        return;
      }

      setUser({ id, email, groupId, mansoftTenantId });

            // Fetch existing notifications
      const res = await axios.get(`${BASE_URL}/notifications`);
      const allNotifications = res.data;
      
      // Filter notifications sent by this admin
      const mySentNotifications = allNotifications.filter(
        (n: any) => n.createdBy === email && WHATSAPP_TYPES.includes(n.type)
      );

      // 👇 ADD THIS: Group them by message + timestamp + type so it shows 1 card per broadcast
      const groupedMap = new Map();

      mySentNotifications.forEach((n: any) => {
        // Create a unique key based on the exact message, type, and time it was sent
        const key = `${n.messageContent}_${n.type}_${n.createdOn}`;
        
        if (!groupedMap.has(key)) {
          groupedMap.set(key, { ...n, groupKey: key, recipientCount: 1, items: [n] });
        } else {
          const existing = groupedMap.get(key);
          existing.recipientCount += 1;
          existing.items.push(n);
        }
      });

      // Convert the map back to an array and sort by newest first
      const uniqueNotifications = Array.from(groupedMap.values());
      uniqueNotifications.sort((a: any, b: any) => 
        new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime()
      );

      setNotifications(uniqueNotifications);
      return uniqueNotifications;

    } catch (error) {
      console.error('Error:', error);
      showAlert('Error', 'Failed to load data.');
      return [];
    } finally {
      setFetchingNotifications(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchUserAndNotifications();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchUserAndNotifications();
  };

  const handleSend = async () => {
    if (!type || !messageContent.trim() || !channel) {
      showAlert('Validation', 'All fields are required.');
      return;
    }
    if (!user) return;

    setLoading(true);
    const now = new Date().toISOString();
    const payload = {
      id: '',
      member: { id: user.id, group: { id: user.groupId } },
      type,
      messageContent,
      sendDate: now,
      channel,
      createdBy: user.email,
      modifiedBy: user.email,
      createdOn: now,
      modifiedOn: now,
      mansoftTenantId: user.mansoftTenantId,
      read: false,
    };

    try {
      const response = await axios.post(
        `${BASE_URL}/notifications/send-to-group/${user.groupId}`,
        payload,
        { headers: { 'Content-Type': 'application/json' } }
      );

      setType('');
      setMessageContent('');
      setShowForm(false);
      const list: any = await fetchUserAndNotifications();
      if (list && list.length > 0 && WHATSAPP_TYPES.includes(list[0].type)) {
        setWhatsappKey(list[0].groupKey); // newest broadcast: open the WhatsApp popup
      }
    } catch (error: any) {
      const msg = error.response?.data || error.message || 'Failed to send notification.';
      showAlert('Error ❌', msg.toString());
    } finally {
      setLoading(false);
    }
  };

  const sendToMemberWhatsapp = async (item: any) => {
    setWaError('');
    const phone = toWhatsappNumber(item.member?.phoneNumber);
    if (!phone) {
      setWaError('This member has no phone number.');
      return;
    }
    const text = buildWhatsappText(item.type, item.messageContent);
    try {
      await Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`);
      await axios.patch(`${BASE_URL}/notifications/${item.id}/whatsapp-sent`);
      setNotifications((prev) =>
        prev.map((g) => ({
          ...g,
          items: g.items.map((i: any) => (i.id === item.id ? { ...i, whatsappSent: true } : i)),
        }))
      );
    } catch (e) {
      setWaError('Could not open WhatsApp.');
    }
  };

  const allWhatsappSent = (g: any) => g.items.every((i: any) => i.whatsappSent);
  const whatsappGroup = notifications.find((g) => g.groupKey === whatsappKey);

  const filteredNotifications = notifications.filter((n) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (n.messageContent || '').toLowerCase().includes(q) ||
      (n.type || '').toLowerCase().includes(q)
    );
  });

  const deleteNotification = async (item: any) => {
    try {
      await Promise.all(
        item.items.map((i: any) => axios.delete(`${BASE_URL}/notifications/${i.id}`))
      );
      setNotifications((prev) => prev.filter((g) => g.groupKey !== item.groupKey));
      if (whatsappKey === item.groupKey) setWhatsappKey(null);
    } catch (e) {
      showAlert('Error', 'Failed to delete notification.');
    }
  };

    const confirmDelete = (item: any) => setDeleteTarget(item);

  const performDelete = () => {
    const item = deleteTarget;
    setDeleteTarget(null);
    if (item) deleteNotification(item);
  };

  const getTypeColor = (t: string) => {
    switch (t) {
      case 'Alert': return '#F44336';
      case 'Urgent': return '#FF5722';
      case 'Reminder': return '#FF9800';
      default: return '#2196F3';
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
            {/* Header: phone only, desktop header comes from the layout */}
      {isPhone && (
        <View style={styles.header}>
          <View style={styles.logoRow}>
            <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
            <Text style={styles.logoText}>
              MAN<Text style={{ color: '#4CAF50' }}>POWER</Text>
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.replace('/(groupadmin)/dashboard')}>
            <Text style={styles.backToHome}>← Home</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView 
        contentContainerStyle={styles.inner}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.title}>Group Notifications</Text>

        {/* COLLAPSIBLE CREATE FORM */}
        <View style={styles.formCard}>
                    <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.createToggleButton}
              onPress={() => setShowForm(!showForm)}
              activeOpacity={0.85}
            >
              <Ionicons name={showForm ? "remove-circle" : "add-circle"} size={isPhone ? 17 : 20} color="#1565C0" />
              <Text style={[styles.createToggleText, isPhone && styles.createToggleTextPhone]} numberOfLines={1}>
                {showForm ? 'Cancel' : isPhone ? 'New Notification' : 'Create New Notification'}
              </Text>
              <Ionicons name={showForm ? "chevron-up" : "chevron-down"} size={isPhone ? 15 : 18} color="#1565C0" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.monitorLink}
              onPress={() => router.push('/(groupadmin)/monitor')}
              activeOpacity={0.7}
            >
              <Ionicons name="chatbubbles-outline" size={16} color="#1976D2" />
              <Text style={styles.monitorLinkText} numberOfLines={1}>Monitor Chats</Text>
              <Ionicons name="arrow-forward" size={14} color="#1976D2" />
            </TouchableOpacity>
          </View>

          {showForm && (
            <View style={styles.formBody}>
              <Text style={styles.label}>Notification Type</Text>
              <View style={styles.chipRow}>
                {['Alert', 'Information', 'Reminder', 'Urgent'].map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.chip, type === t && styles.selectedChip]}
                    onPress={() => setType(t)}
                  >
                    <Text style={type === t ? styles.selectedChipText : styles.chipText}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Message</Text>
              <TextInput
                style={styles.textArea}
                value={messageContent}
                onChangeText={setMessageContent}
                placeholder="Type your message here..."
                placeholderTextColor="#999"
                multiline
                numberOfLines={4}
              />

             

              <TouchableOpacity
                style={[styles.sendButton, loading && { opacity: 0.7 }]}
                onPress={handleSend}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.sendButtonText}>Send Notification</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* PREVIOUS NOTIFICATIONS LIST */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Previous Notifications</Text>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={16} color="#888" />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search..."
              placeholderTextColor="#999"
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={16} color="#999" />
              </TouchableOpacity>
            )}
          </View>
        </View>
        
        {fetchingNotifications ? (
          <ActivityIndicator size="large" color="#1565C0" style={{ marginTop: 20 }} />
        ) : filteredNotifications.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="notifications-off-outline" size={48} color="#999" />
            <Text style={styles.emptyText}>
              {searchQuery.trim() ? 'No matching notifications.' : 'No notifications sent yet.'}
            </Text>
          </View>
        ) : (
                              filteredNotifications.map((item) => {
            const sentCount = item.items.filter((i: any) => i.whatsappSent).length;
            return (
              <TouchableOpacity
                key={item.groupKey}
                style={styles.notificationCard}
                onPress={() => router.push('/(groupadmin)/monitor')}
                activeOpacity={0.7}
              >
                <View style={styles.notifHeader}>
                  <View style={styles.notifHeaderLeft}>
                    <View style={[styles.typeBadge, { backgroundColor: getTypeColor(item.type) + '20' }]}>
                      <Text style={[styles.typeText, { color: getTypeColor(item.type) }]}>{item.type}</Text>
                    </View>
                    <Text style={styles.notifDate}>{new Date(item.createdOn).toLocaleDateString()}</Text>
                  </View>

                  <View style={styles.notifHeaderActions}>
                    {WHATSAPP_TYPES.includes(item.type) &&
                      (allWhatsappSent(item) ? (
                        <View style={styles.waDonePill}>
                          <Ionicons name="checkmark-circle" size={14} color="#2E7D32" />
                          <Text style={styles.waDoneText}>Sent</Text>
                        </View>
                      ) : (
                        <TouchableOpacity style={styles.waButton} onPress={() => setWhatsappKey(item.groupKey)}>
                          <Ionicons name="logo-whatsapp" size={14} color="#fff" />
                          <Text style={styles.waButtonText}>
                            {isPhone ? '' : 'WhatsApp '}{sentCount}/{item.recipientCount}
                          </Text>
                        </TouchableOpacity>
                      ))}

                    <TouchableOpacity style={styles.deleteButton} onPress={() => confirmDelete(item)} activeOpacity={0.8}>
                      <Ionicons name="trash-outline" size={15} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.notifMessage}>{item.messageContent}</Text>

                <View style={styles.notifFooter}>
                  <Ionicons name="people-outline" size={14} color="#666" />
                  <Text style={styles.notifChannel}>
                    Sent to {item.recipientCount} member{item.recipientCount > 1 ? 's' : ''}
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color="#1565C0" style={{ marginLeft: 'auto' }} />
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={!!whatsappGroup}
        transparent
        animationType="fade"
        onRequestClose={closeWhatsapp}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Send to WhatsApp?</Text>
            <Text style={styles.modalSub}>
              Tap Send for each member, then press send in WhatsApp.
            </Text>

            <ScrollView style={{ maxHeight: 280 }}>
              {whatsappGroup?.items.map((i: any) => (
                <View key={i.id} style={styles.memberRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>
                      {i.member?.firstName} {i.member?.lastName}
                    </Text>
                    <Text style={styles.memberPhone}>{i.member?.phoneNumber || 'No phone'}</Text>
                  </View>
                  {i.whatsappSent ? (
                    <Text style={styles.sentText}>Sent ✓</Text>
                  ) : (
                    <TouchableOpacity style={styles.memberSendBtn} onPress={() => sendToMemberWhatsapp(i)}>
                      <Ionicons name="logo-whatsapp" size={14} color="#fff" />
                      <Text style={styles.memberSendText}>Send</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </ScrollView>

            {!!waError && <Text style={styles.waError}>{waError}</Text>}

            <TouchableOpacity style={styles.laterBtn} onPress={closeWhatsapp}>
              <Text style={styles.laterText}>Send later</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

            <Modal visible={!!deleteTarget} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>Delete notification?</Text>
            <Text style={styles.popupMessage}>
              This deletes it for all {deleteTarget?.recipientCount} member
              {deleteTarget?.recipientCount > 1 ? 's' : ''}. This cannot be undone.
            </Text>
            <View style={styles.popupRow}>
              <TouchableOpacity style={[styles.popupBtn, styles.popupBtnGhost]} onPress={() => setDeleteTarget(null)}>
                <Text style={styles.popupBtnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.popupBtn, styles.popupBtnDanger]} onPress={performDelete}>
                <Text style={styles.popupBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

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
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#E3F2FD' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: '#BBDEFB',
    borderBottomWidth: 1,
    borderBottomColor: '#90CAF9',
    elevation: 3,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 35, height: 35, resizeMode: 'contain', marginRight: 8 },
  logoText: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  backToHome: { color: '#1565C0', fontWeight: 'bold', fontSize: 14 },
  inner: { padding: 16, paddingBottom: 100 },
  title: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', color: '#1565C0', marginBottom: 20 },
  
  // Form Styles
  formCard: { marginBottom: 24 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: 10,
  },
  createToggleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    elevation: 2,
  },
  createToggleText: { color: '#1565C0', fontWeight: '700', fontSize: 15, marginLeft: 8, marginRight: 6 },
  createToggleTextPhone: { fontSize: 13, marginLeft: 6, marginRight: 4 },
  formBody: { marginTop: 20 },
  label: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 8, marginTop: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  selectedChip: { backgroundColor: '#1976D2', borderColor: '#1976D2' },
  chipText: { color: '#666', fontWeight: '500', fontSize: 13 },
  selectedChipText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  textArea: {
    backgroundColor: '#F9F9F9',
    borderColor: '#E0E0E0',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
    minHeight: 100,
  },
  sendButton: {
    backgroundColor: '#1565C0',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 20,
  },
  sendButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },

  // List Styles
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#1565C0', marginRight: 10 },
  searchBox: {
    flex: 1,
    maxWidth: 320,
    minWidth: 110,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 20,
    paddingHorizontal: 10,
    height: 36,
    gap: 6,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#333', paddingVertical: 0 },
  notificationCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
    elevation: 2,
    borderLeftWidth: 4,
    borderLeftColor: '#2196F3',
  },
    notifHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  typeText: { fontSize: 11, fontWeight: 'bold' },
  notifDate: { fontSize: 12, color: '#888' },
  notifMessage: { fontSize: 14, color: '#333', lineHeight: 20, marginBottom: 10 },
  notifFooter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  notifChannel: { fontSize: 11, color: '#666' },
  
  emptyState: { alignItems: 'center', padding: 40 },
  emptyText: { fontSize: 15, color: '#999', marginTop: 10 },

  monitorLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    elevation: 2,
  },
  monitorLinkText: {
    color: '#1976D2',
    fontSize: 13,
    fontWeight: '600',
  },
    divider: {
    height: 1,
    backgroundColor: '#E0E0E0',
    marginVertical: 12,      // 👈 Gives space above and below the line
  },

  // WhatsApp
    // WhatsApp + delete (header row)
  notifHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  notifHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  waButton: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#25D366', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10,
  },
  waButtonText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  waDonePill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#E8F5E9', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8,
  },
  waDoneText: { color: '#2E7D32', fontWeight: '700', fontSize: 12 },
  deleteButton: {
    backgroundColor: '#E53935', borderRadius: 8, padding: 7,
    alignItems: 'center', justifyContent: 'center',
  },
  waError: { color: '#D32F2F', fontSize: 13, textAlign: 'center', marginTop: 10 },
  deleteButtonText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  modalBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20,
  },
  modalCard: { backgroundColor: '#fff', borderRadius: 14, padding: 18, maxWidth: 480, width: '100%', alignSelf: 'center' },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#1565C0', marginBottom: 6 },
  modalSub: { fontSize: 13, color: '#666', marginBottom: 12 },
  memberRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: '#F0F0F0',
  },
  memberName: { fontSize: 14, fontWeight: '600', color: '#333' },
  memberPhone: { fontSize: 12, color: '#888' },
  memberSendBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#25D366', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7,
  },
  memberSendText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  sentText: { color: '#2E7D32', fontWeight: '700', fontSize: 13 },
  laterBtn: { alignItems: 'center', paddingVertical: 12, marginTop: 12 },
  laterText: { color: '#666', fontWeight: '600', fontSize: 14 },
    popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popupCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 13, color: '#333', textAlign: 'center', marginBottom: 16 },
  popupRow: { flexDirection: 'row', gap: 10 },
  popupBtn: { flex: 1, backgroundColor: '#1976D2', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupBtnFull: { backgroundColor: '#1976D2', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupBtnGhost: { backgroundColor: '#EEEEEE' },
  popupBtnDanger: { backgroundColor: '#E53935' },
  popupBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  popupBtnGhostText: { color: '#333', fontWeight: 'bold', fontSize: 13 },
});

export default GroupAdminNotificationScreen;