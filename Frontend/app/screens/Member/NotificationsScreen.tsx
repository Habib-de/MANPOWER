import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Image,
  ActivityIndicator,
  Modal,
  Platform,
  useWindowDimensions,
} from 'react-native';
import MemberBottomNav from '../../components/MemberBottomNav';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';

type Notification = {
  id: string;
  member: {
    id: string;
  };
  type: string;
  messageContent: string;
  sendDate: string;
  channel: string;
  read: boolean;
};

type FilterType = 'All' | 'Unread' | 'Read';

// Small icon per notification type (falls back to a bell)
const getTypeIcon = (type: string) => {
  const t = (type || '').toLowerCase();
  if (t.includes('loan')) return '💰';
  if (t.includes('dividend')) return '📈';
  if (t.includes('penalt') || t.includes('overdue')) return '⚠️';
  if (t.includes('remind') || t.includes('due')) return '⏰';
  if (t.includes('volunteer')) return '🤝';
  if (t.includes('contribution') || t.includes('payment')) return '💵';
  return '🔔';
};

const formatType = (type: string) => (type || 'Notification').replace(/_/g, ' ');

const formatWhen = (dateString: string) => {
  try {
    const d = new Date(dateString);
    return `${d.toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}`;
  } catch {
    return '';
  }
};

