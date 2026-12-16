// MemberChat.tsx - UI redesign only. All logic and API calls are unchanged.
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TouchableOpacity,
  TextInput,
  Image,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import MemberBottomNav from '../../components/MemberBottomNav';

import { API_BASE_URL } from '../../../utils/config';

interface Member {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
}

interface Message {
  id: string;
  messageContent: string;
  createdBy: string;
  createdOn: string;
  isRead: boolean;
  senderName: string;
  receiverId: string;
  senderId: string;
  type: string;
  isTemp?: boolean;
}

interface Conversation {
  id: string;
  otherUserId: string;
  otherUserName: string;
  lastMessage: string;
  lastMessageDate: string;
  unreadCount: number;
}

type ChatStage = 'list' | 'members' | 'chat';

// ---------- Theme ----------
const COLORS = {
  bg: '#E8F5E8',
  header: '#C8E6C9',
  headerBorder: '#A5D6A7',
  primary: '#2E7D32',
  accent: '#4CAF50',
  accentSoft: '#A5D6A7',
  card: '#FFFFFF',
  text: '#1F2933',
  muted: '#6B7280',
  line: '#E5E7EB',
  danger: '#E53935',
};

const AVATAR_COLORS = ['#2E7D32', '#1976D2', '#8E24AA', '#EF6C00', '#00897B', '#C2185B', '#5D4037'];

const avatarColorFor = (name: string) => {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
};

