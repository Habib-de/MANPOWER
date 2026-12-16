import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Alert,
  Modal,
  Image,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MemberBottomNav from '../../components/MemberBottomNav';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';



// Interfaces
interface DividendDeclaration {
  id: string;
  financialYear: string;
  percentageRate: number;
  declaredDate: string;
  status: string;
}

interface MemberDividend {
  id: string;
  sharesAmount: number;
  dividendAmount: number;
  paymentStatus: string;
  paymentReference?: string;
  paymentDate?: string;
  declaration?: {
    financialYear: string;
    percentageRate: number;
  };
}

interface Group {
  id: string;
  groupName: string;
}

export default function DividendsScreen() {
  const { width } = useWindowDimensions();   // add
  const isDesktop = width >= 768;   
  const [memberId, setMemberId] = useState<string | null>(null);
  const [memberName, setMemberName] = useState('');
  const [groupName, setGroupName] = useState('');
  const [totalShares, setTotalShares] = useState(0);
  const [yearShares, setYearShares] = useState(0);
  const [currentDeclaration, setCurrentDeclaration] = useState<DividendDeclaration | null>(null);
  const [availableDividends, setAvailableDividends] = useState<MemberDividend[]>([]);
  const [paidDividends, setPaidDividends] = useState<MemberDividend[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [totalDividendsEarned, setTotalDividendsEarned] = useState(0);
    const [popup, setPopup] = useState<{ title: string; message: string; onConfirm?: () => void } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const showAlert = (title: string, message: string) => setPopup({ title, message });

  const fetchGroupName = async (groupId: string) => {
    try {
      const response = await fetch(`${BASE_URL}/groups/${groupId}`);
      if (response.ok) {
        const group: Group = await response.json();
        setGroupName(group.groupName);
      }
    } catch (error) {
      console.error('Error fetching group name:', error);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const storedMemberId = await AsyncStorage.getItem('userId');
    const storedGroupId = await AsyncStorage.getItem('userGroupId');
    const firstName = await AsyncStorage.getItem('userFirstName');
    const lastName = await AsyncStorage.getItem('userLastName');
    
    console.log('🔍 Debug - storedMemberId:', storedMemberId);
    console.log('🔍 Debug - storedGroupId:', storedGroupId);
    
    if (!storedMemberId) {
      router.replace('/(auth)');
      return;
    }
    
    setMemberId(storedMemberId);
    setMemberName(`${firstName || ''} ${lastName || ''}`.trim());
    
    // ✅ Use storedGroupId directly from AsyncStorage (same as GroupAdmin)
    if (storedGroupId && storedGroupId !== 'null' && storedGroupId !== 'undefined') {
      await fetchGroupName(storedGroupId);
      await fetchDividendsData(storedMemberId, storedGroupId);
    } else {
      console.warn('⚠️ No groupId found in AsyncStorage');
      showAlert('Error', 'Group information not found. Please logout and login again.');
      setLoading(false);
    }
  };

  const fetchDividendsData = async (currentMemberId: string, userGroupId: string) => {
    setLoading(true);
    try {
      console.log('🔍 Using stored groupId:', userGroupId);
      
      // ✅ Get current declaration for this group
      const declarationRes = await fetch(`${BASE_URL}/dividends/declarations/current?groupId=${userGroupId}`);
      if (declarationRes.ok) {
        const declaration = await declarationRes.json();
        setCurrentDeclaration(declaration);
      }

      // ✅ Get member dividends for this group
      const dividendsRes = await fetch(`${BASE_URL}/dividends/member/${currentMemberId}?groupId=${userGroupId}`);
      if (dividendsRes.ok) {
        const allDividends: MemberDividend[] = await dividendsRes.json();
        
        const pending = allDividends.filter(d => d.paymentStatus === 'PENDING' || d.paymentStatus === 'PROCESSING');
        const paid = allDividends.filter(d => d.paymentStatus === 'PAID');
        
        if (pending.length > 0) {
          setYearShares(pending[0].sharesAmount);
        } else if (paid.length > 0) {
          setYearShares(paid[0].sharesAmount);
        } else {
          setYearShares(0);
        }
        
        setAvailableDividends(pending);
        setPaidDividends(paid);
        
        const total = paid.reduce((sum, d) => sum + d.dividendAmount, 0);
        setTotalDividendsEarned(total);
      }

      // Get total shares from contributions
      const contribRes = await fetch(`${BASE_URL}/contributions/member/${currentMemberId}`);
      if (contribRes.ok) {
        const contributions = await contribRes.json();
        const total = contributions.reduce((sum: number, c: any) => {
          if (c.transactionType === 'Contribution' && c.status === 'Completed') {
            return sum + c.amount;
          }
          return sum;
        }, 0);
        setTotalShares(total);
      }
      
    } catch (error) {
      console.error('Error:', error);
      showAlert('Error', 'Failed to load dividends data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    if (memberId) {
      const storedGroupId = await AsyncStorage.getItem('userGroupId');
      if (storedGroupId) {
        await fetchDividendsData(memberId, storedGroupId);
      }
    }
  };

     const submitPayment = async (dividendId: string) => {
    setSubmitting(true);
    try {
      const res = await fetch(`${BASE_URL}/dividends/${dividendId}/request-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: 'MPESA' }),
      });
      if (!res.ok) {
        showAlert('Error', `Failed to request payment: ${await res.text()}`);
        return;
      }
      const groupId = await AsyncStorage.getItem('userGroupId');
      if (memberId && groupId) await fetchDividendsData(memberId, groupId);
      showAlert('Success', 'Payment request submitted!');
    } catch {
      showAlert('Error', 'Connection failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const requestPayment = (dividendId: string, amount: number) => {
    setPopup({
      title: 'Request Payment',
      message: `Request KES ${amount.toLocaleString()} to be sent to your M-PESA?`,
      onConfirm: () => {
        setPopup(null);
        submitPayment(dividendId);
      },
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#388E3C" />
        <Text style={styles.loadingText}>Loading dividends...</Text>
      </SafeAreaView>
    );
  }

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
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#388E3C']} />
        }
      >
        <View style={[styles.contentContainer, isDesktop && styles.contentDesktop]}>
                    {/* Summary row */}
                    <View style={styles.statRow}>
            <View style={[styles.statCard, styles.tintGreen, isDesktop ? styles.statThird : styles.statHalf]}>
              <Text style={styles.statTitle}>Dividends</Text>
              <Text style={styles.statSub} numberOfLines={1}>{groupName}</Text>
            </View>

            <View style={[styles.statCard, styles.tintBlue, isDesktop ? styles.statThird : styles.statHalf]}>
              <Text style={styles.statTitle} numberOfLines={1}>{memberName}</Text>
              <Text style={styles.statSub}>Shares: KES {totalShares.toLocaleString()}</Text>
            </View>

            <View style={[styles.statCard, styles.tintGold, isDesktop ? styles.statThird : styles.statFull]}>
              <Text style={styles.statSub}>Total Dividends Earned</Text>
              <Text style={styles.statAmount}>KES {totalDividendsEarned.toLocaleString()}</Text>
            </View>
          </View>

          

          {/* Total Dividends Earned Card */}
          {/* <View style={styles.totalCard}>
            <Text style={styles.totalLabel}>Total Dividends Earned (All Time)</Text>
            <Text style={styles.totalAmount}>KES {totalDividendsEarned.toLocaleString()}</Text>
          </View> */}

          {/* Available Dividends Section */}
          {availableDividends.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Available for Payout</Text>
              <Text style={styles.sectionSubtitle}>
                These dividends are ready to be sent to your M-PESA
              </Text>
              
              {availableDividends.map((dividend) => (
                <View key={dividend.id} style={styles.dividendCard}>
                  <View style={styles.dividendHeader}>
                    <Text style={styles.dividendYear}>
                      {dividend.declaration?.financialYear || 'Current Year'}
                    </Text>
                    <View style={styles.statusBadge}>
                      <Text style={styles.statusText}>
                        {dividend.paymentStatus === 'PROCESSING' ? '⏳ Processing' : 'Available'}
                      </Text>
                    </View>
                  </View>
                  
                  <View style={styles.dividendDetails}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Shares Amount ({dividend.declaration?.financialYear}):</Text>
                      <Text style={styles.detailValue}>KES {dividend.sharesAmount.toLocaleString()}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Dividend Rate:</Text>
                      <Text style={styles.detailValue}>{dividend.declaration?.percentageRate || 0}%</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Dividend Amount:</Text>
                      <Text style={styles.dividendAmountValue}>KES {dividend.dividendAmount.toLocaleString()}</Text>
                    </View>
                  </View>
                  
                  {dividend.paymentStatus !== 'PROCESSING' && (
                    <TouchableOpacity 
                      style={[styles.requestBtn, submitting && { opacity: 0.5 }]}
                      disabled={submitting}
                      onPress={() => requestPayment(dividend.id, dividend.dividendAmount)}
                    >
                      <Text style={styles.requestBtnText}>📱 Request Payment via M-PESA</Text>
                    </TouchableOpacity>
                  )}
                  
                  {dividend.paymentStatus === 'PROCESSING' && (
                    <View style={styles.processingContainer}>
                      <ActivityIndicator size="small" color="#FF9800" />
                      <Text style={styles.processingText}>Payment request submitted. Awaiting processing...</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}

          {/* No Declaration Message */}
                    <View style={[styles.infoRowWrap, isDesktop && styles.infoRowDesktop]}>
            <View style={[styles.glassBox, isDesktop && styles.flexOne]}>
              {currentDeclaration?.status === 'APPROVED' ? (
                <>
                  <Text style={styles.infoTitle}>📢 Dividend {currentDeclaration.financialYear}</Text>
                  <Text style={styles.infoText}>
                    Rate: {currentDeclaration.percentageRate}% · Declared:{' '}
                    {new Date(currentDeclaration.declaredDate).toLocaleDateString()}
                  </Text>
                  {availableDividends.length === 0 && (
                    <Text style={styles.infoText}>
                      No payout available. Your contributions that year: KES {yearShares.toLocaleString()}
                    </Text>
                  )}
                </>
              ) : (
                <>
                  <Text style={styles.infoTitle}>⏳ No Active Declaration</Text>
                  <Text style={styles.infoText}>
                    Dividends are declared annually by management. Please check back later.
                  </Text>
                </>
              )}
            </View>

            <View style={[styles.glassBox, isDesktop && styles.flexOne]}>
              <Text style={styles.infoTitle}>ℹ️ About Dividends</Text>
              <Text style={styles.infoText}>
                • Declared annually based on Sacco profits{'\n'}
                • Rate applies to that year's contributions{'\n'}
                • Paid via M-PESA or bank transfer{'\n'}
                • Management approves before distribution
              </Text>
            </View>
          </View>

          {/* Paid Dividends History */}
          {paidDividends.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>📜 Payment History</Text>
              {paidDividends.map((dividend) => (
                <View key={dividend.id} style={[styles.dividendCard, styles.paidCard]}>
                  <View style={styles.dividendHeader}>
                    <Text style={styles.dividendYear}>
                      {dividend.declaration?.financialYear || 'Previous Year'}
                    </Text>
                    <View style={styles.paidBadge}>
                      <Text style={styles.paidBadgeText}>✅ PAID</Text>
                    </View>
                  </View>
                  
                  <View style={styles.dividendDetails}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Amount Received:</Text>
                      <Text style={styles.paidAmountValue}>KES {dividend.dividendAmount.toLocaleString()}</Text>
                    </View>
                    {dividend.paymentDate && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Paid Date:</Text>
                        <Text style={styles.detailValue}>{new Date(dividend.paymentDate).toLocaleDateString()}</Text>
                      </View>
                    )}
                    {dividend.paymentReference && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Reference:</Text>
                        <Text style={styles.detailValue}>{dividend.paymentReference}</Text>
                      </View>
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}

          
        </View>
      </ScrollView>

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
                disabled={submitting}
                onPress={popup?.onConfirm ?? (() => setPopup(null))}
              >
                <Text style={styles.popupOkText}>{popup?.onConfirm ? 'Request' : 'OK'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <MemberBottomNav current="none" />
    </SafeAreaView>
  );
}

const glass = {
  backgroundColor: 'rgba(255,255,255,0.75)',
  borderWidth: 1,
  borderColor: '#FFFFFF',
  borderRadius: 12,
  shadowColor: '#1B5E20',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.08,
  shadowRadius: 8,
  ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(12px)' } as any) : {}),
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#E8F5E9' },
  scrollContainer: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#E8F5E9' },
  loadingText: { marginTop: 10, fontSize: 16, color: '#388E3C' },
  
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
  statAmount: { fontSize: 18, fontWeight: 'bold', color: '#000000' },

  declarationCard: { ...glass, marginBottom: 8, padding: 10 },
  declarationHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  declarationIcon: { fontSize: 20, marginRight: 8 },
  declarationTitle: { fontSize: 13, fontWeight: 'bold', color: '#1B5E20' },
  declarationYear: { fontSize: 11, color: '#666' },
  declarationDetails: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#E0E0E0', paddingTop: 6 },
  rateText: { fontSize: 12, color: '#333' },
  rateValue: { fontWeight: 'bold', color: '#2E7D32', fontSize: 14 },
  declarationDate: { fontSize: 11, color: '#888' },

  section: { marginBottom: 8 },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: '#1B5E20', marginBottom: 2 },
  sectionSubtitle: { fontSize: 11, color: '#666', marginBottom: 8 },

  dividendCard: { ...glass, padding: 10, marginBottom: 8 },
  paidCard: {},
  dividendHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  dividendYear: { fontSize: 13, fontWeight: 'bold', color: '#333' },
  statusBadge: { backgroundColor: '#FF9800', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  statusText: { fontSize: 10, color: '#FFFFFF', fontWeight: 'bold' },
  paidBadge: { backgroundColor: '#4CAF50', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  paidBadgeText: { fontSize: 10, color: '#FFFFFF', fontWeight: 'bold' },
  dividendDetails: { marginBottom: 4 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  detailLabel: { fontSize: 12, color: '#666' },
  detailValue: { fontSize: 12, color: '#333' },
  dividendAmountValue: { fontSize: 14, fontWeight: 'bold', color: '#2E7D32' },
  paidAmountValue: { fontSize: 13, fontWeight: 'bold', color: '#2E7D32' },
  requestBtn: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 4 },
  requestBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 12 },
  processingContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 4, gap: 8 },
  processingText: { fontSize: 11, color: '#FF9800' },

   infoRowWrap: { gap: 8, marginBottom: 8 },
  infoRowDesktop: { flexDirection: 'row', alignItems: 'stretch' },
  flexOne: { flex: 1 },
  glassBox: { ...glass, padding: 10 },
  infoTitle: { fontSize: 13, fontWeight: 'bold', color: '#1B5E20', marginBottom: 4 },
  infoText: { fontSize: 11, color: '#555', lineHeight: 16 },
    popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popupCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 13, color: '#333333', textAlign: 'center', marginBottom: 16 },
  popupButtons: { flexDirection: 'row', gap: 10 },
  popupBtn: { flex: 1, backgroundColor: '#388E3C', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupCancel: { backgroundColor: '#EEEEEE' },
  popupOkText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  popupCancelText: { color: '#000000', fontWeight: 'bold', fontSize: 13 },
});
