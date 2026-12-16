import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Image,
  RefreshControl,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import GroupAdminBottomNav from '../../components/GroupAdminBottomNav';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';

// ========== TYPES ==========
interface Member {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phoneNumber?: string;
  status: string;
}

interface Campaign {
  id: string;
  campaignName: string;
  description: string;
  targetAmount: number | null;
  raisedAmount: number;
  progress: number;
  startDate: string;
  endDate: string;
  status: string;
}

type PopupType = 'success' | 'error' | 'info';

const QUICK_AMOUNTS = [100, 500, 1000, 2000, 5000];

export default function RecordVolunteerPaymentScreen() {
  const params = useLocalSearchParams<{ campaignId?: string; campaignName?: string }>();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [groupId, setGroupId] = useState('');
  const [userId, setUserId] = useState('');

  // Campaign data
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [campaignId] = useState(params.campaignId || '');
  const [campaignName, setCampaignName] = useState(params.campaignName || '');

  // Members
  const [members, setMembers] = useState<Member[]>([]);
  const [filteredMembers, setFilteredMembers] = useState<Member[]>([]);

  // Form
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDescription, setPaymentDescription] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Popup modal (replaces Alert.alert / window.alert)
  const [popup, setPopup] = useState<{
    type: PopupType;
    title: string;
    message: string;
    onOk?: () => void;
  } | null>(null);

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    const type: PopupType =
      title === 'Success' ? 'success' : title === 'Error' ? 'error' : 'info';
    setPopup({ type, title, message, onOk });
  };

  const closePopup = () => {
    const cb = popup?.onOk;
    setPopup(null);
    if (cb) cb();
  };

  // Confirm modal
  const [confirmVisible, setConfirmVisible] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  // ========== DATA ==========
  const loadData = async () => {
    try {
      const id = await AsyncStorage.getItem('userId');
      let group = await AsyncStorage.getItem('userGroupId');

      setUserId(id || '');

      if (!group && id) {
        const groupsResponse = await fetch(`${BASE_URL}/groups/groupadmin/${id}`);
        if (groupsResponse.ok) {
          const groups = await groupsResponse.json();
          if (groups && groups.length > 0) {
            group = groups[0].id;
            await AsyncStorage.setItem('userGroupId', group as string);
          } else {
            showAlert('Error', 'No groups found for this admin.');
            return;
          }
        }
      }

      if (group) {
        setGroupId(group);
        await Promise.all([fetchCampaignDetails(), fetchMembers(group)]);
      } else {
        showAlert('Error', 'No group found. Please contact support.');
      }
    } catch (error) {
      console.error('Error loading data:', error);
      showAlert('Error', 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  };

  const fetchCampaignDetails = async () => {
    if (!campaignId) return;

    try {
      const response = await fetch(`${BASE_URL}/volunteer-campaigns/${campaignId}`);
      if (!response.ok) {
        console.error('Failed to fetch campaign:', response.status);
        return;
      }

      const data = await response.json();

      try {
        const contributionsResponse = await fetch(
          `${BASE_URL}/volunteer-contributions/campaign/${campaignId}`
        );
        if (contributionsResponse.ok) {
          const contributions = await contributionsResponse.json();
          const totalRaised = contributions.reduce(
            (sum: number, c: any) => sum + (c.amount || 0),
            0
          );
          data.raisedAmount = totalRaised;
          data.progress =
            data.targetAmount && data.targetAmount > 0
              ? (totalRaised / data.targetAmount) * 100
              : 0;
        }
      } catch (error) {
        console.error('Error fetching contributions:', error);
      }

      setCampaign(data);
      setCampaignName(data.campaignName);
    } catch (error) {
      console.error('Error fetching campaign:', error);
    }
  };

  const fetchMembers = async (gId: string) => {
    try {
      const response = await fetch(`${BASE_URL}/members/by-group/${gId}`);
      if (response.ok) {
        const data = await response.json();
        const activeMembers = data.filter((m: any) => m.status === 'Active');
        setMembers(activeMembers);
        setFilteredMembers(activeMembers);
      } else {
        showAlert('Error', 'Failed to load members.');
      }
    } catch (error) {
      console.error('Error fetching members:', error);
      showAlert('Error', 'Failed to load members.');
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    const currentGroupId = groupId || (await AsyncStorage.getItem('userGroupId')) || '';
    if (currentGroupId) {
      await Promise.all([fetchCampaignDetails(), fetchMembers(currentGroupId)]);
    }
    setRefreshing(false);
  };

  // ========== FORM ==========
  const handleSearchMembers = (query: string) => {
    setSearchQuery(query);
    if (query.trim() === '') {
      setFilteredMembers(members);
      return;
    }
    const q = query.toLowerCase();
    setFilteredMembers(
      members.filter(
        (m) =>
          `${m.firstName} ${m.lastName}`.toLowerCase().includes(q) ||
          m.email?.toLowerCase().includes(q) ||
          m.phoneNumber?.includes(query)
      )
    );
  };

  const selectMember = (member: Member) => {
    setSelectedMember(member);
    setSearchQuery('');
    setFilteredMembers(members);
  };

  const resetForm = () => {
    setSelectedMember(null);
    setPaymentAmount('');
    setPaymentDescription('');
    setSearchQuery('');
    setFilteredMembers(members);
  };

  const handleRecordPayment = () => {
    if (!selectedMember) {
      showAlert('Missing member', 'Please select a member first.');
      return;
    }
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) {
      showAlert('Invalid amount', 'Enter an amount greater than 0.');
      return;
    }
    if (!campaignId) {
      showAlert('Error', 'Campaign information is missing.');
      return;
    }
    setConfirmVisible(true);
  };

  const performPayment = async () => {
    if (!selectedMember) return;
    setSubmitting(true);

    try {
      const formData = new URLSearchParams();
      formData.append('campaignId', campaignId);
      formData.append('memberId', selectedMember.id);
      formData.append('amount', paymentAmount);
      if (paymentDescription.trim()) {
        formData.append('description', paymentDescription.trim());
      }

      const response = await fetch(
        `${BASE_URL}/volunteer-contributions/cash?${formData.toString()}`,
        {
          method: 'POST',
          headers: {
            userId: userId,
            groupId: groupId,
            tenantId: 'default',
          },
        }
      );

      let data: any = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (response.ok) {
        const name = `${selectedMember.firstName} ${selectedMember.lastName}`;
        showAlert(
          'Success',
          `KES ${parseFloat(paymentAmount).toLocaleString()} recorded for ${name}.`,
          () => {
            resetForm();
            fetchCampaignDetails();
          }
        );
      } else {
        const msg =
          typeof data === 'string'
            ? data
            : data?.message || data?.error || 'Failed to record payment.';
        showAlert('Error', msg);
      }
    } catch (error: any) {
      console.error('Error recording payment:', error);
      showAlert('Error', error.message || 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  // ========== UI HELPERS ==========
  const renderHeader = () =>
    !isDesktop ? (
      <View style={styles.headerContainer}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
          <Text style={styles.logoText}>
            MAN<Text style={{ color: '#4CAF50' }}>POWER</Text>
          </Text>
        </View>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backToHome}>← Back</Text>
        </TouchableOpacity>
      </View>
    ) : (
      <View style={styles.desktopBack}>
        <TouchableOpacity onPress={() => router.back()} style={styles.desktopBackBtn}>
          <Ionicons name="arrow-back" size={18} color="#1565C0" />
          <Text style={styles.desktopBackText}>Back</Text>
        </TouchableOpacity>
      </View>
    );

  const popupIcon = () => {
    if (popup?.type === 'success') return { name: 'checkmark-circle' as const, color: '#2E7D32', bg: '#E8F5E9' };
    if (popup?.type === 'error') return { name: 'alert-circle' as const, color: '#D32F2F', bg: '#FDECEA' };
    return { name: 'information-circle' as const, color: '#1565C0', bg: '#E3F2FD' };
  };

  const progressValue = Math.min(campaign?.progress || 0, 100);
  const amountNumber = parseFloat(paymentAmount);
  const canSubmit = !!selectedMember && !isNaN(amountNumber) && amountNumber > 0 && !submitting;

  // ========== LOADING ==========
  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        {renderHeader()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2E7D32" />
          <Text style={styles.loadingText}>Loading…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const icon = popupIcon();

  return (
    <SafeAreaView style={styles.safeArea}>
      {renderHeader()}

      <ScrollView
        contentContainerStyle={[styles.container, isDesktop && styles.containerDesktop]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Page title */}
        <View style={styles.titleBlock}>
          <Text style={styles.title}>Record cash payment</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {campaign?.campaignName || campaignName || 'Volunteer campaign'}
          </Text>
        </View>

        {/* Campaign summary */}
        {/* {campaign && (
          <View style={styles.summaryCard}>
            <View style={styles.summaryTop}>
              <View>
                <Text style={styles.summaryLabel}>Raised so far</Text>
                <Text style={styles.summaryAmount}>
                  KES {(campaign.raisedAmount || 0).toLocaleString()}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.summaryLabel}>Target</Text>
                <Text style={styles.summaryTarget}>
                  {campaign.targetAmount ? `KES ${campaign.targetAmount.toLocaleString()}` : 'No target'}
                </Text>
              </View>
            </View>

            {!!campaign.targetAmount && (
              <>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${progressValue}%`,
                        backgroundColor: progressValue >= 100 ? '#4CAF50' : '#2196F3',
                      },
                    ]}
                  />
                </View>
                <Text style={styles.progressText}>
                  {campaign.progress > 0 && campaign.progress < 1
                    ? '<1'
                    : Math.round(campaign.progress || 0)}
                  % of target
                </Text>
              </>
            )}
          </View>
        )} */}

        {/* Form */}
        <View style={styles.formCard}>
          {/* Member */}
          <Text style={styles.label}>Member</Text>

          {selectedMember ? (
            <View style={styles.selectedMember}>
              <View style={styles.avatarGreen}>
                <Text style={styles.avatarText}>
                  {selectedMember.firstName[0]}
                  {selectedMember.lastName[0]}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.memberName} numberOfLines={1}>
                  {selectedMember.firstName} {selectedMember.lastName}
                </Text>
                {!!(selectedMember.phoneNumber || selectedMember.email) && (
                  <Text style={styles.memberSub} numberOfLines={1}>
                    {selectedMember.phoneNumber || selectedMember.email}
                  </Text>
                )}
              </View>
              <TouchableOpacity
                style={styles.changeBtn}
                onPress={() => setSelectedMember(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.changeBtnText}>Change</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={18} color="#78909C" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search name, email or phone"
                  placeholderTextColor="#90A4AE"
                  value={searchQuery}
                  onChangeText={handleSearchMembers}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => handleSearchMembers('')}>
                    <Ionicons name="close-circle" size={18} color="#B0BEC5" />
                  </TouchableOpacity>
                )}
              </View>

              {searchQuery.length > 0 && filteredMembers.length > 0 && (
                <View style={styles.resultsBox}>
                  <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                    {filteredMembers.map((member, i) => (
                      <TouchableOpacity
                        key={member.id}
                        style={[styles.resultRow, i === filteredMembers.length - 1 && { borderBottomWidth: 0 }]}
                        onPress={() => selectMember(member)}
                      >
                        <View style={styles.avatarBlue}>
                          <Text style={styles.avatarTextSmall}>
                            {member.firstName[0]}
                            {member.lastName[0]}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.memberName} numberOfLines={1}>
                            {member.firstName} {member.lastName}
                          </Text>
                          {!!(member.phoneNumber || member.email) && (
                            <Text style={styles.memberSub} numberOfLines={1}>
                              {member.phoneNumber || member.email}
                            </Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {searchQuery.length > 0 && filteredMembers.length === 0 && (
                <Text style={styles.noResults}>No members match "{searchQuery}".</Text>
              )}
            </>
          )}

          {/* Amount */}
          <Text style={[styles.label, { marginTop: 16 }]}>Amount (KES)</Text>
          <TextInput
            style={styles.amountInput}
            placeholder="0"
            placeholderTextColor="#B0BEC5"
            value={paymentAmount}
            onChangeText={(t) => setPaymentAmount(t.replace(/[^0-9.]/g, ''))}
            keyboardType="numeric"
          />
          <View style={styles.chipRow}>
            {QUICK_AMOUNTS.map((a) => {
              const active = paymentAmount === String(a);
              return (
                <TouchableOpacity
                  key={a}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setPaymentAmount(String(a))}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {a.toLocaleString()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Note */}
          <Text style={[styles.label, { marginTop: 16 }]}>Note (optional)</Text>
          <TextInput
            style={styles.noteInput}
            placeholder="e.g. Cash received at Sunday meeting"
            placeholderTextColor="#90A4AE"
            value={paymentDescription}
            onChangeText={setPaymentDescription}
            multiline
            numberOfLines={2}
            textAlignVertical="top"
          />

          {/* Actions */}
          <TouchableOpacity
            style={[styles.submitButton, !canSubmit && styles.submitDisabled]}
            onPress={handleRecordPayment}
            disabled={!canSubmit}
            activeOpacity={0.85}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="cash-outline" size={20} color="#fff" />
                <Text style={styles.submitText}>
                  Record payment{!isNaN(amountNumber) && amountNumber > 0 ? ` · KES ${amountNumber.toLocaleString()}` : ''}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.resetLink} onPress={resetForm}>
            <Text style={styles.resetLinkText}>Clear form</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Confirm modal */}
      <Modal
        visible={confirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmVisible(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            <View style={[styles.modalIcon, { backgroundColor: '#E8F5E9' }]}>
              <Ionicons name="cash-outline" size={28} color="#2E7D32" />
            </View>
            <Text style={styles.modalTitle}>Confirm payment</Text>

            <View style={styles.confirmBox}>
              <View style={styles.confirmRow}>
                <Text style={styles.confirmLabel}>Member</Text>
                <Text style={styles.confirmValue} numberOfLines={1}>
                  {selectedMember ? `${selectedMember.firstName} ${selectedMember.lastName}` : ''}
                </Text>
              </View>
              <View style={styles.confirmRow}>
                <Text style={styles.confirmLabel}>Amount</Text>
                <Text style={[styles.confirmValue, { color: '#2E7D32' }]}>
                  KES {(isNaN(amountNumber) ? 0 : amountNumber).toLocaleString()}
                </Text>
              </View>
              <View style={[styles.confirmRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.confirmLabel}>Campaign</Text>
                <Text style={styles.confirmValue} numberOfLines={1}>
                  {campaignName}
                </Text>
              </View>
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnGhost]}
                onPress={() => setConfirmVisible(false)}
              >
                <Text style={styles.modalBtnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnPrimary]}
                onPress={() => {
                  setConfirmVisible(false);
                  performPayment();
                }}
              >
                <Text style={styles.modalBtnPrimaryText}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Result / message popup (replaces alerts) */}
      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={closePopup}>
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            <View style={[styles.modalIcon, { backgroundColor: icon.bg }]}>
              <Ionicons name={icon.name} size={30} color={icon.color} />
            </View>
            <Text style={styles.modalTitle}>{popup?.title}</Text>
            <Text style={styles.modalMessage}>{popup?.message}</Text>
            <TouchableOpacity
              style={[styles.modalBtn, styles.modalBtnPrimary, { alignSelf: 'stretch', flex: 0 }]}
              onPress={closePopup}
            >
              <Text style={styles.modalBtnPrimaryText}>OK</Text>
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

  // Header
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#BBDEFB',
    borderBottomWidth: 1,
    borderBottomColor: '#90CAF9',
  },
  logo: { width: 35, height: 35, resizeMode: 'contain', marginRight: 8 },
  logoText: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  backToHome: { color: '#1565C0', fontWeight: 'bold', fontSize: 14 },
  desktopBack: { paddingHorizontal: 16, paddingTop: 12 },
  desktopBackBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  desktopBackText: { color: '#1565C0', fontWeight: '600', fontSize: 14 },

  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, fontSize: 14, color: '#607D8B' },

  container: { padding: 16, paddingBottom: 110 },
  containerDesktop: { width: '100%' },

  titleBlock: { marginBottom: 12 },
  title: { fontSize: 22, fontWeight: 'bold', color: '#1565C0' },
  subtitle: { fontSize: 13, color: '#607D8B', marginTop: 2 },

  // Summary
  summaryCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8EC',
  },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  summaryLabel: { fontSize: 12, color: '#78909C', marginBottom: 2 },
  summaryAmount: { fontSize: 22, fontWeight: 'bold', color: '#2E7D32' },
  summaryTarget: { fontSize: 14, fontWeight: '600', color: '#37474F' },
  progressTrack: {
    height: 8,
    backgroundColor: '#E8ECEF',
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 12,
  },
  progressFill: { height: '100%', borderRadius: 4 },
  progressText: { fontSize: 12, color: '#78909C', marginTop: 6 },

  // Form
  formCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E3E8EC',
  },
  label: { fontSize: 13, fontWeight: '700', color: '#37474F', marginBottom: 8 },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F5F7F8',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E0E5E8',
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: '#263238' },

  resultsBox: {
    marginTop: 8,
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E0E5E8',
    overflow: 'hidden',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F3F5',
  },
  noResults: { fontSize: 13, color: '#78909C', marginTop: 10 },

  selectedMember: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F1F8E9',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C5E1A5',
    padding: 10,
  },
  avatarGreen: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#4CAF50',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBlue: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#2196F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  avatarTextSmall: { color: '#fff', fontWeight: 'bold', fontSize: 12 },
  memberName: { fontSize: 15, fontWeight: '600', color: '#263238' },
  memberSub: { fontSize: 12, color: '#78909C', marginTop: 1 },
  changeBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#C5E1A5',
  },
  changeBtnText: { fontSize: 12, fontWeight: '700', color: '#2E7D32' },

  amountInput: {
    backgroundColor: '#F5F7F8',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E0E5E8',
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontSize: 26,
    fontWeight: 'bold',
    color: '#263238',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#F1F3F4',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chipActive: { backgroundColor: '#E3F2FD', borderColor: '#90CAF9' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#546E7A' },
  chipTextActive: { color: '#1565C0' },

  noteInput: {
    backgroundColor: '#F5F7F8',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E0E5E8',
    padding: 12,
    minHeight: 64,
    fontSize: 14,
    color: '#263238',
  },

  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2E7D32',
    borderRadius: 12,
    paddingVertical: 15,
    marginTop: 20,
  },
  submitDisabled: { backgroundColor: '#A5D6A7' },
  submitText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  resetLink: { alignItems: 'center', paddingVertical: 12 },
  resetLinkText: { fontSize: 13, color: '#78909C', fontWeight: '600' },

  // Modals
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
  },
  modalIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#263238', marginBottom: 6, textAlign: 'center' },
  modalMessage: {
    fontSize: 14,
    color: '#546E7A',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 18,
  },
  confirmBox: {
    alignSelf: 'stretch',
    backgroundColor: '#F8FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEF1F3',
    marginTop: 8,
    marginBottom: 18,
    paddingHorizontal: 12,
  },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF1F3',
  },
  confirmLabel: { fontSize: 13, color: '#78909C' },
  confirmValue: { fontSize: 14, fontWeight: '700', color: '#263238', flexShrink: 1, textAlign: 'right' },
  modalButtons: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnGhost: { backgroundColor: '#F1F3F4' },
  modalBtnGhostText: { color: '#546E7A', fontWeight: '700', fontSize: 15 },
  modalBtnPrimary: { backgroundColor: '#2E7D32' },
  modalBtnPrimaryText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});