export default function MemberChat() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  // ===== STAGE MANAGEMENT =====
  const [stage, setStage] = useState<ChatStage>('list');
  const [selectedUser, setSelectedUser] = useState<{ id: string; name: string } | null>(null);

  // ===== USER DATA =====
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('');
  const [groupId, setGroupId] = useState('');
  const [loading, setLoading] = useState(true);

  // ===== CONVERSATIONS LIST =====
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [filteredConversations, setFilteredConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // ===== MEMBERS LIST =====
  const [members, setMembers] = useState<Member[]>([]);
  const [filteredMembers, setFilteredMembers] = useState<Member[]>([]);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [loadingMembers, setLoadingMembers] = useState(false);

  // ===== CHAT =====
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const flatListRef = useRef<FlatList>(null);
  const isFetching = useRef(false);

  // ===== POPUP (replaces Alert.alert) =====
  const [popup, setPopup] = useState<{ title: string; message: string; type: 'error' | 'info' } | null>(null);
  const showPopup = (title: string, message: string, type: 'error' | 'info' = 'error') =>
    setPopup({ title, message, type });

  // ===== INITIALIZATION =====
  useEffect(() => {
    initializeChat();
  }, []);

  // ===== POLLING FOR NEW MESSAGES =====
  useEffect(() => {
    if (stage === 'chat' && selectedUser) {
      const interval = setInterval(fetchMessages, 10000);
      return () => clearInterval(interval);
    }
  }, [stage, selectedUser]);

  const initializeChat = async () => {
    try {
      const storedUserId = await AsyncStorage.getItem('userId');
      const storedFirstName = await AsyncStorage.getItem('userFirstName');
      const storedLastName = await AsyncStorage.getItem('userLastName');
      const storedGroupId = await AsyncStorage.getItem('userGroupId');

      if (storedUserId) {
        setUserId(storedUserId);
        setUserName(`${storedFirstName || ''} ${storedLastName || ''}`.trim());
        setGroupId(storedGroupId || '');
        await fetchConversations(storedUserId);
      } else {
        showPopup('Session expired', 'Please log in again.');
        router.replace('/(auth)');
      }
    } catch (error) {
      console.error('Failed to initialize:', error);
      showPopup('Could not load chats', 'Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  // ===== STAGE 1: FETCH CONVERSATIONS =====
  const fetchConversations = async (currentUserId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/notifications`);

      if (response.ok) {
        const allNotifications = await response.json();

        const privateMessages = allNotifications.filter(
          (notif: any) => {
            if (notif.type !== 'PRIVATE_MESSAGE') return false;
            const receiverId = notif.member?.id;
            const senderId = notif.createdBy;
            return senderId === currentUserId || receiverId === currentUserId;
          }
        );

        const conversationMap = new Map<string, Conversation>();

        privateMessages.forEach((msg: any) => {
          const senderId = msg.createdBy;
          const receiverId = msg.member?.id;

          if (!receiverId) return;

          const otherUserId = senderId === currentUserId ? receiverId : senderId;
          if (!otherUserId) return;

          const key = [currentUserId, otherUserId].sort().join('-');

          let otherUserName = 'Unknown';
          if (senderId === currentUserId) {
            otherUserName = msg.member?.firstName
              ? `${msg.member.firstName} ${msg.member.lastName || ''}`.trim()
              : 'Unknown';
          } else {
            otherUserName = msg.senderName || 'Unknown';
          }

          if (!conversationMap.has(key)) {
            conversationMap.set(key, {
              id: key,
              otherUserId,
              otherUserName,
              lastMessage: msg.messageContent || '',
              lastMessageDate: msg.createdOn || new Date().toISOString(),
              unreadCount: receiverId === currentUserId && !msg.isRead ? 1 : 0,
            });
          } else {
            const existing = conversationMap.get(key)!;
            if (new Date(msg.createdOn) > new Date(existing.lastMessageDate)) {
              existing.lastMessage = msg.messageContent || '';
              existing.lastMessageDate = msg.createdOn;
            }
            if (receiverId === currentUserId && !msg.isRead) {
              existing.unreadCount += 1;
            }
          }
        });

        const conversationList = Array.from(conversationMap.values());
        conversationList.sort((a, b) =>
          new Date(b.lastMessageDate).getTime() - new Date(a.lastMessageDate).getTime()
        );

        setConversations(conversationList);
        setFilteredConversations(conversationList);
      }
    } catch (error) {
      console.error('Failed to fetch conversations:', error);
    }
  };

  // ===== STAGE 2: FETCH MEMBERS =====
  const fetchGroupMembers = async () => {
    setLoadingMembers(true);
    try {
      const groupResponse = await fetch(`${API_BASE_URL}/groups/${groupId}`);

      if (!groupResponse.ok) {
        throw new Error('Failed to fetch group details');
      }

      const groupData = await groupResponse.json();

      let memberIds: string[] = [];

      if (groupData.members && Array.isArray(groupData.members)) {
        if (groupData.members.length > 0) {
          if (typeof groupData.members[0] === 'object' && groupData.members[0].id) {
            memberIds = groupData.members.map((m: any) => m.id);
          } else if (typeof groupData.members[0] === 'string') {
            memberIds = groupData.members;
          }
        }
      }

      if (memberIds.length === 0) {
        setMembers([]);
        setFilteredMembers([]);
        setLoadingMembers(false);
        return;
      }

      const memberPromises = memberIds.map(async (memberId: string) => {
        try {
          const id = String(memberId);
          const memberRes = await fetch(`${API_BASE_URL}/members/${id}`);
          if (memberRes.ok) {
            return await memberRes.json();
          }
          return null;
        } catch (err) {
          console.error(`Error fetching member ${memberId}:`, err);
          return null;
        }
      });

      const membersData = await Promise.all(memberPromises);

      const validMembers = membersData
        .filter(m => m !== null && m.id !== userId && m.status === 'Active')
        .map(m => ({
          id: String(m.id),
          firstName: m.firstName,
          lastName: m.lastName,
          email: m.email,
          status: m.status
        }));

      setMembers(validMembers);
      setFilteredMembers(validMembers);

    } catch (error) {
      console.error('Failed to fetch members:', error);
      showPopup('Could not load members', 'We could not load your group members. Please try again.');
    } finally {
      setLoadingMembers(false);
    }
  };

  // ===== UPDATE CONVERSATION UNREAD COUNT =====
  const updateConversationUnreadCount = (otherUserId: string) => {
    const updatedConversations = conversations.map(conv => {
      if (conv.otherUserId === otherUserId) {
        return { ...conv, unreadCount: 0 };
      }
      return conv;
    });
    setConversations(updatedConversations);

    const updatedFiltered = filteredConversations.map(conv => {
      if (conv.otherUserId === otherUserId) {
        return { ...conv, unreadCount: 0 };
      }
      return conv;
    });
    setFilteredConversations(updatedFiltered);
  };

  // ===== MARK MESSAGES AS READ =====
  const markMessagesAsRead = async (messageIds: string[]) => {
    if (!messageIds || messageIds.length === 0) return false;

    try {
      console.log('📤 Marking messages as read:', messageIds);

      const response = await fetch(`${API_BASE_URL}/notifications/mark-many-as-read`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messageIds),
      });

      if (response.ok) {
        const result = await response.json();
        console.log('✅ Messages marked as read successfully:', result);
        return true;
      } else {
        const errorText = await response.text();
        console.error('❌ Failed to mark messages as read:', response.status, errorText);

        console.log('🔄 Trying to mark messages one by one...');
        let allSuccess = true;
        for (const id of messageIds) {
          try {
            const singleResponse = await fetch(`${API_BASE_URL}/notifications/${id}/mark-as-read`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
            });
            if (!singleResponse.ok) {
              allSuccess = false;
              console.error(`❌ Failed to mark message ${id} as read`);
            }
          } catch (err) {
            allSuccess = false;
            console.error(`❌ Error marking message ${id} as read:`, err);
          }
        }
        return allSuccess;
      }
    } catch (error) {
      console.error('❌ Error marking messages as read:', error);
      return false;
    }
  };

  // ===== STAGE 3: FETCH MESSAGES (ONLY FOR SELECTED USER) =====
  const fetchMessages = async () => {
    if (!userId || !selectedUser || isFetching.current) return;

    isFetching.current = true;

    try {
      const response = await fetch(`${API_BASE_URL}/notifications`);

      if (response.ok) {
        const allNotifications = await response.json();

        const privateMessages = allNotifications.filter((notif: any) => {
          if (notif.type !== 'PRIVATE_MESSAGE') return false;

          const senderId = notif.createdBy;
          const receiverId = notif.member?.id;

          return (senderId === userId && receiverId === selectedUser.id) ||
                 (senderId === selectedUser.id && receiverId === userId);
        });

        console.log(`📥 Found ${privateMessages.length} messages with ${selectedUser.name}`);

        privateMessages.sort((a: any, b: any) =>
          new Date(a.createdOn).getTime() - new Date(b.createdOn).getTime()
        );

        const mappedMessages: Message[] = privateMessages.map((msg: any) => ({
          id: msg.id,
          messageContent: msg.messageContent || '',
          createdBy: msg.createdBy || '',
          createdOn: msg.createdOn || new Date().toISOString(),
          isRead: msg.isRead || false,
          senderName: msg.senderName || 'Unknown',
          receiverId: msg.member?.id || '',
          senderId: msg.createdBy || '',
          type: msg.type || 'PRIVATE_MESSAGE',
          isTemp: false,
        }));

        setMessages(mappedMessages);

        const unreadMessages = privateMessages.filter(
          (msg: any) => msg.member?.id === userId && !msg.isRead
        );

        if (unreadMessages.length > 0) {
          console.log(`📤 Found ${unreadMessages.length} unread messages to mark as read`);

          const success = await markMessagesAsRead(unreadMessages.map((msg: any) => msg.id));

          if (success) {
            setMessages(prev =>
              prev.map(msg => {
                const unread = unreadMessages.find((um: any) => um.id === msg.id);
                if (unread) {
                  return { ...msg, isRead: true };
                }
                return msg;
              })
            );

            updateConversationUnreadCount(selectedUser.id);

            setTimeout(() => {
              fetchConversations(userId);
            }, 500);
          }
        }

        setTimeout(() => {
          flatListRef.current?.scrollToEnd({ animated: true });
        }, 200);
      }
    } catch (error) {
      console.error('Failed to fetch messages:', error);
    } finally {
      isFetching.current = false;
    }
  };

  // ===== SEND MESSAGE =====
  const sendMessage = async () => {
    if (!newMessage.trim() || sending || !selectedUser) return;

    setSending(true);
    const messageContent = newMessage.trim();
    const tempId = generateUUID();

    const tempMessage: Message = {
      id: tempId,
      messageContent,
      createdBy: userId,
      createdOn: new Date().toISOString(),
      isRead: false,
      senderName: userName,
      receiverId: selectedUser.id,
      senderId: userId,
      type: 'PRIVATE_MESSAGE',
      isTemp: true,
    };

    setMessages(prev => [...prev, tempMessage]);
    setNewMessage('');
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const messageData = {
        id: tempId,
        title: `Private message from ${userName}`,
        messageContent: messageContent,
        createdBy: userId,
        groupId: groupId,
        parentId: null,
        senderName: userName,
        type: 'PRIVATE_MESSAGE',
        member: {
          id: selectedUser.id,
          firstName: selectedUser.name.split(' ')[0] || '',
          lastName: selectedUser.name.split(' ').slice(1).join(' ') || ''
        },
        sendDate: new Date().toISOString(),
        createdOn: new Date().toISOString(),
        channel: 'APP',
        isRead: false,
        mansoftTenantId: 'tenant-001'
      };

      const response = await fetch(`${API_BASE_URL}/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messageData),
      });

      if (response.ok) {
        const savedMessage = await response.json();

        setMessages(prev =>
          prev.map(msg =>
            msg.id === tempId ? {
              ...savedMessage,
              senderId: userId,
              receiverId: selectedUser.id,
              createdBy: userId,
              type: 'PRIVATE_MESSAGE',
              isTemp: false,
            } : msg
          )
        );

        await fetchConversations(userId);
      } else {
        setMessages(prev => prev.filter(msg => msg.id !== tempId));
        showPopup('Message not sent', 'Something went wrong while sending. Please try again.');
      }
    } catch (error) {
      setMessages(prev => prev.filter(msg => msg.id !== tempId));
      showPopup('Message not sent', 'We could not reach the server. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const generateUUID = () => {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };

  // ===== HELPERS =====
  const formatTime = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date >= today) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } else if (date >= yesterday) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
  };

  const formatChatTime = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatChatDate = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
    }
  };

  const openNewChat = () => {
    fetchGroupMembers();
    setStage('members');
  };

  const initialOf = (name: string) => (name || '?').trim().charAt(0).toUpperCase();

  // ===== RENDER FUNCTIONS =====

  const renderSearchBar = (
    value: string,
    onChange: (t: string) => void,
    placeholder: string
  ) => (
    <View style={styles.searchContainer}>
      <Ionicons name="search" size={18} color={COLORS.muted} style={styles.searchIcon} />
      <TextInput
        style={styles.searchInput}
        placeholder={placeholder}
        placeholderTextColor="#9CA3AF"
        value={value}
        onChangeText={onChange}
      />
      {value.length > 0 && (
        <TouchableOpacity onPress={() => onChange('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close-circle" size={18} color="#9CA3AF" />
        </TouchableOpacity>
      )}
    </View>
  );

  const renderConversationList = () => {
    const filtered = conversations.filter(conv =>
      conv.otherUserName.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
      <View style={[styles.stageContainer, isDesktop && styles.stageDesktop]}>
        {!isDesktop ? (
          <View style={styles.listHeader}>
  <View style={styles.headerLeft}>
    <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
    <Text style={styles.brandText}>
      MAN<Text style={styles.brandGreen}>POWER</Text>
    </Text>
  </View>
  <TouchableOpacity
  style={styles.backToGroup}
  onPress={() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(member)/chat' as any);
    }
  }}
>
    <Ionicons name="chevron-back" size={18} color={COLORS.primary} />
    <Text style={styles.backToGroupText}>Group chat</Text>
  </TouchableOpacity>
</View>
        ) : (
          <View style={styles.desktopTitleRow}>
  <Text style={styles.desktopTitle}>Messages</Text>
</View>
        )}

        {renderSearchBar(searchQuery, setSearchQuery, 'Search conversations')}

        {conversations.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="chatbubbles-outline" size={40} color={COLORS.primary} />
            </View>
            <Text style={styles.emptyTitle}>No conversations yet</Text>
            <Text style={styles.emptySubtext}>
              Message a member of your group to get started.
            </Text>
            <TouchableOpacity style={styles.emptyButton} onPress={openNewChat}>
              <Ionicons name="create-outline" size={18} color="#FFFFFF" />
              <Text style={styles.emptyButtonText}>Start a chat</Text>
            </TouchableOpacity>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="search-outline" size={36} color={COLORS.primary} />
            </View>
            <Text style={styles.emptyTitle}>No matches</Text>
            <Text style={styles.emptySubtext}>Try a different name.</Text>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => {
              const isUnread = item.unreadCount > 0;
              return (
                <TouchableOpacity
                  style={styles.conversationItem}
                  activeOpacity={0.7}
                  onPress={() => {
                    setSelectedUser({
                      id: item.otherUserId,
                      name: item.otherUserName,
                    });
                    setStage('chat');
                    setTimeout(fetchMessages, 100);
                  }}
                >
                  <View style={[styles.avatar, { backgroundColor: avatarColorFor(item.otherUserName) }]}>
                    <Text style={styles.avatarText}>{initialOf(item.otherUserName)}</Text>
                  </View>
                  <View style={styles.conversationInfo}>
                    <View style={styles.conversationHeader}>
                      <Text
                        style={[styles.conversationName, isUnread && styles.unreadName]}
                        numberOfLines={1}
                      >
                        {item.otherUserName}
                      </Text>
                      <Text style={[styles.conversationTime, isUnread && styles.unreadTime]}>
                        {formatTime(item.lastMessageDate)}
                      </Text>
                    </View>
                    <View style={styles.conversationFooter}>
                      <Text style={[styles.lastMessage, isUnread && styles.unreadMessage]} numberOfLines={1}>
                        {item.lastMessage}
                      </Text>
                      {isUnread && (
                        <View style={styles.unreadBadge}>
                          <Text style={styles.unreadBadgeText}>
                            {item.unreadCount > 99 ? '99+' : item.unreadCount}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            }}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    );
  };

  const renderMemberSelection = () => {
    const filtered = members.filter(m =>
      `${m.firstName} ${m.lastName}`.toLowerCase().includes(memberSearchQuery.toLowerCase()) ||
      m.email.toLowerCase().includes(memberSearchQuery.toLowerCase())
    );

    return (
      <View style={[styles.stageContainer, isDesktop && styles.stageDesktop]}>
        <View style={[styles.subHeader, isDesktop && styles.subHeaderDesktop]}>
          <TouchableOpacity onPress={() => setStage('list')} style={styles.backButton}>
            <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
          </TouchableOpacity>
          <Text style={styles.subHeaderTitle}>New chat</Text>
        </View>

        {renderSearchBar(memberSearchQuery, setMemberSearchQuery, 'Search members by name or email')}

        {loadingMembers ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={COLORS.accent} />
            <Text style={styles.loadingText}>Loading members...</Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="people-outline" size={40} color={COLORS.primary} />
            </View>
            <Text style={styles.emptyTitle}>No members found</Text>
            <Text style={styles.emptySubtext}>
              {memberSearchQuery ? 'Try a different name or email.' : 'No other active members in your group yet.'}
            </Text>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => {
              const fullName = `${item.firstName} ${item.lastName}`;
              return (
                <TouchableOpacity
                  style={styles.memberItem}
                  activeOpacity={0.7}
                  onPress={() => {
                    setSelectedUser({
                      id: item.id,
                      name: fullName,
                    });
                    setStage('chat');
                    setTimeout(fetchMessages, 100);
                  }}
                >
                  <View style={[styles.avatar, { backgroundColor: avatarColorFor(fullName) }]}>
                    <Text style={styles.avatarText}>{initialOf(item.firstName)}</Text>
                  </View>
                  <View style={styles.memberInfo}>
                    <Text style={styles.memberName} numberOfLines={1}>{fullName}</Text>
                    <Text style={styles.memberEmail} numberOfLines={1}>{item.email}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
                </TouchableOpacity>
              );
            }}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    );
  };

  const renderChat = () => {
    const chatName = selectedUser?.name || '';
    return (
      <View style={[styles.stageContainer, isDesktop && styles.stageDesktop]}>
        <View style={[styles.subHeader, isDesktop && styles.subHeaderDesktop]}>
          <TouchableOpacity onPress={() => setStage('list')} style={styles.backButton}>
            <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
          </TouchableOpacity>
          <View style={[styles.headerAvatar, { backgroundColor: avatarColorFor(chatName) }]}>
            <Text style={styles.headerAvatarText}>{initialOf(chatName)}</Text>
          </View>
          <View style={styles.headerInfo}>
            <Text style={styles.headerName} numberOfLines={1}>{chatName}</Text>
            <Text style={styles.headerStatus}>Private conversation</Text>
          </View>
        </View>

        <KeyboardAvoidingView
          style={styles.chatContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              <View style={styles.chatEmpty}>
                <Text style={styles.chatEmptyText}>No messages yet. Say hello to {chatName.split(' ')[0] || 'them'}.</Text>
              </View>
            }
            renderItem={({ item, index }) => {
              const isOwnMessage = item.createdBy === userId;
              const showDate = index === 0 ||
                new Date(item.createdOn).toDateString() !==
                new Date(messages[index - 1]?.createdOn).toDateString();

              return (
                <View>
                  {showDate && (
                    <View style={styles.dateContainer}>
                      <Text style={styles.dateText}>{formatChatDate(item.createdOn)}</Text>
                    </View>
                  )}
                  <View style={[
                    styles.messageContainer,
                    isOwnMessage ? styles.ownMessageContainer : styles.otherMessageContainer
                  ]}>
                    {!isOwnMessage && (
                      <Text style={styles.messageSender}>{item.senderName || selectedUser?.name}</Text>
                    )}
                    <View style={[
                      styles.messageBubble,
                      isOwnMessage ? styles.ownMessageBubble : styles.otherMessageBubble
                    ]}>
                      <Text style={[
                        styles.messageText,
                        isOwnMessage ? styles.ownMessageText : styles.otherMessageText
                      ]}>
                        {item.messageContent}
                      </Text>
                      <View style={styles.messageFooter}>
                        <Text style={[
                          styles.messageTime,
                          isOwnMessage ? styles.ownMessageTime : styles.otherMessageTime
                        ]}>
                          {formatChatTime(item.createdOn)}
                        </Text>
                        {isOwnMessage && (
                          <Text style={[styles.readStatus, item.isRead && styles.readStatusRead]}>
                            {item.isTemp ? ' ⏳' : item.isRead ? ' ✓✓' : ' ✓'}
                          </Text>
                        )}
                      </View>
                    </View>
                  </View>
                </View>
              );
            }}
            contentContainerStyle={styles.messagesList}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
          />

          <View style={styles.inputContainer}>
            <View style={styles.inputWrapper}>
              <TextInput
                style={styles.input}
                placeholder="Type a message"
                placeholderTextColor="#9CA3AF"
                value={newMessage}
                onChangeText={setNewMessage}
                multiline
                maxLength={500}
              />
              <TouchableOpacity
                style={[
                  styles.sendButton,
                  (!newMessage.trim() || sending) && styles.sendButtonDisabled
                ]}
                onPress={sendMessage}
                disabled={!newMessage.trim() || sending}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="send" size={20} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    );
  };

  // ===== POPUP MODAL =====
  const renderPopup = () => (
    <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
      <View style={styles.popupOverlay}>
        <View style={styles.popupCard}>
          <View
            style={[
              styles.popupIconCircle,
              { backgroundColor: popup?.type === 'info' ? '#E8F5E9' : '#FDECEA' },
            ]}
          >
            <Ionicons
              name={popup?.type === 'info' ? 'checkmark-circle' : 'alert-circle'}
              size={32}
              color={popup?.type === 'info' ? COLORS.accent : COLORS.danger}
            />
          </View>
          <Text style={styles.popupTitle}>{popup?.title}</Text>
          <Text style={styles.popupMessage}>{popup?.message}</Text>
          <TouchableOpacity style={styles.popupButton} onPress={() => setPopup(null)}>
            <Text style={styles.popupButtonText}>OK</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  // ===== MAIN RENDER =====
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading messages...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {stage === 'list' && renderConversationList()}
      {stage === 'members' && renderMemberSelection()}
      {stage === 'chat' && renderChat()}
      {renderPopup()}
      {/* Nav is hidden inside a chat so it can't cover the message box */}
      {stage !== 'chat' && <MemberBottomNav current="none" />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  stageContainer: {
    flex: 1,
  },
  stageDesktop: {
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },

  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 15,
    color: COLORS.muted,
  },

  // ----- Headers -----
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.header,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.headerBorder,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {
    width: 30,
    height: 30,
    resizeMode: 'contain',
    marginRight: 10,
  },
  headerTitle: {
  fontSize: 16,
  fontWeight: '600',
  color: COLORS.primary,
},
brandText: {
  fontSize: 18,
  fontWeight: 'bold',
  color: '#000',
},
brandGreen: {
  color: COLORS.accent,
},
backToGroup: {
  flexDirection: 'row',
  alignItems: 'center',
  backgroundColor: '#FFFFFF',
  paddingVertical: 6,
  paddingLeft: 6,
  paddingRight: 12,
  borderRadius: 16,
},
backToGroupText: {
  fontSize: 13,
  fontWeight: '600',
  color: COLORS.primary,
},
  newChatButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 4,
  },
  desktopTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  newChatDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  newChatDesktopText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    marginLeft: 6,
    fontSize: 14,
  },

  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.header,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.headerBorder,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  subHeaderDesktop: {
    backgroundColor: COLORS.card,
    borderBottomColor: COLORS.line,
    marginTop: 12,
    borderRadius: 12,
    borderBottomWidth: 0,
  },
  subHeaderTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  backButton: {
    padding: 6,
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
  headerInfo: {
    flex: 1,
  },
  headerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  headerStatus: {
    fontSize: 12,
    color: COLORS.primary,
    marginTop: 1,
  },

  // ----- Search -----
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    marginHorizontal: 12,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 22,
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: COLORS.text,
  },

  // ----- Lists -----
  listContent: {
    paddingTop: 4,
    paddingBottom: 110,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  conversationItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 14,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  conversationInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  conversationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  conversationName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
    flex: 1,
    marginRight: 8,
  },
  unreadName: {
    fontWeight: 'bold',
  },
  conversationTime: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  unreadTime: {
    color: COLORS.primary,
    fontWeight: '600',
  },
  conversationFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lastMessage: {
    flex: 1,
    fontSize: 13,
    color: COLORS.muted,
    marginRight: 8,
  },
  unreadMessage: {
    color: COLORS.text,
    fontWeight: '500',
  },
  unreadBadge: {
    backgroundColor: COLORS.accent,
    borderRadius: 11,
    minWidth: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: 'bold',
  },

  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 2,
  },
  memberEmail: {
    fontSize: 13,
    color: COLORS.muted,
  },

  // ----- Chat -----
  chatContainer: {
    flex: 1,
  },
  messagesList: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexGrow: 1,
  },
  chatEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  chatEmptyText: {
    fontSize: 14,
    color: COLORS.muted,
    textAlign: 'center',
  },
  dateContainer: {
    alignItems: 'center',
    marginVertical: 12,
  },
  dateText: {
    backgroundColor: COLORS.header,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 12,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    overflow: 'hidden',
  },
  messageContainer: {
    marginBottom: 8,
    maxWidth: '80%',
  },
  ownMessageContainer: {
    alignSelf: 'flex-end',
  },
  otherMessageContainer: {
    alignSelf: 'flex-start',
  },
  messageSender: {
    fontSize: 12,
    color: COLORS.muted,
    marginBottom: 2,
    marginLeft: 4,
  },
  messageBubble: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
    minWidth: 64,
  },
  ownMessageBubble: {
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 4,
  },
  otherMessageBubble: {
    backgroundColor: COLORS.card,
    borderBottomLeftRadius: 4,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 21,
  },
  ownMessageText: {
    color: '#FFFFFF',
  },
  otherMessageText: {
    color: COLORS.text,
  },
  messageFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 3,
  },
  messageTime: {
    fontSize: 10,
  },
  ownMessageTime: {
    color: '#C8E6C9',
  },
  otherMessageTime: {
    color: '#9CA3AF',
  },
  readStatus: {
    fontSize: 10,
    color: '#C8E6C9',
    marginLeft: 4,
  },
  readStatusRead: {
    color: '#81D4FA',
  },

  inputContainer: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#F1F5F1',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    color: COLORS.text,
    maxHeight: 100,
  },
  sendButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 22,
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: COLORS.accentSoft,
  },

  // ----- Empty states -----
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 32,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.header,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  emptySubtext: {
    fontSize: 14,
    color: COLORS.muted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 22,
    marginTop: 18,
    gap: 6,
  },
  emptyButtonText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },

  // ----- Popup modal -----
  popupOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  popupCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    alignItems: 'center',
  },
  popupIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  popupTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  popupMessage: {
    fontSize: 14,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 18,
  },
  popupButton: {
    alignSelf: 'stretch',
    backgroundColor: COLORS.accent,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  popupButtonText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
});