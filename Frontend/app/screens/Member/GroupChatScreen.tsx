// GroupChatScreen.tsx - compact cards, comments in a popup
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Image,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MemberBottomNav from '../../components/MemberBottomNav';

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

type Post = Notification & { comments?: Notification[] };

function GroupChatScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const cardWidth: any = isDesktop ? '49.3%' : '100%';

  const [discussions, setDiscussions] = useState<Post[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<Post[]>([]);
  const [newPost, setNewPost] = useState('');
  const [newDiscussionComment, setNewDiscussionComment] = useState<{ [key: string]: string }>({});
  const [newNotificationComment, setNewNotificationComment] = useState<{ [key: string]: string }>({});
  const [groupId, setGroupId] = useState<string | null>(null);
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('');
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [activeTab, setActiveTab] = useState<'discussions' | 'announcements'>('discussions');
  const [showCreatePostModal, setShowCreatePostModal] = useState(false);
const [showMenu, setShowMenu] = useState(false);
  const [popup, setPopup] = useState<{ title: string; message: string } | null>(null);

  // Which card's popup is open (comments + reply box live in there)
  const [openPost, setOpenPost] = useState<{ id: string; announcement: boolean } | null>(null);

  // Unread private messages count
  const [unreadPrivateMessages, setUnreadPrivateMessages] = useState(0);

  const showAlert = (title: string, message: string) => setPopup({ title, message });

  useEffect(() => {
    initializeChat();

    // Poll for unread private messages every 10 seconds
    const interval = setInterval(() => {
      if (userId) {
        fetchUnreadPrivateMessages(userId);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [userId]);

  const initializeChat = async () => {
    try {
      const storedUserId = await AsyncStorage.getItem('userId');
      const storedUserName = await AsyncStorage.getItem('userFirstName');
      const storedUserLastName = await AsyncStorage.getItem('userLastName');
      const storedGroupId = await AsyncStorage.getItem('userGroupId');

      if (storedUserId) {
        setUserId(storedUserId);
        setUserName(`${storedUserName || ''} ${storedUserLastName || ''}`.trim());
      }

      if (storedGroupId) {
        setGroupId(storedGroupId);
        await fetchAllData(storedGroupId, storedUserId);
      } else {
        showAlert('No Group', 'You are not assigned to any group. Please contact your administrator.');
        setLoading(false);
      }
    } catch (error) {
      console.error('Failed to initialize chat:', error);
      showAlert('Error', 'Failed to initialize chat');
      setLoading(false);
    }
  };

  const fetchUnreadPrivateMessages = async (currentUserId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/notifications`);
      if (response.ok) {
        const allNotifications = await response.json();

        const unreadCount = allNotifications.filter(
          (notif: any) =>
            notif.type === 'PRIVATE_MESSAGE' &&
            notif.member?.id === currentUserId &&
            !notif.isRead
        ).length;

        setUnreadPrivateMessages(unreadCount);
      }
    } catch (error) {
      console.error('Failed to fetch unread private messages:', error);
    }
  };

  const fetchAllData = async (targetGroupId: string, currentUserId: string | null) => {
    try {
      const response = await fetch(`${API_BASE_URL}/notifications`);
      if (response.ok) {
        const allNotifications: Notification[] = await response.json();

        const groupDiscussions = allNotifications.filter((notif: Notification) =>
          notif.groupId === targetGroupId &&
          !notif.parentId &&
          !isAdminNotificationType(notif.type) &&
          notif.type !== 'COMMENT' &&
          notif.type !== 'PRIVATE_MESSAGE'
        );

        const userAnnouncements = allNotifications.filter((notif: Notification) =>
          notif.member?.id === currentUserId &&
          !notif.parentId &&
          isAdminNotificationType(notif.type)
        );

        const withComments = (post: Notification): Post => {
          const comments = allNotifications.filter((notif: Notification) =>
            notif.parentId === post.id && notif.type === 'COMMENT'
          );
          return {
            ...post,
            comments: comments.sort((a: Notification, b: Notification) =>
              new Date(a.createdOn).getTime() - new Date(b.createdOn).getTime()
            ),
          };
        };

        const newestFirst = (a: Notification, b: Notification) =>
          new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime();

        setDiscussions(groupDiscussions.map(withComments).sort(newestFirst));
        setAdminNotifications(userAnnouncements.map(withComments).sort(newestFirst));

        if (currentUserId) {
          await fetchUnreadPrivateMessages(currentUserId);
        }
      } else {
        throw new Error('Failed to fetch notifications');
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
      showAlert('Error', 'Failed to load discussions and announcements');
    } finally {
      setLoading(false);
    }
  };

  const isAdminNotificationType = (type: string): boolean => {
    const adminTypes = ['Alert', 'Information', 'Reminder', 'Urgent', 'ANNOUNCEMENT', 'ADMIN_NOTIFICATION'];
    return adminTypes.includes(type);
  };

  const getAdminNotificationTitle = (notification: Notification): string => {
    if (notification.title && notification.title !== 'undefined') {
      return notification.title;
    }

    const typeTitles: { [key: string]: string } = {
      Alert: '🚨 Important Alert',
      Information: 'ℹ️ Group Information',
      Reminder: '⏰ Reminder',
      Urgent: '🚨 Urgent Notice',
      ANNOUNCEMENT: '📢 Announcement',
      ADMIN_NOTIFICATION: '📢 Admin Notification',
    };

    return typeTitles[notification.type] || `📢 ${notification.type}`;
  };

  const createPost = async () => {
    if (!newPost.trim() || !groupId || !userId) {
      showAlert('Error', 'Please enter a message');
      return;
    }

    setPosting(true);

    let memberId = userId;
    try {
      const memberResponse = await fetch(`${API_BASE_URL}/members/${userId}`);
      if (memberResponse.ok) {
        const memberData = await memberResponse.json();
        memberId = memberData.id;
      }
    } catch (error) {
      console.error('Failed to fetch member data:', error);
    }

    const postData = {
      title: `Discussion from ${userName}`,
      messageContent: newPost.trim(),
      createdBy: userId,
      groupId: groupId,
      parentId: null,
      senderName: userName,
      type: 'DISCUSSION',
      member: { id: memberId },
      sendDate: new Date().toISOString(),
      channel: 'APP',
      isRead: false,
      mansoftTenantId: 'tenant-001',
    };

    try {
      const response = await fetch(`${API_BASE_URL}/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(postData),
      });

      if (response.ok) {
        setNewPost('');
        setShowCreatePostModal(false);
        const storedUserId = await AsyncStorage.getItem('userId');
        fetchAllData(groupId!, storedUserId);
        showAlert('Success', 'Discussion started successfully!');
      } else {
        const errorText = await response.text();
        throw new Error(`Failed to create post: ${errorText}`);
      }
    } catch (error) {
      console.error('Error creating post:', error);
      showAlert('Error', 'Failed to create discussion. Please try again.');
    } finally {
      setPosting(false);
    }
  };

  const createComment = async (parentId: string, commentText: string, isAnnouncement: boolean = false) => {
    if (!commentText.trim() || !groupId || !userId) {
      return;
    }

    let memberId = userId;
    try {
      const memberResponse = await fetch(`${API_BASE_URL}/members/${userId}`);
      if (memberResponse.ok) {
        const memberData = await memberResponse.json();
        memberId = memberData.id;
      }
    } catch (error) {
      console.error('Failed to fetch member data:', error);
    }

    const commentData = {
      title: `Comment from ${userName}`,
      messageContent: commentText.trim(),
      createdBy: userId,
      groupId: groupId,
      parentId: parentId,
      senderName: userName,
      type: 'COMMENT',
      member: { id: memberId },
      sendDate: new Date().toISOString(),
      channel: 'APP',
      isRead: false,
      mansoftTenantId: 'tenant-001',
    };

    try {
      const response = await fetch(`${API_BASE_URL}/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(commentData),
      });

      if (response.ok) {
        if (isAnnouncement) {
          setNewNotificationComment((prev) => ({ ...prev, [parentId]: '' }));
        } else {
          setNewDiscussionComment((prev) => ({ ...prev, [parentId]: '' }));
        }
        const storedUserId = await AsyncStorage.getItem('userId');
        fetchAllData(groupId!, storedUserId);
      } else {
        throw new Error('Failed to create comment');
      }
    } catch (error) {
      showAlert('Error', 'Failed to post comment. Please try again.');
    }
  };

  const getDisplayName = (notification: Notification) => {
    if (isAdminNotificationType(notification.type)) {
      return 'Group Admin';
    }

    return (
      notification.senderName ||
      (notification.member ? `${notification.member.firstName} ${notification.member.lastName}` : 'Member')
    );
  };

  const getNotificationBadge = (type: string): string => {
    const badgeMap: { [key: string]: string } = {
      Alert: '🚨 ALERT',
      Information: 'ℹ️ INFORMATION',
      Reminder: '⏰ REMINDER',
      Urgent: '🚨 URGENT',
      ANNOUNCEMENT: '📢 ANNOUNCEMENT',
      ADMIN_NOTIFICATION: '📢 ADMIN',
    };

    return badgeMap[type] || '📢 NOTIFICATION';
  };

  const formatWhen = (dateString: string) => {
    const d = new Date(dateString);
    return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  // ---------- Compact cards ----------
  const renderDiscussionCard = (item: Post) => {
    const name = getDisplayName(item);
    return (
      <TouchableOpacity
        key={item.id}
        style={[styles.card, { width: cardWidth }]}
        onPress={() => setOpenPost({ id: item.id, announcement: false })}
        activeOpacity={0.7}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(name || 'M').charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardAuthor} numberOfLines={1}>{name}</Text>
            <Text style={styles.cardDate}>{formatWhen(item.createdOn)}</Text>
          </View>
          <TouchableOpacity
            style={styles.moreBtn}
            onPress={() => setOpenPost({ id: item.id, announcement: false })}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.moreBtnText}>⋯</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.cardMessage} numberOfLines={3}>{item.messageContent}</Text>

        <Text style={styles.cardFooter}>💬 {item.comments?.length || 0} comment{(item.comments?.length || 0) !== 1 ? 's' : ''}</Text>
      </TouchableOpacity>
    );
  };

  const renderAnnouncementCard = (item: Post) => (
    <TouchableOpacity
      key={item.id}
      style={[styles.card, styles.announcementCard, { width: cardWidth }]}
      onPress={() => setOpenPost({ id: item.id, announcement: true })}
      activeOpacity={0.7}
    >
      <View style={styles.cardTopRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.announcementBadge}>{getNotificationBadge(item.type)}</Text>
          <Text style={styles.cardDate}>{formatWhen(item.createdOn)}</Text>
        </View>
        <TouchableOpacity
          style={styles.moreBtn}
          onPress={() => setOpenPost({ id: item.id, announcement: true })}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.moreBtnText}>⋯</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.announcementTitle} numberOfLines={1}>{getAdminNotificationTitle(item)}</Text>
      <Text style={styles.cardMessage} numberOfLines={2}>{item.messageContent}</Text>

      <Text style={styles.cardFooter}>💬 {item.comments?.length || 0} feedback</Text>
    </TouchableOpacity>
  );

  // The post whose popup is open (looked up fresh so new comments show up)
  const activePost: Post | null = openPost
    ? (openPost.announcement ? adminNotifications : discussions).find((p) => p.id === openPost.id) || null
    : null;

  const commentValue = activePost
    ? (openPost!.announcement ? newNotificationComment[activePost.id] : newDiscussionComment[activePost.id]) || ''
    : '';

  const setCommentValue = (text: string) => {
    if (!activePost || !openPost) return;
    if (openPost.announcement) {
      setNewNotificationComment((prev) => ({ ...prev, [activePost.id]: text }));
    } else {
      setNewDiscussionComment((prev) => ({ ...prev, [activePost.id]: text }));
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4CAF50" />
          <Text style={styles.loadingText}>Loading communications...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const list = activeTab === 'discussions' ? discussions : adminNotifications;

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header: phone only, desktop header comes from the layout */}
      {!isDesktop && (
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
            <Text style={styles.logoText}>
              MAN<Text style={{ color: '#4CAF50' }}>POWER</Text>
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.replace('/(member)/dashboard')}>
            <Text style={styles.returnButton}>🏠 Dashboard</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.content, isDesktop && styles.contentDesktop]}>
          {/* Tabs + ⋮ menu on the same line */}
<View style={styles.tabRow}>
  <View style={styles.tabContainer}>
    <TouchableOpacity
      style={[styles.tab, activeTab === 'discussions' && styles.activeTab]}
      onPress={() => setActiveTab('discussions')}
    >
      <Text style={[styles.tabText, activeTab === 'discussions' && styles.activeTabText]}>
        💬 Discussions ({discussions.length})
      </Text>
    </TouchableOpacity>
    <TouchableOpacity
      style={[styles.tab, activeTab === 'announcements' && styles.activeTab]}
      onPress={() => setActiveTab('announcements')}
    >
      <Text style={[styles.tabText, activeTab === 'announcements' && styles.activeTabText]}>
        📢 Announcements ({adminNotifications.length})
      </Text>
    </TouchableOpacity>
  </View>

  {!!groupId && (
    <TouchableOpacity
      style={styles.menuBtn}
      onPress={() => setShowMenu(true)}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Text style={styles.menuBtnText}>⋮</Text>
      {unreadPrivateMessages > 0 && <View style={styles.menuDot} />}
    </TouchableOpacity>
  )}
</View>

          {!groupId ? (
            <View style={styles.noGroupContainer}>
              <Text style={styles.noGroupText}>No group available</Text>
              <Text style={styles.noGroupSubtext}>
                You need to be part of a group to participate in communications.
              </Text>
              <TouchableOpacity style={styles.refreshButton} onPress={initializeChat}>
                <Text style={styles.refreshButtonText}>Refresh</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              

              {list.length === 0 ? (
                <View style={[styles.card, styles.emptyState]}>
                  <Text style={styles.emptyIcon}>{activeTab === 'discussions' ? '💬' : '📢'}</Text>
                  <Text style={styles.emptyTitle}>
                    {activeTab === 'discussions' ? 'No discussions yet' : 'No announcements for you'}
                  </Text>
                  <Text style={styles.emptyText}>
                    {activeTab === 'discussions'
                      ? 'Be the first to start a conversation!'
                      : "You'll see admin announcements here when they're sent to you!"}
                  </Text>
                </View>
              ) : (
                <View style={styles.cardGrid}>
                  {activeTab === 'discussions'
                    ? discussions.map(renderDiscussionCard)
                    : adminNotifications.map(renderAnnouncementCard)}
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>

      {/* Post details popup: full post, comments, reply box */}
      <Modal visible={!!activePost} transparent animationType="fade" onRequestClose={() => setOpenPost(null)}>
        <KeyboardAvoidingView
          style={styles.popupOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.popupCard, styles.postPopup]}>
            {activePost && openPost && (
              <>
                {/* Post */}
                <View style={styles.popupHeader}>
                  <View style={{ flex: 1 }}>
                    {openPost.announcement ? (
                      <>
                        <Text style={styles.announcementBadge}>{getNotificationBadge(activePost.type)}</Text>
                        <Text style={styles.announcementTitle}>{getAdminNotificationTitle(activePost)}</Text>
                      </>
                    ) : (
                      <Text style={styles.popupAuthor}>{getDisplayName(activePost)}</Text>
                    )}
                    <Text style={styles.cardDate}>{formatWhen(activePost.createdOn)}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setOpenPost(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <Text style={styles.popupClose}>✕</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView style={styles.popupScroll} showsVerticalScrollIndicator={false}>
                  <Text style={styles.popupMessage}>{activePost.messageContent}</Text>

                  <Text style={styles.commentsTitle}>
                    {openPost.announcement ? 'Member feedback' : 'Comments'} ({activePost.comments?.length || 0})
                  </Text>

                  {activePost.comments?.length === 0 && (
                    <Text style={styles.noComments}>No comments yet. Be the first!</Text>
                  )}

                  {activePost.comments?.map((comment) => (
                    <View key={comment.id} style={styles.commentCard}>
                      <View style={styles.commentHeader}>
                        <Text style={styles.commentAuthor}>{getDisplayName(comment)}</Text>
                        <Text style={styles.commentDate}>{formatWhen(comment.createdOn)}</Text>
                      </View>
                      <Text style={styles.commentText}>{comment.messageContent}</Text>
                    </View>
                  ))}
                </ScrollView>

                {/* Reply box */}
                <View style={styles.commentInputContainer}>
                  <TextInput
                    style={styles.commentInput}
                    value={commentValue}
                    onChangeText={setCommentValue}
                    placeholder={openPost.announcement ? 'Share your thoughts...' : 'Write a comment...'}
                    placeholderTextColor="#999"
                    multiline
                  />
                  <TouchableOpacity
                    style={[styles.commentButton, !commentValue.trim() && styles.commentButtonDisabled]}
                    onPress={() => createComment(activePost.id, commentValue, openPost.announcement)}
                    disabled={!commentValue.trim()}
                  >
                    <Text style={styles.commentButtonText}>{openPost.announcement ? 'Comment' : 'Post'}</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ⋮ menu */}
<Modal visible={showMenu} transparent animationType="fade" onRequestClose={() => setShowMenu(false)}>
  <TouchableOpacity style={styles.menuOverlay} activeOpacity={1} onPress={() => setShowMenu(false)}>
    <View style={styles.menuCard}>
      <TouchableOpacity
        style={styles.menuItem}
        onPress={() => {
          setShowMenu(false);
          setShowCreatePostModal(true);
        }}
      >
        <Text style={styles.menuItemText}>💬 Start discussion</Text>
      </TouchableOpacity>

      <View style={styles.menuDivider} />

      <TouchableOpacity
        style={styles.menuItem}
        onPress={() => {
          setShowMenu(false);
          router.push('/(member)/private-chat-list');
        }}
      >
        <Text style={styles.menuItemText}>✉️ Private messages</Text>
        {unreadPrivateMessages > 0 && (
          <View style={styles.unreadBadge}>
            <Text style={styles.unreadBadgeText}>
              {unreadPrivateMessages > 99 ? '99+' : unreadPrivateMessages}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  </TouchableOpacity>
</Modal>

{/* Start discussion popup */}
      <Modal visible={showCreatePostModal} transparent animationType="fade" onRequestClose={() => setShowCreatePostModal(false)}>
        <KeyboardAvoidingView
          style={styles.popupOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>Start a Discussion</Text>
            <TextInput
              style={styles.modalPostInput}
              value={newPost}
              onChangeText={setNewPost}
              placeholder="Share your thoughts, ask questions, or start a conversation..."
              placeholderTextColor="#999"
              multiline
              numberOfLines={6}
              maxLength={500}
              autoFocus
            />
            <Text style={styles.charCount}>{newPost.length}/500</Text>

            <View style={styles.popupButtons}>
              <TouchableOpacity style={[styles.popupBtn, styles.popupCancel]} onPress={() => setShowCreatePostModal(false)}>
                <Text style={styles.popupCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.popupBtn, (!newPost.trim() || posting) && styles.popupBtnDisabled]}
                onPress={createPost}
                disabled={!newPost.trim() || posting}
              >
                {posting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.popupOkText}>Post</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Message popup (errors / info) */}
      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{popup?.title}</Text>
            <Text style={styles.popupInfoMessage}>{popup?.message}</Text>
            <View style={styles.popupButtons}>
              <TouchableOpacity style={styles.popupBtn} onPress={() => setPopup(null)}>
                <Text style={styles.popupOkText}>OK</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <MemberBottomNav current="Groupchat" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#E8F5E8' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: '#C8E6C9',
borderBottomWidth: 1,
borderBottomColor: '#A5D6A7',
  },
  logo: { width: 30, height: 30, resizeMode: 'contain', marginRight: 8 },
  logoText: { fontSize: 18, fontWeight: 'bold', color: '#000' },
  returnButton: { color: '#2E7D32', fontWeight: 'bold', fontSize: 14 },

  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 100 },
  content: { paddingHorizontal: 10, paddingTop: 10 },
  contentDesktop: { paddingHorizontal: 20, paddingTop: 20, width: '100%', maxWidth: 1100, alignSelf: 'center' },

  // Tabs
  tabRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20 },
tabContainer: { flex: 1, flexDirection: 'row', backgroundColor: '#fff', borderRadius: 8, padding: 3 },

menuBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
menuBtnText: { fontSize: 22, fontWeight: 'bold', color: '#475569', lineHeight: 26 },
menuDot: { position: 'absolute', top: 4, right: 4, width: 9, height: 9, borderRadius: 5, backgroundColor: '#F44336' },

menuOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.15)', alignItems: 'flex-end', paddingTop: 110, paddingRight: 12 },
menuCard: { backgroundColor: '#fff', borderRadius: 12, minWidth: 200, paddingVertical: 4, elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 6 },
menuItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 16 },
menuItemText: { fontSize: 14, fontWeight: '600', color: '#333' },
menuDivider: { height: 1, backgroundColor: '#E9ECEF', marginHorizontal: 10 },
  tab: { flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 6 },
  activeTab: { backgroundColor: '#4CAF50' },
  tabText: { fontSize: 12, fontWeight: '500', color: '#666' },
  activeTabText: { color: '#fff', fontWeight: 'bold' },

  // Action buttons (same line)
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 9, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1 },
  startBtn: { backgroundColor: '#FFFFFF', borderColor: '#BBDEFB' },
  startBtnText: { fontSize: 12, fontWeight: 'bold', color: '#1976D2' },
  privateBtn: { backgroundColor: '#E8F5E9', borderColor: '#C8E6C9' },
  privateBtnText: { fontSize: 12, fontWeight: 'bold', color: '#2E7D32' },
  unreadBadge: { backgroundColor: '#F44336', borderRadius: 10, minWidth: 18, height: 18, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5, marginLeft: 6 },
  unreadBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' },

  // Cards
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  announcementCard: { borderLeftWidth: 4, borderLeftColor: '#FF9800', backgroundColor: '#FFF8EE' },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#C8E6C9', alignItems: 'center', justifyContent: 'center' },
avatarText: { fontSize: 13, fontWeight: 'bold', color: '#2E7D32' },
  cardAuthor: { fontSize: 13, fontWeight: 'bold', color: '#333' },
  cardDate: { fontSize: 10, color: '#888', marginTop: 1 },
  moreBtn: { paddingHorizontal: 8, paddingVertical: 0, borderRadius: 12, backgroundColor: '#F1F5F9' },
  moreBtnText: { fontSize: 18, fontWeight: 'bold', color: '#475569', lineHeight: 22 },
  cardMessage: { fontSize: 13, color: '#333', lineHeight: 18 },
  cardFooter: { fontSize: 11, color: '#64748B', marginTop: 8 },
  announcementBadge: { fontSize: 10, fontWeight: 'bold', color: '#F57C00' },
  announcementTitle: { fontSize: 13, fontWeight: 'bold', color: '#E65100', marginBottom: 2 },

  // Empty / no group / loading
  emptyState: { alignItems: 'center', padding: 30, width: '100%' },
  emptyIcon: { fontSize: 36, marginBottom: 6 },
  emptyTitle: { fontSize: 14, fontWeight: 'bold', color: '#555', marginBottom: 4 },
  emptyText: { fontSize: 12, color: '#888', textAlign: 'center' },
  noGroupContainer: { alignItems: 'center', padding: 30 },
  noGroupText: { fontSize: 16, fontWeight: 'bold', color: '#666', marginBottom: 6 },
  noGroupSubtext: { fontSize: 13, color: '#999', textAlign: 'center', marginBottom: 14 },
  refreshButton: { backgroundColor: '#4CAF50', paddingHorizontal: 20, paddingVertical: 9, borderRadius: 8 },
  refreshButtonText: { color: '#fff', fontWeight: 'bold' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, color: '#666', fontSize: 15 },

  // Popups
  popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  popupCard: { width: '100%', maxWidth: 400, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000', marginBottom: 10, textAlign: 'center' },
  popupInfoMessage: { fontSize: 13, color: '#333', textAlign: 'center', marginBottom: 12 },
  popupButtons: { flexDirection: 'row', gap: 10, marginTop: 10 },
  popupBtn: { flex: 1, backgroundColor: '#4CAF50', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
popupBtnDisabled: { backgroundColor: '#C8E6C9' },
  popupCancel: { backgroundColor: '#EEEEEE' },
  popupOkText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  popupCancelText: { color: '#000000', fontWeight: 'bold', fontSize: 13 },

  // Post popup
  postPopup: { maxWidth: 480, maxHeight: '85%' },
  popupHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  popupAuthor: { fontSize: 14, fontWeight: 'bold', color: '#333' },
  popupClose: { fontSize: 18, color: '#666', fontWeight: 'bold' },
  popupScroll: { flexGrow: 0, flexShrink: 1 },
  popupMessage: { fontSize: 14, color: '#333', lineHeight: 20, marginBottom: 12 },
  commentsTitle: { fontSize: 13, fontWeight: 'bold', color: '#495057', marginBottom: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E9ECEF' },
  noComments: { fontSize: 12, color: '#888', fontStyle: 'italic', marginBottom: 8 },
  commentCard: { backgroundColor: '#F8F9FA', padding: 10, borderRadius: 8, marginBottom: 6 },
  commentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
  commentAuthor: { fontSize: 12, fontWeight: '600', color: '#495057' },
  commentDate: { fontSize: 10, color: '#6C757D' },
  commentText: { fontSize: 13, color: '#333', lineHeight: 18 },
  commentInputContainer: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 10 },
  commentInput: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E9ECEF', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, marginRight: 8, maxHeight: 80 },
  commentButton: { backgroundColor: '#28A745', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20 },
  commentButtonDisabled: { backgroundColor: '#C3E6CB' },
  commentButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 12 },

  // Start discussion popup
  modalPostInput: { backgroundColor: '#F8F9FA', borderWidth: 1, borderColor: '#E9ECEF', borderRadius: 8, padding: 12, fontSize: 14, minHeight: 110, textAlignVertical: 'top' },
  charCount: { fontSize: 11, color: '#6C757D', textAlign: 'right', marginTop: 4 },
});

export default GroupChatScreen;