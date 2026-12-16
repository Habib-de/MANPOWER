// GroupAdminMonitoringScreen.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TextInput,
  TouchableOpacity,
  Image,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
  Modal,
  Animated,
  LayoutAnimation,
  UIManager,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import GroupAdminBottomNav from '../../components/GroupAdminBottomNav';

import { API_BASE_URL } from '../../../utils/config';

interface Notification {
  id: string;
  title: string;
  messageContent: string;
  createdOn: string;
  createdBy: string;
  groupId: string;
  parentId: string | null;
  senderName: string;
  member: {
    id: string;
    firstName: string;
    lastName: string;
  };
  isRead: boolean;
  type: string;
  channel: string;
}

interface SentimentData {
  message: string;
  sentiment: string;
  score: number;
  memberName: string;
  timestamp: string;
}

type WithComments = Notification & { comments?: Notification[] };
type TabKey = 'discussions' | 'announcements' | 'private' | 'sentiment';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Fades and slides its children up when it mounts
const FadeInView = ({ children, style, delay = 0 }: { children: React.ReactNode; style?: any; delay?: number }) => {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 350,
      delay,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, []);
  return (
    <Animated.View
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
};

function GroupAdminMonitoringScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [discussions, setDiscussions] = useState<WithComments[]>([]);
  const [announcementsWithComments, setAnnouncementsWithComments] = useState<WithComments[]>([]);
  const [sentimentData, setSentimentData] = useState<SentimentData[]>([]);
  const [privateMessages, setPrivateMessages] = useState<any[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('discussions');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Reply modal
  const [replyingTo, setReplyingTo] = useState<any>(null);
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [currentUserEmail, setCurrentUserEmail] = useState('');

  // Popup modal (replaces Alert)
  const [popup, setPopup] = useState<{ title: string; message: string } | null>(null);
  const showAlert = (title: string, message: string) => setPopup({ title, message });

  const [summary, setSummary] = useState({
    totalDiscussions: 0,
    totalComments: 0,
    activeMembers: 0,
    positiveSentiment: 0,
    negativeSentiment: 0,
  });

  useEffect(() => {
    initializeMonitoring();
  }, []);

  const initializeMonitoring = async () => {
    try {
      const storedGroupId = await AsyncStorage.getItem('userGroupId');
      const storedEmail = await AsyncStorage.getItem('userEmail');
      if (storedEmail) setCurrentUserEmail(storedEmail);

      if (storedGroupId) {
        setGroupId(storedGroupId);
        fetchAllData(storedGroupId);
      } else {
        showAlert('No group', 'You are not assigned to any group.');
        setLoading(false);
      }
    } catch (error) {
      console.error('Failed to initialize monitoring:', error);
      showAlert('Error', 'Failed to load monitoring data.');
      setLoading(false);
    }
  };

  const fetchAllData = async (targetGroupId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/notifications`);
      if (!response.ok) throw new Error('Failed to fetch notifications');

      const allNotifications: Notification[] = await response.json();

      const storedUserId = await AsyncStorage.getItem('userId');
      const storedEmail = await AsyncStorage.getItem('userEmail');

      // Private messages sent TO this admin by members
      const myPrivateMessages = allNotifications.filter(
        (notif: any) =>
          notif.type === 'PRIVATE_MESSAGE' &&
          notif.member?.id === storedUserId &&
          notif.createdBy !== storedEmail
      );
      myPrivateMessages.sort(
        (a: any, b: any) => new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime()
      );
      setPrivateMessages(myPrivateMessages);

      const groupNotifications = allNotifications.filter(
        (notif: Notification) => notif.groupId === targetGroupId
      );

      const allComments = groupNotifications.filter((notif: Notification) => notif.type === 'COMMENT');

      const byId = new Map<string, Notification>(allNotifications.map((n) => [n.id, n]));

      const isPlainPost = (n: Notification) =>
        !n.parentId &&
        n.type !== 'COMMENT' &&
        n.type !== 'PRIVATE_MESSAGE' &&
        n.type !== 'VOLUNTEER' &&
        !n.type?.toLowerCase().includes('volunteer');

      // Anything the admin wrote counts as an admin post, whatever its type
      const isFromAdmin = (n: Notification) =>
        isAdminNotificationType(n.type) || (!!storedEmail && n.createdBy === storedEmail);

      // Member posts
      const discussionPosts = groupNotifications.filter((n: Notification) => isPlainPost(n) && !isFromAdmin(n));

      // Admin announcements
      const adminAnnouncements = groupNotifications.filter((n: Notification) => isPlainPost(n) && isFromAdmin(n));

      const announcementsMap = new Map<string, any>();

      adminAnnouncements.forEach((announcement) => {
        announcementsMap.set(announcement.id, { ...announcement, comments: [] });
      });

      const discussionIds = new Set(discussionPosts.map((p) => p.id));

      allComments.forEach((comment) => {
        if (!comment.parentId) return;
        if (discussionIds.has(comment.parentId)) return; // shown under Discussions instead

        let parentAnnouncement = announcementsMap.get(comment.parentId);

        // Parent exists but was filtered out earlier (other type or group): use it anyway
        if (!parentAnnouncement) {
          const found = byId.get(comment.parentId);
          if (found) {
            parentAnnouncement = { ...found, comments: [] };
            announcementsMap.set(found.id, parentAnnouncement);
          }
        }

        if (parentAnnouncement) {
          parentAnnouncement.comments.push(comment);
        } else {
          if (!announcementsMap.has('orphaned-comments')) {
            announcementsMap.set('orphaned-comments', {
              id: 'orphaned-comments',
              title: 'Comments on removed announcements',
              messageContent:
                'These comments were made on announcements that were deleted or are no longer available.',
              type: 'ORPHANED_COMMENTS',
              createdOn: new Date().toISOString(),
              comments: [],
            });
          }
          announcementsMap.get('orphaned-comments').comments.push(comment);
        }
      });

      const announcementsWithCommentsData = Array.from(announcementsMap.values())
        .filter((announcement) => announcement.comments.length > 0)
        .sort((a, b) => new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime());

      const discussionsWithComments = discussionPosts.map((post: Notification) => {
        const comments = groupNotifications.filter((notif: Notification) => notif.parentId === post.id);
        return {
          ...post,
          comments: comments.sort(
            (a: Notification, b: Notification) =>
              new Date(a.createdOn).getTime() - new Date(b.createdOn).getTime()
          ),
        };
      });

      const uniqueMembers = new Set(groupNotifications.map((n) => n.member?.id)).size;
      const sentimentAnalysis = generateSentimentAnalysis(allComments);

      setDiscussions(
        discussionsWithComments.sort(
          (a, b) => new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime()
        )
      );
      setAnnouncementsWithComments(announcementsWithCommentsData);
      setSentimentData(sentimentAnalysis);

      setSummary({
        totalDiscussions: discussionPosts.length,
        totalComments: allComments.length,
        activeMembers: uniqueMembers,
        positiveSentiment:
          sentimentAnalysis.length > 0
            ? Math.round(
                (sentimentAnalysis.filter((s) => s.sentiment === 'positive').length /
                  sentimentAnalysis.length) *
                  100
              )
            : 0,
        negativeSentiment:
          sentimentAnalysis.length > 0
            ? Math.round(
                (sentimentAnalysis.filter((s) => s.sentiment === 'negative').length /
                  sentimentAnalysis.length) *
                  100
              )
            : 0,
      });
    } catch (error) {
      console.error('Failed to fetch monitoring data:', error);
      showAlert('Error', 'Failed to load monitoring data.');
    } finally {
      setLoading(false);
    }
  };

  const closeReply = () => {
    setReplyingTo(null);
    setReplyText('');
    setReplyError('');
  };

  const handleSendReply = async () => {
    if (!replyText.trim() || !replyingTo) return;

    setReplyError('');
    setSendingReply(true);

    try {
      const memberIdFromDM = replyingTo.createdBy;

      let memberId = null;
      let memberFirstName = '';
      let memberLastName = '';

      if (memberIdFromDM) {
        const memberRes = await fetch(`${API_BASE_URL}/members/${memberIdFromDM}`);
        if (memberRes.ok) {
          const targetMember = await memberRes.json();
          memberId = targetMember.id;
          memberFirstName = targetMember.firstName;
          memberLastName = targetMember.lastName;
        }
      }

      if (!memberId) {
        setReplyError('Could not find this member. They may have been removed from the group.');
        return;
      }

      const tenantId = (await AsyncStorage.getItem('userTenantId')) || 'tenant-001';

      const payload = {
        id: '',
        title: 'Reply from Group Admin',
        messageContent: replyText.trim(),
        createdBy: currentUserEmail,
        groupId: groupId,
        parentId: null,
        senderName: 'Group Admin',
        type: 'PRIVATE_MESSAGE',
        member: {
          id: memberId,
          firstName: memberFirstName,
          lastName: memberLastName,
        },
        sendDate: new Date().toISOString(),
        createdOn: new Date().toISOString(),
        channel: 'APP',
        isRead: false,
        mansoftTenantId: tenantId,
      };

      const res = await fetch(`${API_BASE_URL}/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        closeReply();
        // Let the reply modal finish closing before the next one opens
        setTimeout(() => showAlert('Reply sent', 'Your reply was sent to the member.'), 250);
      } else {
        const errorText = await res.text();
        setReplyError(errorText || 'Could not send the reply. Please try again.');
      }
    } catch (err) {
      console.error('Reply error:', err);
      setReplyError('Network error. Check your connection and try again.');
    } finally {
      setSendingReply(false);
    }
  };

  // Rough keyword-based sentiment. Replace with a real model when available.
  const generateSentimentAnalysis = (notifications: Notification[]): SentimentData[] => {
    const comments = notifications.filter((n) => n.type === 'COMMENT' && n.messageContent);

    const positiveWords = ['good', 'great', 'excellent', 'happy', 'thanks', 'helpful', 'nice', 'love', 'awesome', 'perfect'];
    const negativeWords = ['bad', 'terrible', 'hate', 'angry', 'frustrated', 'disappointed', 'poor', 'worst', 'problem', 'issue'];

    return comments.map((comment) => {
      // Match whole words only, so "know" does not count as "no"
      const words = new Set(comment.messageContent.toLowerCase().split(/[^a-z']+/).filter(Boolean));

      const positiveCount = positiveWords.filter((w) => words.has(w)).length;
      const negativeCount = negativeWords.filter((w) => words.has(w)).length;

      let sentiment = 'neutral';
      let score = 0.5;

      if (positiveCount > negativeCount) {
        sentiment = 'positive';
        score = 0.5 + positiveCount * 0.1;
      } else if (negativeCount > positiveCount) {
        sentiment = 'negative';
        score = 0.5 - negativeCount * 0.1;
      }

      return {
        message: comment.messageContent,
        sentiment,
        score: Math.min(Math.max(score, 0.1), 0.9),
        memberName: comment.member
          ? `${comment.member.firstName} ${comment.member.lastName}`
          : 'Unknown member',
        timestamp: comment.createdOn,
      };
    });
  };

  const isAdminNotificationType = (type: string): boolean => {
    const adminTypes = ['Alert', 'Information', 'Reminder', 'Urgent', 'ANNOUNCEMENT', 'ADMIN_NOTIFICATION', 'ORPHANED_COMMENTS'];
    return adminTypes.includes(type);
  };

  const getDisplayName = (notification: Notification) => {
    if (isAdminNotificationType(notification.type)) return 'Group Admin';
    return (
      notification.senderName ||
      (notification.member ? `${notification.member.firstName} ${notification.member.lastName}` : 'Member')
    );
  };

  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
  };

  const formatWhen = (iso: string) => {
    const d = new Date(iso);
    return `${d.toLocaleDateString()}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const getTypeMeta = (type: string) => {
    switch (type) {
      case 'Alert': return { label: 'Alert', color: '#F44336' };
      case 'Urgent': return { label: 'Urgent', color: '#E64A19' };
      case 'Reminder': return { label: 'Reminder', color: '#F57C00' };
      case 'Information': return { label: 'Information', color: '#1976D2' };
      case 'ORPHANED_COMMENTS': return { label: 'Removed announcements', color: '#78909C' };
      default: return { label: 'Announcement', color: '#1976D2' };
    }
  };

  const getSentimentMeta = (sentiment: string) => {
    switch (sentiment) {
      case 'positive': return { label: 'Positive', color: '#2E7D32', bg: '#E8F5E9' };
      case 'negative': return { label: 'Negative', color: '#C62828', bg: '#FFEBEE' };
      default: return { label: 'Neutral', color: '#EF6C00', bg: '#FFF3E0' };
    }
  };

  const toggleExpanded = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderHeader = () =>
    !isDesktop ? (
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
          <Text style={styles.logoText}>
            MAN<Text style={{ color: '#4CAF50' }}>POWER</Text>
          </Text>
        </View>
        <TouchableOpacity onPress={() => router.replace('/(groupadmin)/dashboard')}>
          <Text style={styles.returnButton}>← Dashboard</Text>
        </TouchableOpacity>
      </View>
    ) : null;

  const renderComments = (item: WithComments) => {
    const comments = item.comments || [];
    if (comments.length === 0) return null;
    const open = !!expanded[item.id];

    return (
      <>
        <TouchableOpacity
          style={styles.commentsToggle}
          onPress={() => toggleExpanded(item.id)}
          activeOpacity={0.7}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={16} color="#1976D2" />
          <Text style={styles.commentsToggleText}>
            {comments.length} comment{comments.length > 1 ? 's' : ''}
          </Text>
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={16}
            color="#1976D2"
            style={{ marginLeft: 'auto' }}
          />
        </TouchableOpacity>

        {open &&
          comments.map((comment) => (
            <View key={comment.id} style={styles.comment}>
              <View style={styles.commentTop}>
                <Text style={styles.commentAuthor} numberOfLines={1}>
                  {getDisplayName(comment)}
                </Text>
                <Text style={styles.commentTime}>{formatWhen(comment.createdOn)}</Text>
              </View>
              <Text style={styles.commentText}>{comment.messageContent}</Text>
            </View>
          ))}
      </>
    );
  };

  const renderDiscussion = (item: WithComments) => {
    const name = getDisplayName(item);
    return (
      <View key={item.id} style={[styles.cell, isDesktop && styles.cellHalf]}>
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{getInitials(name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.author} numberOfLines={1}>{name}</Text>
              <Text style={styles.time}>{formatWhen(item.createdOn)}</Text>
            </View>
          </View>
          <Text style={styles.message} numberOfLines={4}>{item.messageContent}</Text>
          {renderComments(item)}
        </View>
      </View>
    );
  };

  const renderAnnouncement = (item: WithComments) => {
    const meta = getTypeMeta(item.type);
    return (
      <View key={item.id} style={[styles.cell, isDesktop && styles.cellHalf]}>
        <View style={[styles.card, { borderLeftColor: meta.color }]}>
          <View style={styles.cardTop}>
            <View style={[styles.typePill, { backgroundColor: meta.color + '1A' }]}>
              <Text style={[styles.typePillText, { color: meta.color }]}>{meta.label}</Text>
            </View>
            <Text style={[styles.time, { marginLeft: 'auto' }]}>
              {new Date(item.createdOn).toLocaleDateString()}
            </Text>
          </View>
          <Text style={styles.message} numberOfLines={4}>{item.messageContent}</Text>
          {renderComments(item)}
        </View>
      </View>
    );
  };

  const renderPrivateMessage = (item: any) => {
    const name =
      item.senderName || (item.member ? `${item.member.firstName} ${item.member.lastName}` : 'Member');
    return (
      <View key={item.id} style={[styles.cell, isDesktop && styles.cellHalf]}>
        <View style={[styles.card, { borderLeftColor: '#D32F2F' }]}>
          <View style={styles.cardTop}>
            <View style={[styles.avatar, { backgroundColor: '#FFEBEE' }]}>
              <Text style={[styles.avatarText, { color: '#C62828' }]}>{getInitials(name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.author} numberOfLines={1}>{name}</Text>
              <Text style={styles.time}>{formatWhen(item.createdOn)}</Text>
            </View>
          </View>
          <Text style={styles.message}>{item.messageContent}</Text>
          <TouchableOpacity style={styles.replyButton} onPress={() => setReplyingTo(item)} activeOpacity={0.85}>
            <Ionicons name="arrow-undo-outline" size={16} color="#fff" />
            <Text style={styles.replyButtonText}>Reply</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderSentimentItem = (item: SentimentData, index: number) => {
    const meta = getSentimentMeta(item.sentiment);
    return (
      <View key={`${item.timestamp}-${index}`} style={[styles.cell, isDesktop && styles.cellHalf]}>
        <View style={[styles.card, { borderLeftColor: meta.color }]}>
          <View style={styles.cardTop}>
            <Text style={[styles.author, { flex: 1 }]} numberOfLines={1}>{item.memberName}</Text>
            <View style={[styles.typePill, { backgroundColor: meta.bg }]}>
              <Text style={[styles.typePillText, { color: meta.color }]}>{meta.label}</Text>
            </View>
          </View>
          <Text style={styles.message}>{item.message}</Text>
          <Text style={styles.time}>{formatWhen(item.timestamp)}</Text>
        </View>
      </View>
    );
  };

  const renderEmpty = (icon: any, title: string, hint: string) => (
    <View style={styles.emptyState}>
      <Ionicons name={icon} size={44} color="#90A4AE" />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyHint}>{hint}</Text>
    </View>
  );

  const renderSentimentSummary = () => {
    const total = sentimentData.length;
    if (total === 0) return null;
    const pos = sentimentData.filter((s) => s.sentiment === 'positive').length;
    const neg = sentimentData.filter((s) => s.sentiment === 'negative').length;
    const neu = total - pos - neg;

    const legend = [
      { label: 'Positive', count: pos, color: '#4CAF50' },
      { label: 'Neutral', count: neu, color: '#FFB74D' },
      { label: 'Negative', count: neg, color: '#EF5350' },
    ];

    return (
      <View style={styles.sentimentSummary}>
        <Text style={styles.sentimentSummaryTitle}>How members are feeling</Text>
        <View style={styles.sentimentBar}>
          {pos > 0 && <View style={{ flex: pos, backgroundColor: '#4CAF50' }} />}
          {neu > 0 && <View style={{ flex: neu, backgroundColor: '#FFB74D' }} />}
          {neg > 0 && <View style={{ flex: neg, backgroundColor: '#EF5350' }} />}
        </View>
        <View style={styles.legendRow}>
          {legend.map((l) => (
            <View key={l.label} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: l.color }]} />
              <Text style={styles.legendText}>{l.label} {l.count}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.sentimentNote}>
          Estimated from keywords in member comments. Treat it as a rough guide.
        </Text>
      </View>
    );
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'discussions':
        return discussions.length === 0
          ? renderEmpty('chatbubbles-outline', 'No discussions yet', 'Posts from members will show up here.')
          : discussions.map(renderDiscussion);
      case 'announcements':
        return announcementsWithComments.length === 0
          ? renderEmpty('megaphone-outline', 'No feedback yet', 'Comments on your announcements will show up here.')
          : announcementsWithComments.map(renderAnnouncement);
      case 'private':
        return privateMessages.length === 0
          ? renderEmpty('mail-outline', 'No messages yet', 'Private messages from members will show up here.')
          : privateMessages.map(renderPrivateMessage);
      default:
        return sentimentData.length === 0
          ? renderEmpty('stats-chart-outline', 'Nothing to analyse yet', 'Sentiment appears once members start commenting.')
          : sentimentData.map(renderSentimentItem);
    }
  };

  const tabs: { key: TabKey; label: string; short: string; count: number }[] = [
    { key: 'discussions', label: 'Discussions', short: 'Posts', count: discussions.length },
    { key: 'announcements', label: 'Feedback', short: 'Feedback', count: announcementsWithComments.length },
    { key: 'private', label: 'Messages', short: 'Messages', count: privateMessages.length },
    { key: 'sentiment', label: 'Sentiment', short: 'Mood', count: sentimentData.length },
  ];

  const tiles = [
    { label: 'Posts', value: String(summary.totalDiscussions), color: '#1976D2' },
    { label: 'Comments', value: String(summary.totalComments), color: '#1976D2' },
    { label: 'Members', value: String(summary.activeMembers), color: '#1976D2' },
    { label: 'Positive', value: `${summary.positiveSentiment}%`, color: '#2E7D32' },
  ];

  const posCount = sentimentData.filter((s) => s.sentiment === 'positive').length;
  const negCount = sentimentData.filter((s) => s.sentiment === 'negative').length;
  const neuCount = sentimentData.length - posCount - negCount;

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        {renderHeader()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#1976D2" />
          <Text style={styles.loadingText}>Loading monitoring data...</Text>
        </View>
        <GroupAdminBottomNav current="chat-monitoring" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      {renderHeader()}

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Group Monitoring</Text>
        <Text style={styles.subtitle}>What members are saying</Text>

     
                {/* Compact stats card */}
        <FadeInView>
          <View style={styles.statsCard}>
            <View style={styles.statsRow}>
              {tiles.map((t, i) => (
                <View key={t.label} style={[styles.statCol, i > 0 && styles.statDivider]}>
                  <Text style={[styles.statValue, { color: t.color }]}>{t.value}</Text>
                  <Text style={styles.statLabel} numberOfLines={1}>{t.label}</Text>
                </View>
              ))}
            </View>

            {sentimentData.length > 0 && (
              <View style={styles.moodWrap}>
                <View style={styles.miniBar}>
                  {posCount > 0 && <View style={{ flex: posCount, backgroundColor: '#4CAF50' }} />}
                  {neuCount > 0 && <View style={{ flex: neuCount, backgroundColor: '#FFB74D' }} />}
                  {negCount > 0 && <View style={{ flex: negCount, backgroundColor: '#EF5350' }} />}
                </View>
                <View style={styles.moodLegend}>
                  <Text style={[styles.moodText, { color: '#2E7D32' }]}>● Positive {posCount}</Text>
                  <Text style={[styles.moodText, { color: '#EF6C00' }]}>● Neutral {neuCount}</Text>
                  <Text style={[styles.moodText, { color: '#C62828' }]}>● Negative {negCount}</Text>
                </View>
              </View>
            )}
          </View>
        </FadeInView>

        {/* Tabs: all four fit on one screen */}
        <View style={styles.segment}>
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.segTab, active && styles.segTabActive]}
                onPress={() => setActiveTab(t.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.segCount, active && styles.segTextActive]}>{t.count}</Text>
                <Text style={[styles.segLabel, active && styles.segTextActive]} numberOfLines={1}>
                  {isDesktop ? t.label : t.short}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Remounts on each tab change, so it animates every time */}
        <FadeInView key={activeTab} style={styles.grid}>
          {renderTabContent()}
        </FadeInView>
      </ScrollView>

      {/* Reply modal */}
      <Modal visible={!!replyingTo} transparent animationType="fade" onRequestClose={closeReply}>
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalContent}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Reply to member</Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {replyingTo?.senderName ||
                    (replyingTo?.member ? `${replyingTo.member.firstName} ${replyingTo.member.lastName}` : '')}
                </Text>
              </View>
              <TouchableOpacity onPress={closeReply}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>

            <View style={styles.originalMessageBox}>
              <Text style={styles.originalMessageLabel}>Their message</Text>
              <Text style={styles.originalMessageText} numberOfLines={4}>
                {replyingTo?.messageContent}
              </Text>
            </View>

            <TextInput
              style={styles.replyInput}
              placeholder="Type your reply..."
              placeholderTextColor="#999"
              value={replyText}
              onChangeText={setReplyText}
              multiline
              numberOfLines={4}
              autoFocus
            />

            {!!replyError && <Text style={styles.replyError}>{replyError}</Text>}

            <View style={styles.modalButtons}>
              <TouchableOpacity style={styles.cancelBtn} onPress={closeReply}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sendBtn, (!replyText.trim() || sendingReply) && { opacity: 0.6 }]}
                onPress={handleSendReply}
                disabled={!replyText.trim() || sendingReply}
              >
                {sendingReply ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="send" size={16} color="#fff" />
                    <Text style={styles.sendBtnText}>Send reply</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Message modal */}
      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{popup?.title}</Text>
            <Text style={styles.popupMessage}>{popup?.message}</Text>
            <TouchableOpacity style={styles.popupBtnFull} onPress={() => setPopup(null)}>
              <Text style={styles.popupBtnText}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <GroupAdminBottomNav current="chat-monitoring" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#E3F2FD' },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 12,
    backgroundColor: '#BBDEFB',
    borderBottomWidth: 1,
    borderBottomColor: '#90CAF9',
  },
  logo: { width: 32, height: 32, resizeMode: 'contain', marginRight: 8 },
  logoText: { fontSize: 18, fontWeight: 'bold', color: '#000' },
  returnButton: { color: '#1565C0', fontWeight: 'bold', fontSize: 14 },

  container: { padding: 12, paddingBottom: 110 },
  title: { fontSize: 20, fontWeight: 'bold', color: '#1733a5', marginBottom: 0 },
  subtitle: { fontSize: 12, color: '#607D8B', marginBottom: 10 },

  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, color: '#666', fontSize: 15 },

    // Compact stats card
  statsCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    marginBottom: 10,
    elevation: 1,
  },
  statsRow: { flexDirection: 'row' },
  statCol: { flex: 1, alignItems: 'center' },
  statDivider: { borderLeftWidth: 1, borderLeftColor: '#ECEFF1' },
  statValue: { fontSize: 20, fontWeight: 'bold' },
  statLabel: { fontSize: 11, color: '#78909C', marginTop: 1 },
  moodWrap: { marginTop: 10, paddingHorizontal: 4 },
  miniBar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#ECEFF1',
  },
  moodLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  moodText: { fontSize: 11, fontWeight: '600' },

  // Segmented tabs
  segment: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 3,
    marginBottom: 12,
    elevation: 1,
  },
  segTab: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9, borderWidth: 1, borderColor: 'transparent' },
  segTabActive: { backgroundColor: '#E3F2FD', borderColor: '#90CAF9' },
  segCount: { fontSize: 15, fontWeight: 'bold', color: '#263238' },
  segLabel: { fontSize: 11, fontWeight: '600', color: '#78909C', marginTop: 1 },
  segTextActive: { color: '#1565C0' },

  // Grid
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { width: '100%' },
  cellHalf: { width: '48.5%' },

  // Cards
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    elevation: 1,
    borderLeftWidth: 4,
    borderLeftColor: '#2196F3',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E3F2FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 14, fontWeight: 'bold', color: '#1565C0' },
  author: { fontSize: 15, fontWeight: 'bold', color: '#263238' },
  time: { fontSize: 12, color: '#78909C', marginTop: 1 },
  message: { fontSize: 14, color: '#37474F', lineHeight: 21 },

  typePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  typePillText: { fontSize: 12, fontWeight: 'bold' },

  // Comments
  commentsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#ECEFF1',
  },
  commentsToggleText: { fontSize: 13, fontWeight: '600', color: '#1976D2' },
  comment: {
    backgroundColor: '#F5F7FA',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
  },
  commentTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 3 },
  commentAuthor: { flex: 1, fontSize: 13, fontWeight: '600', color: '#37474F' },
  commentTime: { fontSize: 11, color: '#90A4AE' },
  commentText: { fontSize: 13, color: '#37474F', lineHeight: 19 },

  // Reply button
  replyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#1976D2',
  },
  replyButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  // Sentiment
  sentimentSummary: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    elevation: 1,
  },
  sentimentSummaryTitle: { fontSize: 15, fontWeight: 'bold', color: '#263238', marginBottom: 10 },
  sentimentBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#ECEFF1',
  },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 13, color: '#455A64' },
  sentimentNote: { fontSize: 12, color: '#90A4AE', marginTop: 10 },

  // Empty
  emptyState: { width: '100%', alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: 'bold', color: '#546E7A', marginTop: 10 },
  emptyHint: { fontSize: 13, color: '#90A4AE', marginTop: 4, textAlign: 'center' },

  // Reply modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 440,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#263238' },
  modalSubtitle: { fontSize: 14, color: '#1976D2', fontWeight: '600', marginTop: 2 },
  originalMessageBox: {
    backgroundColor: '#F5F7FA',
    padding: 12,
    borderRadius: 8,
    marginBottom: 14,
    borderLeftWidth: 3,
    borderLeftColor: '#90A4AE',
  },
  originalMessageLabel: { fontSize: 12, color: '#78909C', fontWeight: 'bold', marginBottom: 4 },
  originalMessageText: { fontSize: 14, color: '#37474F', lineHeight: 20 },
  replyInput: {
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
    minHeight: 100,
    marginBottom: 12,
  },
  replyError: { color: '#D32F2F', fontSize: 13, marginBottom: 12 },
  modalButtons: { flexDirection: 'row', gap: 10 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#EEEEEE',
    alignItems: 'center',
  },
  cancelBtnText: { color: '#333', fontWeight: 'bold', fontSize: 14 },
  sendBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#1976D2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sendBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  // Message modal
  popupOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  popupCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 14, color: '#333', textAlign: 'center', marginBottom: 16, lineHeight: 20 },
  popupBtnFull: { backgroundColor: '#1976D2', paddingVertical: 11, borderRadius: 8, alignItems: 'center' },
  popupBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 14 },
});

export default GroupAdminMonitoringScreen;