export default function NotificationsScreen() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const cardWidth: any = isDesktop ? '49.3%' : '100%';

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterType>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Notification | null>(null);
  const [popup, setPopup] = useState<{ title: string; message: string } | null>(null);

  const showAlert = (title: string, message: string) => setPopup({ title, message });

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const userId = await AsyncStorage.getItem('userId');
      if (!userId) {
        console.error('User not logged in. Cannot fetch notifications.');
        router.replace('/(auth)');
        return;
      }

      const res = await fetch(`${BASE_URL}/notifications`);
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      const allNotifications: Notification[] = await res.json();

      const userNotifications = allNotifications
        .filter((n) => n.member?.id === userId)
        .sort((a, b) => new Date(b.sendDate).getTime() - new Date(a.sendDate).getTime());

      setNotifications(userNotifications);
    } catch (err) {
      console.error('Fetch error:', err);
      showAlert('Error', 'Failed to load notifications. Please try again later.');
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchNotifications();
    setRefreshing(false);
  };

  // Marks a single notification as read on the backend and updates local state
  const markAsRead = async (id: string) => {
    try {
      const response = await fetch(`${BASE_URL}/notifications/${id}/mark-as-read`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to mark as read: ${response.status} - ${errorText}`);
      }

      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (error) {
      console.error('Failed to mark as read:', error);
      showAlert('Error', 'Could not mark notification as read. Please try again.');
    }
  };

  // Marks all unread notifications as read on the backend and updates local state
  const markAllAsRead = async () => {
    const unreadNotificationIds = notifications.filter((n) => !n.read).map((n) => n.id);

    if (unreadNotificationIds.length === 0) {
      showAlert('All caught up', 'All notifications are already read!');
      return;
    }

    try {
      const response = await fetch(`${BASE_URL}/notifications/mark-many-as-read`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(unreadNotificationIds),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to mark all as read: ${response.status} - ${errorText}`);
      }

      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      showAlert('Success', 'All unread notifications marked as read.');
    } catch (error) {
      console.error('Failed to mark all as read:', error);
      showAlert('Error', 'Could not mark all notifications as read. Please try again.');
    }
  };

  // Tap a card: open the details popup and mark it read
  const openNotification = (item: Notification) => {
    setSelected(item);
    if (!item.read) markAsRead(item.id);
  };

  const filteredNotifications = notifications
  .filter((n) => filter === 'All' || n.read === (filter === 'Read'))
  .filter((n) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      formatType(n.type).toLowerCase().includes(q) ||
      (n.messageContent || '').toLowerCase().includes(q) ||
      (n.channel || '').toLowerCase().includes(q)
    );
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  const renderCard = (item: Notification) => (
    <TouchableOpacity
      key={item.id}
      style={[styles.card, !item.read && styles.unreadCard, { width: cardWidth }]}
      onPress={() => openNotification(item)}
      activeOpacity={0.7}
    >
      <View style={styles.cardTopRow}>
        <View style={[styles.iconWrap, !item.read && styles.iconWrapUnread]}>
          <Text style={styles.iconText}>{getTypeIcon(item.type)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle} numberOfLines={1}>{formatType(item.type)}</Text>
          <Text style={styles.cardTime}>{formatWhen(item.sendDate)}</Text>
        </View>
        {!item.read && <View style={styles.unreadDot} />}
      </View>

      <Text style={styles.cardMessage} numberOfLines={2}>{item.messageContent}</Text>

      <View style={styles.channelChip}>
        <Text style={styles.channelText}>{item.channel}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Header: phone only, desktop header comes from the layout */}
      {!isDesktop && (
        <View style={styles.header}>
          <View style={styles.logoContainer}>
            <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
            <Text style={styles.brandText}>
              <Text style={styles.brandMan}>MAN</Text>
              <Text style={styles.brandPower}>POWER</Text>
            </Text>
          </View>
          <TouchableOpacity style={styles.dashboardButton} onPress={() => router.replace('/(member)/dashboard')}>
            <Text style={styles.dashboardButtonText}>🏠 Dashboard</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#388E3C']} />}
      >
        <View style={[styles.contentContainer, isDesktop && styles.contentDesktop]}>
          {/* Summary row */}
          <View style={styles.statRow}>
            <View style={[styles.statCard, styles.tintGreen, styles.statThird]}>
              <Text style={styles.statTitle}>Notifications</Text>
              <Text style={styles.statSub}>{notifications.length} total</Text>
            </View>

            <View style={[styles.statCard, styles.tintBlue, styles.statThird]}>
              <Text style={styles.statTitle}>{unreadCount} unread</Text>
              <Text style={styles.statSub}>{notifications.length - unreadCount} read</Text>
            </View>

            <TouchableOpacity
              style={[styles.statCard, styles.tintGold, styles.statThird]}
              onPress={markAllAsRead}
              activeOpacity={0.7}
            >
              <Text style={styles.markAllText}>
  {isDesktop ? '✓ Mark all as read' : '✓ Mark all read'}
</Text>
            </TouchableOpacity>
          </View>

          {/* Filter chips + search */}
<View style={styles.filterRow}>
  {(['All', 'Unread', 'Read'] as FilterType[]).map((f) => (
    <TouchableOpacity
      key={f}
      onPress={() => setFilter(f)}
      style={[styles.filterChip, filter === f && styles.filterChipSelected]}
    >
      <Text style={[styles.filterChipText, filter === f && styles.filterChipTextSelected]}>{f}</Text>
    </TouchableOpacity>
  ))}

  <View style={styles.searchBox}>
    <Text style={styles.searchIcon}>🔍</Text>
    <TextInput
      style={styles.searchInput}
      placeholder="Search"
      placeholderTextColor="#94A3B8"
      value={searchQuery}
      onChangeText={setSearchQuery}
      autoCorrect={false}
      returnKeyType="search"
    />
    {searchQuery.length > 0 && (
      <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
        <Text style={styles.searchClear}>✕</Text>
      </TouchableOpacity>
    )}
  </View>
</View>

          {/* List */}
          {loading ? (
            <ActivityIndicator size="large" color="#388E3C" style={{ marginTop: 30 }} />
          ) : filteredNotifications.length === 0 ? (
            <View style={[styles.glassBox, styles.emptyState]}>
              <Text style={styles.emptyIcon}>🔕</Text>
              <Text style={styles.emptyTitle}>No notifications found</Text>
              <Text style={styles.emptyText}>
                {filter === 'All' ? "You're all caught up." : `You have no ${filter.toLowerCase()} notifications.`}
              </Text>
            </View>
          ) : (
            <View style={styles.cardGrid}>{filteredNotifications.map(renderCard)}</View>
          )}
        </View>
      </ScrollView>

      {/* Notification details popup */}
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.popupOverlay}>
          <View style={[styles.popupCard, styles.detailCard]}>
            {selected && (
              <>
                <View style={styles.detailHeader}>
                  <View style={[styles.iconWrap, styles.iconWrapUnread]}>
                    <Text style={styles.iconText}>{getTypeIcon(selected.type)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailTitle}>{formatType(selected.type)}</Text>
                    <Text style={styles.cardTime}>{formatWhen(selected.sendDate)}</Text>
                  </View>
                </View>

                <ScrollView style={styles.detailScroll} showsVerticalScrollIndicator={false}>
                  <Text style={styles.detailMessage}>{selected.messageContent}</Text>
                </ScrollView>

                <View style={[styles.channelChip, { alignSelf: 'center', marginTop: 10 }]}>
                  <Text style={styles.channelText}>via {selected.channel}</Text>
                </View>

                <View style={styles.popupButtons}>
                  <TouchableOpacity style={styles.popupBtn} onPress={() => setSelected(null)}>
                    <Text style={styles.popupOkText}>Close</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Message popup (errors / info) */}
      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{popup?.title}</Text>
            <Text style={styles.popupMessage}>{popup?.message}</Text>
            <View style={styles.popupButtons}>
              <TouchableOpacity style={styles.popupBtn} onPress={() => setPopup(null)}>
                <Text style={styles.popupOkText}>OK</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <MemberBottomNav current="notifications" />
    </SafeAreaView>
  );
}

