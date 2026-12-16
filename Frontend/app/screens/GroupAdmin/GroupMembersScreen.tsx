// GroupMembersScreen.tsx
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TextInput,
  TouchableOpacity,
  Linking,
  Alert,
  Image,
  ActivityIndicator,
  useWindowDimensions,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import GroupAdminBottomNav from '../../components/GroupAdminBottomNav';

import { API_BASE_URL } from '../../../utils/config';

function GroupMembersScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions(); // 👈 Add this
   const isDesktop = width >= 768;  
  const [members, setMembers] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive' | 'Terminated'>('All');
  const [loading, setLoading] = useState(true);
    const [popup, setPopup] = useState<{
    title: string;
    message: string;
    confirmText?: string;
    onConfirm?: () => void;
  } | null>(null);

  const showAlert = (title: string, message: string) => setPopup({ title, message });

  useEffect(() => {
    const fetchMembersWithContributions = async () => {
      try {
        const groupAdminId = await AsyncStorage.getItem('userId');
        if (!groupAdminId) throw new Error('Group Admin ID not found');

        const response = await fetch(`${API_BASE_URL}/groups/groupadmin/${groupAdminId}`);
        const groups = await response.json();

        const allMembers: any[] = [];

        for (const group of groups) {
          const groupMembers = group.members || [];

          for (const member of groupMembers) {
            try {
              const contribRes = await fetch(`${API_BASE_URL}/contributions/member/${member.id}`);
              const contributions = contribRes.ok ? await contribRes.json() : [];

              allMembers.push({
                ...member,
                group,
                contributions,
              });
            } catch {
              allMembers.push({
                ...member,
                group,
                contributions: [],
              });
            }
          }
        }

        setMembers(allMembers);
      } catch (err) {
        showAlert('Error', 'Failed to fetch members or contributions.');
      } finally {
        setLoading(false);
      }
    };

    fetchMembersWithContributions();
  }, []);

  const filteredMembers = members.filter((member) => {
    const matchesSearch =
      member.firstName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      member.lastName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      member.email?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'All' || member.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleCall = (phone: string) => Linking.openURL(`tel:${phone}`);
  const handleEmail = (email: string) => Linking.openURL(`mailto:${email}`);

  const handleToggleStatus = (member: any) => {
    const newStatus = member.status === 'Active' ? 'Inactive' : 'Active';
    setPopup({
      title: `${newStatus === 'Inactive' ? 'Deactivate' : 'Activate'} member`,
      message: `Make ${member.firstName} ${member.lastName} ${newStatus}?`,
      confirmText: newStatus === 'Inactive' ? 'Deactivate' : 'Activate',
      onConfirm: () => {
        setPopup(null);
        updateStatus(member);
      },
    });
  };

  const updateStatus = async (member: any) => {
    const newStatus = member.status === 'Active' ? 'Inactive' : 'Active';

    const payload = {
      id: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      email: member.email,
      phoneNumber: member.phoneNumber,
      password: member.password?.length >= 8 ? member.password : 'changeme123', // ensure valid default
      status: newStatus,
      role: member.role,
      joinDate: member.joinDate || new Date().toISOString().split('T')[0],
      createdBy: member.createdBy || member.email || 'system',
      modifiedBy: member.modifiedBy || member.email || 'system',
      createdOn: member.createdOn || new Date().toISOString(),
      modifiedOn: new Date().toISOString(),
      mansoftTenantId: member.mansoftTenantId || 'tenant-001',
      groupId: member.group?.id || '',
      groupName: member.group?.groupName || '',
    };

    try {
      const response = await fetch(`${API_BASE_URL}/members/${member.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) throw new Error('Failed to update member');

      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, status: newStatus } : m))
      );

      showAlert('Success', `Member is now ${newStatus}`);
    } catch (err) {
      showAlert('Error', 'Status update failed. Please try again.');
    }
  };

    const renderMember = ({ item }: { item: any }) => {
    // Desktop layout (Table Row)
    if (width >= 768) {
      return (
        <View style={styles.tableRow}>
          <Text style={[styles.tableCell, { flex: 2, fontWeight: 'bold' }]}>
            {item.firstName} {item.lastName}
          </Text>
          <Text style={[styles.tableCell, { flex: 2.5 }]}>{item.email}</Text>
          <Text style={[styles.tableCell, { flex: 1.5 }]}>{item.phoneNumber}</Text>
          <Text style={[styles.tableCell, { flex: 1, color: item.status === 'Active' ? '#4CAF50' : '#F44336', fontWeight: 'bold' }]}>
            {item.status}
          </Text>
          <Text style={[styles.tableCell, { flex: 1 }]}>{item.role}</Text>
          <View style={{ flex: 1.5, flexDirection: 'row', gap: 4, justifyContent: 'center' }}>
             <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#E3F2FD' }]} onPress={() => handleCall(item.phoneNumber)}>
               <Ionicons name="call-outline" size={16} color="#1565C0" />
             </TouchableOpacity>
             <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#E8F5E9' }]} onPress={() => handleEmail(item.email)}>
               <Ionicons name="mail-outline" size={16} color="#4CAF50" />
             </TouchableOpacity>
             <TouchableOpacity 
               style={[styles.actionBtn, { backgroundColor: item.status === 'Active' ? '#FFEBEE' : '#E3F2FD' }]} 
               onPress={() => handleToggleStatus(item)}
             >
               <Ionicons name={item.status === 'Active' ? "close-circle-outline" : "checkmark-circle-outline"} size={16} color={item.status === 'Active' ? '#F44336' : '#1976D2'} />
             </TouchableOpacity>
          </View>
        </View>
      );
    }

    // Mobile layout (Card)
    return (
      <View style={styles.memberCard}>
        <Text style={styles.memberName}>{item.firstName} {item.lastName}</Text>
        
        {/* Email & Phone on same line */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 12 }}>
          <Text style={styles.memberDetail} numberOfLines={1}>📧 {item.email}</Text>
          <Text style={styles.memberDetail}>📞 {item.phoneNumber}</Text>
        </View>

        {/* Status & Role on same line */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 12 }}>
          <Text style={[styles.memberDetail, { color: item.status === 'Active' ? '#4CAF50' : '#F44336', fontWeight: 'bold' }]}>
            🟢 {item.status}
          </Text>
          <Text style={styles.memberDetail}>🧑 {item.role}</Text>
        </View>

        {/* Buttons all on one line */}
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.button, { backgroundColor: '#1976D2', flex: 1 }]} onPress={() => handleCall(item.phoneNumber)}>
            <Text style={styles.buttonText}>📲 Call</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.button, { backgroundColor: '#4CAF50', flex: 1 }]} onPress={() => handleEmail(item.email)}>
            <Text style={styles.buttonText}>✉️ Email</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, { backgroundColor: item.status === 'Active' ? '#F44336' : '#1976D2', flex: 1 }]}
            onPress={() => handleToggleStatus(item)}
          >
            <Text style={styles.buttonText}>
              {item.status === 'Active' ? 'Deactivate' : 'Activate'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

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
          <TouchableOpacity onPress={() => router.replace('/(groupadmin)/dashboard')}>
            <Text style={styles.backToHome}>← Home</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.container}>
        <Text style={styles.title}>Group Members</Text>

        <TextInput
          style={styles.searchInput}
          placeholder="Search by name or email"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />

        <View style={styles.filterRow}>
          {(['All', 'Active', 'Inactive', 'Terminated'] as const).map((status) => (
            <TouchableOpacity
              key={status}
              style={[styles.filterButton, statusFilter === status && styles.activeFilterButton]}
              onPress={() => setStatusFilter(status)}
            >
              <Text style={[styles.filterText, statusFilter === status && styles.activeFilterText]}>
                {status}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

                {width >= 768 && !loading && (
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Name</Text>
            <Text style={[styles.tableHeaderCell, { flex: 2.5 }]}>Email</Text>
            <Text style={[styles.tableHeaderCell, { flex: 1.5 }]}>Phone</Text>
            <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Status</Text>
            <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Role</Text>
            <Text style={[styles.tableHeaderCell, { flex: 1.5 }]}>Actions</Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator size="large" color="#1565C0" style={{ marginTop: 20 }} />
        ) : (
          <FlatList
            data={filteredMembers}
            keyExtractor={(item) => item.id}
            renderItem={renderMember}
            ListEmptyComponent={<Text style={styles.noResults}>No matching members found.</Text>}
          />
        )}
      </View>

            <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{popup?.title}</Text>
            <Text style={styles.popupMessage}>{popup?.message}</Text>
            <View style={styles.popupButtons}>
              {popup?.onConfirm && (
                <TouchableOpacity style={[styles.popupBtn, styles.popupCancel]} onPress={() => setPopup(null)}>
                  <Text style={styles.popupCancelText}>Cancel</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.popupBtn}
                onPress={popup?.onConfirm ?? (() => setPopup(null))}
              >
                <Text style={styles.popupOkText}>{popup?.confirmText ?? (popup?.onConfirm ? 'Confirm' : 'OK')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <GroupAdminBottomNav current="group-members" />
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
    paddingVertical: 10,
    backgroundColor: '#BBDEFB',
    borderBottomWidth: 1,
    borderBottomColor: '#90CAF9',
  },
  logo: { width: 35, height: 35, resizeMode: 'contain', marginRight: 8 },
  logoText: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  backToHome: { color: '#1565C0', fontWeight: 'bold', fontSize: 14 },
  container: { flex: 1, padding: 16 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1565C0', marginBottom: 10 },
  searchInput: {
    backgroundColor: '#fff',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
    borderColor: '#ccc',
    borderWidth: 1,
    marginBottom: 10,
  },
  filterRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 16 },
  filterButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#CFD8DC',
  },
  activeFilterButton: { backgroundColor: '#1976D2' },
  filterText: { fontSize: 13, color: '#555' },
  activeFilterText: { color: '#fff', fontWeight: '600' },
  memberCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 14,
    elevation: 3,
  },
  memberName: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  memberDetail: { fontSize: 14, color: '#555', marginTop: 4 },
    actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 12,
    gap: 8,
  },
  button: {
    backgroundColor: '#4CAF50',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  buttonText: { color: '#fff', fontSize: 13, fontWeight: 'bold' },
  noResults: { textAlign: 'center', fontSize: 16, color: '#999', marginTop: 20 },

    // Table Styles (Desktop)
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#1565C0',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  tableHeaderCell: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13,
    textAlign: 'center',
  },
  tableRow: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginBottom: 8,
    alignItems: 'center',
    elevation: 1,
  },
  tableCell: {
    fontSize: 13,
    color: '#333',
    textAlign: 'center',
  },
  actionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
    popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popupCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 13, color: '#333333', textAlign: 'center', marginBottom: 16 },
  popupButtons: { flexDirection: 'row', gap: 10 },
  popupBtn: { flex: 1, backgroundColor: '#1976D2', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupCancel: { backgroundColor: '#EEEEEE' },
  popupOkText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  popupCancelText: { color: '#000000', fontWeight: 'bold', fontSize: 13 },
});

export default GroupMembersScreen;
