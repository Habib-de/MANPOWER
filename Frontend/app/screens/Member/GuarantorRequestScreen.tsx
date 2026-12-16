import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  Modal,
  Alert,
  ActivityIndicator,
  ScrollView,
  Platform,
  RefreshControl,
  useWindowDimensions, 
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MemberBottomNav from '../../components/MemberBottomNav';
import { LinearGradient } from 'expo-linear-gradient';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';

type PopupState = { title: string; message: string; onOk?: () => void } | null;

function AppPopup({ popup, onClose }: { popup: PopupState; onClose: () => void }) {
  if (!popup) return null;
  return (
    <View style={styles.popupOverlay}>
      <View style={styles.popupCard}>
        <Text style={styles.popupTitle}>{popup.title}</Text>
        <ScrollView style={styles.popupBody}>
          <Text style={styles.popupMessage}>{popup.message}</Text>
        </ScrollView>
        <TouchableOpacity style={styles.popupButton} onPress={onClose}>
          <Text style={styles.popupButtonText}>OK</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// Interfaces
interface Member {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
}

interface LoanRequest {
  id: string;
  amount: number;
  interestRate: number;
  reason: string;
  startDate: string;
  dueDate: string;
  status: string;
  outstandingBalance: number;
  guarantorAmount: number;
  guarantor?: Member;
  member: Member;
  group?: {
    id: string;
    groupName: string;
  };
  mlRiskLevel?: string;
  mlConfidenceScore?: number;
  isMlApproved?: boolean;
  repaymentMonths?: number;
}

type TabType = 'pending' | 'history';

export default function GuarantorRequestsScreen() {
  const { width } = useWindowDimensions();   // add
  const isDesktop = width >= 768; 
  const [popup, setPopup] = useState<PopupState>(null);
  const showAlert = (title: string, message: string, onOk?: () => void) =>
    setPopup({ title, message, onOk });
  const closePopup = () => {
    const cb = popup?.onOk;
    setPopup(null);
    cb?.();
  }; 
  const [pendingRequests, setPendingRequests] = useState<LoanRequest[]>([]);
  const [historyRequests, setHistoryRequests] = useState<LoanRequest[]>([]);
  const [activeTab, setActiveTab] = useState<TabType>('pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [memberName, setMemberName] = useState('');
  const [selectedLoan, setSelectedLoan] = useState<LoanRequest | null>(null);
  const [detailsModalVisible, setDetailsModalVisible] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Fetch loans where current member is a guarantor
  const fetchGuarantorRequests = useCallback(async () => {
    if (!memberId) return;

    try {
      console.log('🔍 Fetching guarantor requests for member:', memberId);
      
      // Only loans where I am the guarantor (the server checks this from the token)
      const loansRes = await fetch(`${BASE_URL}/loans/guaranteeing/me`);
      if (!loansRes.ok) {
        throw new Error('Failed to fetch loans');
      }
      
      const myGuarantees: LoanRequest[] = await loansRes.json();
      console.log('📋 Loans I guarantee:', myGuarantees.length);
      
      // Separate into pending and history
      const pending = myGuarantees.filter(loan => loan.status === 'PENDING_GUARANTOR');
      
      const history = myGuarantees.filter(loan => 
        ['PENDING_ADMIN_REVIEW', 'APPROVED', 'REJECTED', 'ACTIVE', 'PAID'].includes(loan.status)
      );
      
      console.log('📋 Pending guarantor requests:', pending.length);
      console.log('📋 History guarantor requests:', history.length);
      
      setPendingRequests(pending);
      setHistoryRequests(history);
      
    } catch (err) {
      console.error('Error fetching guarantor requests:', err);
      showAlert('Error', 'Failed to load guarantee requests');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [memberId]);

  useEffect(() => {
    const loadMemberData = async () => {
      const storedMemberId = await AsyncStorage.getItem('userId');
      const firstName = await AsyncStorage.getItem('userFirstName');
      const lastName = await AsyncStorage.getItem('userLastName');
      
      if (!storedMemberId) {
        router.replace('/(auth)');
        return;
      }
      
      setMemberId(storedMemberId);
      setMemberName(`${firstName || ''} ${lastName || ''}`.trim());
      fetchGuarantorRequests();
    };
    
    loadMemberData();
  }, [fetchGuarantorRequests]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchGuarantorRequests();
  };

  // Accept guarantee
  const acceptGuarantee = async (loanId: string) => {
    setProcessingId(loanId);
    
    try {
      const response = await fetch(`${BASE_URL}/loans/${loanId}/accept-guarantee`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guarantorId: memberId }),
      });
      
      if (response.ok) {
        showAlert(
          '✅ Guarantee Accepted!',
          'You have successfully accepted to guarantee this loan. The loan will now be processed for approval.',
          () => {
            fetchGuarantorRequests();
            setDetailsModalVisible(false);
          }
        );
      } else {
        const error = await response.text();
        showAlert('Error', `Failed to accept guarantee: ${error}`);
      }
    } catch (err) {
      console.error('Error accepting guarantee:', err);
      showAlert('Error', 'Network error. Please try again.');
    } finally {
      setProcessingId(null);
    }
  };

  // Decline guarantee
  const declineGuarantee = async (loanId: string) => {
    setProcessingId(loanId);
    
    try {
      const response = await fetch(`${BASE_URL}/loans/${loanId}/decline-guarantee`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guarantorId: memberId }),
      });
      
      if (response.ok) {
        showAlert(
          '❌ Guarantee Declined',
          'You have declined to guarantee this loan. The loan application will be cancelled.',
          () => {
            fetchGuarantorRequests();
            setDetailsModalVisible(false);
          }
        );
      } else {
        const error = await response.text();
        showAlert('Error', `Failed to decline guarantee: ${error}`);
      }
    } catch (err) {
      console.error('Error declining guarantee:', err);
      showAlert('Error', 'Network error. Please try again.');
    } finally {
      setProcessingId(null);
    }
  };

  const getRiskColor = (risk?: string) => {
    switch (risk?.toUpperCase()) {
      case 'VERY LOW': return '#4CAF50';
      case 'LOW': return '#8BC34A';
      case 'MEDIUM': return '#FFC107';
      case 'HIGH': return '#FF9800';
      case 'VERY HIGH': return '#F44336';
      default: return '#666';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'APPROVED': return '#4CAF50';
      case 'ACTIVE': return '#2196F3';
      case 'REJECTED': return '#F44336';
      case 'PAID': return '#1B5E20';
      case 'PENDING_ADMIN_REVIEW': return '#3B82F6';
      default: return '#666';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'APPROVED': return '✅';
      case 'ACTIVE': return '🔄';
      case 'REJECTED': return '❌';
      case 'PAID': return '💰';
      case 'PENDING_ADMIN_REVIEW': return '👀';
      default: return '📋';
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-KE');
  };

  const popupEl = <AppPopup popup={popup} onClose={closePopup} />;
  const pendingGuaranteeTotal = pendingRequests.reduce((sum, l) => sum + (l.guarantorAmount || 0), 0);

    const renderRequestCard = ({ item }: { item: LoanRequest }) => (
    <TouchableOpacity
      style={styles.requestCard}
      onPress={() => {
        setSelectedLoan(item);
        setDetailsModalVisible(true);
      }}
    >
      <View style={styles.compactTop}>
        <View style={styles.borrowerInfo}>
          <Text style={styles.borrowerName} numberOfLines={1}>
            {item.member?.firstName} {item.member?.lastName}
          </Text>
          <Text style={styles.compactDate}>Requested {formatDate(item.startDate)}</Text>
        </View>

        {item.isMlApproved && (
          <View style={styles.mlBadge}>
            <Text style={styles.mlBadgeText}>🤖 AI</Text>
          </View>
        )}

        {activeTab === 'history' && (
          <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) + '20', marginLeft: 6 }]}>
            <Text style={[styles.statusText, { color: getStatusColor(item.status) }]}>
              {getStatusIcon(item.status)} {item.status.replace(/_/g, ' ')}
            </Text>
          </View>
        )}

        <Text style={styles.chevron}>›</Text>
      </View>

      <View style={styles.compactAmounts}>
        <View style={styles.amountCol}>
          <Text style={styles.amountLabel}>Loan</Text>
          <Text style={styles.amountValue}>KES {item.amount.toLocaleString('en-KE')}</Text>
        </View>
        <View style={styles.amountDivider} />
        <View style={styles.amountCol}>
          <Text style={styles.amountLabel}>Your guarantee</Text>
          <Text style={[styles.amountValue, { color: '#2E7D32' }]}>
            KES {item.guarantorAmount?.toLocaleString('en-KE') || 'N/A'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyIcon}></Text>
      <Text style={styles.emptyTitle}>
        {activeTab === 'pending' ? 'No Pending Requests' : 'No History'}
      </Text>
      <Text style={styles.emptyText}>
        {activeTab === 'pending' 
          ? 'You don\'t have any guarantee requests at the moment. When someone adds you as a guarantor, you\'ll see it here.'
          : 'You haven\'t accepted or declined any guarantee requests yet.'}
      </Text>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#388E3C" />
        <Text style={styles.loadingText}>Loading guarantee requests...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
            {/* Header: phone only */}
      {!isDesktop && (
        <View style={styles.header}>
          <View style={styles.logoContainer}>
            <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
            <Text style={styles.brandText}>
              <Text style={styles.brandMan}>MAN</Text>
              <Text style={styles.brandPower}>POWER</Text>
            </Text>
          </View>
          <View style={styles.headerButtons}>
            <TouchableOpacity style={styles.dashboardButton} onPress={() => router.back()}>
              <Text style={styles.dashboardButtonText}>← Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      

      <ScrollView
        style={styles.scrollContainer}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#388E3C']} />
        }
      >
        <View style={styles.contentContainer}>
                   {/* Top strip */}
          <LinearGradient
            colors={['#DDF0DF', '#E3F2FD']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.overviewStrip}
          >
            <View style={styles.stripLeft}>
              <Text style={styles.stripTitle}>Guarantee Requests</Text>
              <Text style={styles.stripSub} numberOfLines={2}>
                Welcome, {memberName} · you repay the guaranteed amount if the borrower defaults
              </Text>
            </View>
          </LinearGradient>

          {/* Stats card */}
          <View style={styles.statsCard}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Pending</Text>
              <Text style={styles.statValue}>{pendingRequests.length}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Pending guarantee</Text>
              <Text style={[styles.statValue, { color: '#2E7D32' }]}>
                KES {pendingGuaranteeTotal.toLocaleString('en-KE')}
              </Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>History</Text>
              <Text style={styles.statValue}>{historyRequests.length}</Text>
            </View>
          </View>

          {/* Tabs */}
          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tabChip, activeTab === 'pending' && styles.tabChipActive]}
              onPress={() => setActiveTab('pending')}
            >
              <Text style={[styles.tabChipText, activeTab === 'pending' && styles.tabChipTextActive]}>
                Pending ({pendingRequests.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabChip, activeTab === 'history' && styles.tabChipActive]}
              onPress={() => setActiveTab('history')}
            >
              <Text style={[styles.tabChipText, activeTab === 'history' && styles.tabChipTextActive]}>
                History ({historyRequests.length})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Requests List */}
          {activeTab === 'pending' && pendingRequests.length > 0 && (
            <FlatList
              data={pendingRequests}
              keyExtractor={(item) => item.id}
              renderItem={renderRequestCard}
              scrollEnabled={false}
              contentContainerStyle={styles.listContainer}
            />
          )}

          {activeTab === 'history' && historyRequests.length > 0 && (
            <FlatList
              data={historyRequests}
              keyExtractor={(item) => item.id}
              renderItem={renderRequestCard}
              scrollEnabled={false}
              contentContainerStyle={styles.listContainer}
            />
          )}

          {(activeTab === 'pending' && pendingRequests.length === 0) || 
           (activeTab === 'history' && historyRequests.length === 0) ? (
            renderEmptyState()
          ) : null}

          {/* Info Card */}
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>ℹ️ About Being a Guarantor</Text>
            <Text style={styles.infoText}>
              • You are only responsible if the borrower defaults{'\n'}
              • Your guarantee helps the borrower get loan approval{'\n'}
              • You can only guarantee up to your available capacity{'\n'}
              • Review the loan details carefully before accepting
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Loan Details Modal */}
      <Modal visible={detailsModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>📋 Loan Details</Text>
              <TouchableOpacity onPress={() => setDetailsModalVisible(false)} style={styles.closeXButton}>
                <Text style={styles.closeXText}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedLoan && (
              <ScrollView style={styles.modalScrollView}>
                {/* Borrower Info */}
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>Borrower Information</Text>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Name:</Text>
                    <Text style={styles.infoValue}>
                      {selectedLoan.member?.firstName} {selectedLoan.member?.lastName}
                    </Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Email:</Text>
                    <Text style={styles.infoValue}>{selectedLoan.member?.email}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Phone:</Text>
                    <Text style={styles.infoValue}>{selectedLoan.member?.phoneNumber || 'N/A'}</Text>
                  </View>
                </View>

                {/* Loan Details */}
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>Loan Information</Text>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Loan Amount:</Text>
                    <Text style={styles.infoValue}>KES {selectedLoan.amount.toLocaleString('en-KE')}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Your Guarantee:</Text>
                    <Text style={[styles.infoValue, styles.highlightValue]}>
                      KES {selectedLoan.guarantorAmount?.toLocaleString('en-KE')}
                    </Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Interest Rate:</Text>
                    <Text style={styles.infoValue}>{selectedLoan.interestRate}%</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Repayment Term:</Text>
                    <Text style={styles.infoValue}>{selectedLoan.repaymentMonths || 12} months</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Start Date:</Text>
                    <Text style={styles.infoValue}>{formatDate(selectedLoan.startDate)}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Due Date:</Text>
                    <Text style={styles.infoValue}>{formatDate(selectedLoan.dueDate)}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Reason:</Text>
                    <Text style={styles.infoValue}>{selectedLoan.reason}</Text>
                  </View>
                  {activeTab === 'history' && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Loan Status:</Text>
                      <Text style={[styles.infoValue, { color: getStatusColor(selectedLoan.status), fontWeight: 'bold' }]}>
                        {getStatusIcon(selectedLoan.status)} {selectedLoan.status}
                      </Text>
                    </View>
                  )}
                </View>

                {/* AI Assessment (if ML-approved) */}
                {selectedLoan.isMlApproved && (
                  <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>AI Risk Assessment</Text>
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Risk Level:</Text>
                      <Text style={[styles.riskBadgeLarge, { backgroundColor: getRiskColor(selectedLoan.mlRiskLevel) + '20', color: getRiskColor(selectedLoan.mlRiskLevel) }]}>
                        {selectedLoan.mlRiskLevel}
                      </Text>
                    </View>
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Confidence Score:</Text>
                      <Text style={styles.infoValue}>
                        {selectedLoan.mlConfidenceScore ? `${(selectedLoan.mlConfidenceScore * 100).toFixed(0)}%` : 'N/A'}
                      </Text>
                    </View>
                  </View>
                )}

                {/* Warning Section - Only show for pending requests */}
                {activeTab === 'pending' && (
                  <View style={styles.warningCard}>
                    <Text style={styles.warningTitle}>⚠️ Important</Text>
                    <Text style={styles.warningText}>
                      By accepting this guarantee, you agree to repay the guaranteed amount (KES {selectedLoan.guarantorAmount?.toLocaleString('en-KE')}) 
                      if the borrower fails to repay their loan. This will affect your guarantor capacity for future guarantees.
                    </Text>
                  </View>
                )}

                {/* Action Buttons - Only show for pending requests */}
                {activeTab === 'pending' && (
                  <View style={styles.actionButtonsRow}>
                    <TouchableOpacity
                      style={[styles.actionButton, styles.declineButton]}
                      onPress={() => declineGuarantee(selectedLoan.id)}
                      disabled={processingId === selectedLoan.id}
                    >
                      {processingId === selectedLoan.id ? (
                        <ActivityIndicator size="small" color="#F44336" />
                      ) : (
                        <Text style={styles.declineButtonText}>Decline</Text>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.actionButton, styles.acceptButton]}
                      onPress={() => acceptGuarantee(selectedLoan.id)}
                      disabled={processingId === selectedLoan.id}
                    >
                      {processingId === selectedLoan.id ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.acceptButtonText}>Accept</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            )}
          </View>
          {detailsModalVisible && popupEl}
        </View>
      </Modal>

      {!detailsModalVisible && popupEl}
      <MemberBottomNav current="none" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#E8F5E9' },
  scrollContainer: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#E8F5E9' },
  loadingText: { marginTop: 10, fontSize: 16, color: '#388E3C' },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#C8E6C9',
    paddingHorizontal: 20,
    paddingVertical: 15,
  },
  logoContainer: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 30, height: 30, resizeMode: 'contain', marginRight: 8 },
  brandText: { fontSize: 20, fontWeight: 'bold' },
  brandMan: { color: '#000000' },
  brandPower: { color: '#1B5E20' },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dashboardButton: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 5 },
  dashboardButtonText: { color: '#388E3C', fontWeight: 'bold' },

  // Tab Bar Styles
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 8,
    marginHorizontal: 4,
  },
  activeTab: {
    backgroundColor: '#388E3C',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  activeTabText: {
    color: '#FFFFFF',
  },

  contentContainer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },

  overviewStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, marginBottom: 8 },
  stripLeft: { flex: 1, minWidth: 0 },
  stripTitle: { fontSize: 20, fontWeight: 'bold', color: '#1B3A2A' },
  stripSub: { fontSize: 12, color: '#5A6B63', marginTop: 2 },

  statsCard: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#FFFFFF', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 8, marginBottom: 10 },
  statCol: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statDivider: { width: 1, alignSelf: 'stretch', backgroundColor: '#ECEFF1' },
  statLabel: { fontSize: 12, color: '#6B7280', marginBottom: 2, textAlign: 'center' },
  statValue: { fontSize: 15, fontWeight: 'bold', color: '#1F2937', textAlign: 'center' },

  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tabChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#E0E0E0' },
  tabChipActive: { backgroundColor: '#388E3C' },
  tabChipText: { fontSize: 12, fontWeight: 'bold', color: '#555' },
  tabChipTextActive: { color: '#FFFFFF' },

  popupOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24, zIndex: 2000 },
  popupCard: { backgroundColor: '#fff', borderRadius: 12, padding: 18, width: '100%', maxWidth: 420 },
  popupTitle: { fontSize: 17, fontWeight: 'bold', color: '#1B5E20', marginBottom: 8 },
  popupBody: { maxHeight: 260, marginBottom: 14 },
  popupMessage: { fontSize: 14, color: '#444', lineHeight: 20 },
  popupButton: { backgroundColor: '#388E3C', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  memberCard: {
    backgroundColor: '#2196F3',
    marginBottom: 20,
    padding: 16,
    borderRadius: 12,
  },
  memberName: { fontSize: 18, fontWeight: 'bold', color: '#FFFFFF', marginBottom: 8 },
  memberInfo: { fontSize: 13, color: '#E3F2FD', lineHeight: 18 },

  listContainer: { paddingBottom: 8 },

  compactTop: { flexDirection: 'row', alignItems: 'center' },
  compactDate: { fontSize: 11, color: '#9CA3AF', marginTop: 1 },
  chevron: { fontSize: 22, color: '#9CA3AF', marginLeft: 8, lineHeight: 24 },
  compactAmounts: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F6FAF6', borderRadius: 10, paddingVertical: 8, marginTop: 8 },
  amountCol: { flex: 1, alignItems: 'center' },
  amountDivider: { width: 1, alignSelf: 'stretch', backgroundColor: '#E3EBE3' },
  amountLabel: { fontSize: 11, color: '#6B7280' },
  amountValue: { fontSize: 14, fontWeight: 'bold', color: '#1F2937', marginTop: 1 },

  requestCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  borrowerInfo: { flex: 1 },
  borrowerName: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  borrowerEmail: { fontSize: 12, color: '#666', marginTop: 2 },
  mlBadge: { backgroundColor: '#E3F2FD', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  mlBadgeText: { fontSize: 10, fontWeight: 'bold', color: '#1976D2' },

  cardDetails: { marginBottom: 12 },
  detailRow: { flexDirection: 'row', marginBottom: 8, flexWrap: 'wrap' },
  detailLabel: { width: '40%', fontSize: 13, color: '#666' },
  detailValue: { width: '60%', fontSize: 13, color: '#333', fontWeight: '500' },
  guaranteeAmount: { color: '#4CAF50', fontWeight: 'bold' },
  riskBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, fontSize: 11, fontWeight: 'bold' },

  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E0E0E0' },
  requestDate: { fontSize: 11, color: '#999' },
  viewButton: { paddingHorizontal: 12, paddingVertical: 6 },
  viewButtonText: { color: '#2196F3', fontSize: 12, fontWeight: 'bold' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusText: { fontSize: 11, fontWeight: 'bold' },

  emptyContainer: { alignItems: 'center', padding: 40 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginBottom: 8 },
  emptyText: { fontSize: 14, color: '#666', textAlign: 'center', lineHeight: 20 },

  infoCard: {
    backgroundColor: '#E3F2FD',
    marginTop: 20,
    padding: 15,
    borderRadius: 8,
  },
  infoTitle: { fontSize: 16, fontWeight: 'bold', color: '#1976D2', marginBottom: 8 },
  infoText: { fontSize: 13, color: '#424242', lineHeight: 20 },

  // Modal Styles
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  modalCard: { backgroundColor: '#fff', borderRadius: 10, width: '90%', maxHeight: '90%', padding: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', flex: 1, textAlign: 'center' },
  closeXButton: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#f0f0f0', justifyContent: 'center', alignItems: 'center' },
  closeXText: { fontSize: 18, fontWeight: 'bold', color: '#666' },
  modalScrollView: { maxHeight: '90%' },

  sectionCard: { backgroundColor: '#f8f9fa', padding: 15, borderRadius: 8, marginBottom: 12 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 10, borderLeftWidth: 4, borderLeftColor: '#2196F3', paddingLeft: 10 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  infoLabel: { fontSize: 14, color: '#666', fontWeight: '500' },
  infoValue: { fontSize: 14, color: '#333' },
  highlightValue: { color: '#4CAF50', fontWeight: 'bold', fontSize: 16 },

  riskBadgeLarge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 16, fontSize: 13, fontWeight: 'bold' },

  warningCard: { backgroundColor: '#FFF3E0', padding: 15, borderRadius: 8, marginBottom: 16 },
  warningTitle: { fontSize: 16, fontWeight: 'bold', color: '#E65100', marginBottom: 8 },
  warningText: { fontSize: 13, color: '#666', lineHeight: 18 },

  actionButtonsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 8, marginBottom: 8 },
  actionButton: { flex: 1, paddingVertical: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  acceptButton: { backgroundColor: '#4CAF50' },
  acceptButtonText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 16 },
  declineButton: { backgroundColor: '#FFEBEE', borderWidth: 1, borderColor: '#F44336' },
  declineButtonText: { color: '#F44336', fontWeight: 'bold', fontSize: 16 },
});