const glass = {
  backgroundColor: '#FFFFFF',
  borderWidth: 1,
  borderColor: '#E2E8F0',
  borderRadius: 12,
  shadowColor: '#1B5E20',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.08,
  shadowRadius: 8,
  ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(12px)' } as any) : {}),
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  scrollContainer: { flex: 1 },
  scrollContent: { paddingBottom: 100 },

  // Header
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#C8E6C9', paddingHorizontal: 12, paddingVertical: 8 },
  logoContainer: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 30, height: 30, resizeMode: 'contain', marginRight: 8 },
  brandText: { fontSize: 20, fontWeight: 'bold' },
  brandMan: { color: '#000000' },
  brandPower: { color: '#1B5E20' },
  dashboardButton: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 5 },
  dashboardButtonText: { color: '#388E3C', fontWeight: 'bold' },

  contentContainer: { paddingHorizontal: 10, paddingTop: 12, paddingBottom: 12 },
  contentDesktop: { paddingHorizontal: 20, paddingTop: 24, width: '100%', maxWidth: 1100, alignSelf: 'center' },

  // Summary row
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  statCard: { ...glass, paddingVertical: 8, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', minWidth: 0 },
  statThird: { flex: 1 },
  statHalf: { flexGrow: 1, flexBasis: '40%' },
  statFull: { flexBasis: '100%' },
  tintGreen: { backgroundColor: '#EEF7EE', borderColor: '#D9ECD9' },
  tintBlue: { backgroundColor: '#EEF5FC', borderColor: '#D8E8F7' },
  tintGold: { backgroundColor: '#FFF8E6', borderColor: '#F5E6BC' },
  statTitle: { fontSize: 14, fontWeight: 'bold', color: '#000000' },
  statSub: { fontSize: 11, color: '#000000', marginTop: 2 },
  markAllText: { fontSize: 12, fontWeight: 'bold', color: '#8D6E00', textAlign: 'center' },

  // Filters
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 10 },
searchBox: { flexGrow: 1, flexBasis: 140, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D9ECD9', borderRadius: 16, paddingHorizontal: 10 },
searchIcon: { fontSize: 12, marginRight: 6 },
searchInput: { flex: 1, paddingVertical: 6, fontSize: 12, color: '#1E293B' },
searchClear: { fontSize: 13, color: '#94A3B8', paddingLeft: 8 },
  filterChip: { backgroundColor: '#EEF7EE', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#D9ECD9' },
  filterChipSelected: { backgroundColor: '#388E3C', borderColor: '#388E3C' },
  filterChipText: { fontSize: 12, color: '#2E7D32' },
  filterChipTextSelected: { color: '#FFFFFF', fontWeight: 'bold' },

  // Cards
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { ...glass, padding: 10 },
  unreadCard: { borderLeftWidth: 4, borderLeftColor: '#4CAF50', backgroundColor: 'rgba(255,255,255,0.95)' },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  iconWrap: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EEF7EE', alignItems: 'center', justifyContent: 'center' },
  iconWrapUnread: { backgroundColor: '#C8E6C9' },
  iconText: { fontSize: 16 },
  cardTitle: { fontSize: 13, fontWeight: 'bold', color: '#333' },
  cardTime: { fontSize: 10, color: '#888', marginTop: 1 },
  unreadDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#4CAF50' },
  cardMessage: { fontSize: 12, color: '#555', lineHeight: 17 },
  channelChip: { alignSelf: 'flex-start', backgroundColor: '#EEF5FC', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, marginTop: 8 },
  channelText: { fontSize: 10, color: '#1565C0', fontWeight: '600' },

  // Empty state
  glassBox: { ...glass, padding: 10 },
  emptyState: { alignItems: 'center', padding: 30 },
  emptyIcon: { fontSize: 40, marginBottom: 8 },
  emptyTitle: { fontSize: 14, fontWeight: 'bold', color: '#1B5E20', marginBottom: 4 },
  emptyText: { fontSize: 12, color: '#666', textAlign: 'center' },

  // Popups (same as dividends popup)
  popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popupCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 13, color: '#333333', textAlign: 'center', marginBottom: 16 },
  popupButtons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  popupBtn: { flex: 1, backgroundColor: '#388E3C', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupOkText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },

  // Notification details popup
  detailCard: { maxWidth: 440, maxHeight: '80%' },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  detailTitle: { fontSize: 16, fontWeight: 'bold', color: '#000000' },
  detailScroll: { flexGrow: 0 },
  detailMessage: { fontSize: 14, color: '#333', lineHeight: 20 },
});