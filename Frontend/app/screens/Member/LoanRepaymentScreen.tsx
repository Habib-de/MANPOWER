import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  Alert,
  Image,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MemberBottomNav from '../../components/MemberBottomNav';
import { LinearGradient } from 'expo-linear-gradient';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';

type PopupState = {
  title: string;
  message: string;
  onOk?: () => void;
  confirmText?: string;
  cancelText?: string;
} | null;

function AppPopup({ popup, onConfirm, onCancel }: { popup: PopupState; onConfirm: () => void; onCancel: () => void }) {
  if (!popup) return null;
  return (
    <View style={styles.popupOverlay}>
      <View style={styles.popupCard}>
        <Text style={styles.popupTitle}>{popup.title}</Text>
        <ScrollView style={styles.popupBody}>
          <Text style={styles.popupMessage}>{popup.message}</Text>
        </ScrollView>
        <View style={styles.popupBtnRow}>
          {popup.cancelText ? (
            <TouchableOpacity style={styles.popupCancelBtn} onPress={onCancel}>
              <Text style={styles.popupCancelText}>{popup.cancelText}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.popupButton} onPress={onConfirm}>
            <Text style={styles.popupButtonText}>{popup.confirmText || 'OK'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

interface MemberData {
  id: string;
  phoneNumber: string;
  firstName?: string;
  lastName?: string;
}

export default function LoanRepaymentScreen() {
  const params = useLocalSearchParams();
  const {
    loanId,
    amount,
    outstanding,
    dueDate,
    interestRate,
    status
  } = params;

  const [popup, setPopup] = useState<PopupState>(null);
  const showAlert = (
    title: string,
    message: string,
    opts?: { onOk?: () => void; confirmText?: string; cancelText?: string }
  ) => setPopup({ title, message, ...opts });
  const confirmPopup = () => {
    const cb = popup?.onOk;
    setPopup(null);
    cb?.();
  };
  const cancelPopup = () => setPopup(null);

  const [memberId, setMemberId] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [memberData, setMemberData] = useState<MemberData | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadUserData();
  }, []);

  const loadUserData = async () => {
    try {
      const id = await AsyncStorage.getItem('userId');
      const group = await AsyncStorage.getItem('userGroupId');
      
      if (!id) {
        router.replace('/(auth)');
        return;
      }

      setMemberId(id);
      setGroupId(group);
      
      // Fetch member details to get phone number
      await fetchMemberData(id);
    } catch (error) {
      console.error('Error loading user data:', error);
      showAlert('Error', 'Failed to load user data');
    } finally {
      setLoading(false);
    }
  };

  const fetchMemberData = async (id: string) => {
    try {
      const res = await fetch(`${BASE_URL}/members/${id}`);
      if (res.ok) {
        const data: MemberData = await res.json();
        setMemberData(data);
        // Set phone number to member's registered phone
        if (data.phoneNumber) {
          setPhoneNumber(data.phoneNumber);
        }
      }
    } catch (err) {
      console.error('Error fetching member data:', err);
    }
  };

  const handleFullPayment = () => {
    setPaymentAmount(outstanding as string);
  };

  const initiateMpesaPayment = async () => {
    if (!paymentAmount || parseFloat(paymentAmount) <= 0) {
      showAlert('Error', 'Please enter a valid amount');
      return;
    }

    if (!phoneNumber) {
      showAlert('Error', 'Please enter your M-Pesa phone number');
      return;
    }

    // Validate phone number format for Kenya
    const phoneRegex = /^(07\d{8}|7\d{8}|\+2547\d{8}|2547\d{8})$/;
    const cleanedPhone = phoneNumber.trim();
    
    if (!phoneRegex.test(cleanedPhone)) {
      showAlert('Invalid Phone Number', 'Please enter a valid Kenyan phone number (e.g., 0712345678)');
      return;
    }

    const amountValue = parseFloat(paymentAmount);
    const outstandingValue = parseFloat(outstanding as string);

    if (amountValue > outstandingValue) {
      showAlert(
        'Amount Exceeds Balance',
        `Your outstanding balance is KES ${outstandingValue.toLocaleString('en-KE')}.\n\nDo you want to pay the full amount?`,
        { onOk: handleFullPayment, confirmText: 'Pay Full Amount', cancelText: 'Cancel' }
      );
      return;
    }

    if (!groupId) {
      showAlert('Error', 'Group information missing. Please logout and login again.');
      return;
    }

    setIsProcessing(true);

    try {
      // Format phone number to 254
      let formattedPhone = cleanedPhone;
      if (formattedPhone.startsWith('0')) {
        formattedPhone = '254' + formattedPhone.substring(1);
      } else if (formattedPhone.startsWith('+')) {
        formattedPhone = formattedPhone.substring(1);
      }

      // Create a unique contribution ID with loan reference
      const contributionId = `LOAN-REPAY-${loanId}-${Date.now()}`;

      const response = await fetch(
        `${BASE_URL}/payments/initiate-contribution?` +
        `amount=${amountValue}&` +
        `transactionType=Loan_Payment&` +
        `phone=${formattedPhone}&` +
        `memberId=${memberId}&` +
        `groupId=${groupId}&` +
        `contributionId=${contributionId}`,
        { method: 'POST' }
      );

      const result = await response.json();

      if (result.status === 200) {
        showAlert(
          '✅ STK Push Sent',
          'Check your phone for M-Pesa prompt. Enter PIN to complete loan repayment.',
          { onOk: () => router.back() }
        );
      } else {
        showAlert('❌ Failed', result.message || 'Payment initiation failed');
      }
    } catch (err: any) {
      showAlert('Error', err.message || 'Network error. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'OVERDUE': return '#FF4500';
      case 'ACTIVE': return '#2196F3';
      case 'APPROVED': return '#4CAF50';
      default: return '#666';
    }
  };

    if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#4CAF50" />
        <Text style={styles.loadingText}>Loading loan details...</Text>
      </SafeAreaView>
    );
  }

  const outstandingNum = parseFloat(outstanding as string) || 0;
  const originalNum = parseFloat(amount as string) || 0;
  const isOverdue = !!dueDate && new Date(dueDate as string) < new Date();
  const statusColor = getStatusColor(status as string);
  const canPay = !!paymentAmount && !!phoneNumber && !isProcessing;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.logoContainer}>
          <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
          <Text style={styles.brandText}>
            <Text style={styles.brandMan}>MAN</Text>
            <Text style={styles.brandPower}>POWER</Text>
          </Text>
        </View>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backButton}>← Back to Loans</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollContainer} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          {/* Top strip */}
          <LinearGradient
            colors={['#DDF0DF', '#E3F2FD']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.overviewStrip}
          >
            <View style={styles.stripLeft}>
              <Text style={styles.stripTitle}>💰 Loan Repayment</Text>
              <Text style={styles.stripSub}>Loan #{loanId?.toString().slice(-6)}</Text>
            </View>
            <View style={[styles.statusPill, { backgroundColor: statusColor + '22' }]}>
              <Text style={[styles.statusPillText, { color: statusColor }]}>{status}</Text>
            </View>
          </LinearGradient>

          {/* Stats card */}
          <View style={styles.statsCard}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Outstanding</Text>
              <Text style={[styles.statValue, { color: '#D32F2F' }]}>
                KES {outstandingNum.toLocaleString('en-KE')}
              </Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Original</Text>
              <Text style={styles.statValue}>KES {originalNum.toLocaleString('en-KE')}</Text>
              <Text style={styles.statSub}>{interestRate}% interest</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Due date</Text>
              <Text style={[styles.statValue, isOverdue && { color: '#FF4500' }]}>{dueDate}</Text>
              {isOverdue && <Text style={[styles.statSub, { color: '#FF4500' }]}>⚠️ Overdue</Text>}
            </View>
          </View>

          {/* Payment card */}
          <View style={styles.paymentCard}>
            <Text style={styles.paymentTitle}>Make Payment</Text>

            <TextInput
              placeholder="Phone number (07...)"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              style={styles.phoneInput}
              keyboardType="phone-pad"
              maxLength={10}
              editable={!isProcessing}
            />
            {memberData?.phoneNumber ? (
              memberData.phoneNumber === phoneNumber ? (
                <Text style={styles.hintOk}>✓ Your registered number</Text>
              ) : (
                <Text style={styles.hintWarn}>⚠️ Different from registered number ({memberData.phoneNumber})</Text>
              )
            ) : (
              <Text style={styles.hintMuted}>Enter the M-Pesa number to pay with</Text>
            )}

            <View style={styles.amountRow}>
              <Text style={styles.currencySymbol}>KES</Text>
              <TextInput
                style={styles.amountInput}
                placeholder="0.00"
                keyboardType="numeric"
                value={paymentAmount}
                onChangeText={setPaymentAmount}
                editable={!isProcessing}
              />
              <TouchableOpacity style={styles.fullBtn} onPress={handleFullPayment} disabled={isProcessing}>
                <Text style={styles.fullBtnText}>Pay full</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.quickRow}>
              {[1000, 2000, 5000, 10000].map((amt) => (
                <TouchableOpacity
                  key={amt}
                  style={styles.quickBtn}
                  onPress={() => setPaymentAmount(amt.toString())}
                  disabled={isProcessing}
                >
                  <Text style={styles.quickText}>{amt.toLocaleString()}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={[styles.payButton, !canPay && styles.disabledButton]}
              onPress={initiateMpesaPayment}
              disabled={!canPay}
            >
              {isProcessing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.payButtonText}>💰 Pay via M-Pesa</Text>
              )}
            </TouchableOpacity>

            <Text style={styles.note}>
              ⓘ You'll get an M-Pesa prompt on this number. Partial or full payments are accepted, and your balance updates automatically. Overdue loans accrue extra interest, so pay early.
            </Text>
          </View>
        </View>
      </ScrollView>

      {popup && <AppPopup popup={popup} onConfirm={confirmPopup} onCancel={cancelPopup} />}
      <MemberBottomNav current="none" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F9F5' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F9F5' },
  loadingText: { marginTop: 10, fontSize: 16, color: '#4CAF50' },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#C8E6C9', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#A5D6A7' },
  logoContainer: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 30, height: 30, resizeMode: 'contain', marginRight: 8 },
  brandText: { fontSize: 18, fontWeight: 'bold' },
  brandMan: { color: '#000000' },
  brandPower: { color: '#1B5E20' },
  backButton: { fontSize: 14, color: '#2E7D32', fontWeight: '600' },

  scrollContainer: { flex: 1 },
  content: { padding: 16, width: '100%' },

  overviewStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, marginBottom: 8 },
  stripLeft: { flex: 1, minWidth: 0 },
  stripTitle: { fontSize: 20, fontWeight: 'bold', color: '#1B3A2A' },
  stripSub: { fontSize: 12, color: '#5A6B63', marginTop: 2 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  statusPillText: { fontSize: 11, fontWeight: 'bold' },

  statsCard: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#FFFFFF', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 8, marginBottom: 8 },
  statCol: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statDivider: { width: 1, alignSelf: 'stretch', backgroundColor: '#ECEFF1' },
  statLabel: { fontSize: 12, color: '#6B7280', marginBottom: 2, textAlign: 'center' },
  statValue: { fontSize: 14, fontWeight: 'bold', color: '#1F2937', textAlign: 'center' },
  statSub: { fontSize: 11, color: '#6B7280', marginTop: 2, textAlign: 'center' },

  paymentCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14 },
  paymentTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 10 },

  phoneInput: { borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, backgroundColor: '#FFF' },
  hintOk: { fontSize: 11, color: '#2E7D32', marginTop: 4, marginBottom: 10 },
  hintWarn: { fontSize: 11, color: '#E65100', marginTop: 4, marginBottom: 10 },
  hintMuted: { fontSize: 11, color: '#6B7280', marginTop: 4, marginBottom: 10 },

  amountRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, paddingLeft: 12, paddingRight: 6, backgroundColor: '#F9F9F9', marginBottom: 10 },
  currencySymbol: { fontSize: 15, fontWeight: 'bold', color: '#333', marginRight: 8 },
  amountInput: { flex: 1, paddingVertical: 10, fontSize: 17, color: '#333' },
  fullBtn: { backgroundColor: '#FFF3E0', borderWidth: 1, borderColor: '#FFB74D', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  fullBtnText: { color: '#E65100', fontSize: 12, fontWeight: 'bold' },

  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  quickBtn: { flex: 1, backgroundColor: '#F0F7F0', paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: '#C8E6C9', alignItems: 'center' },
  quickText: { fontSize: 12, color: '#2E7D32', fontWeight: '600' },

  payButton: { backgroundColor: '#4CAF50', alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: 10, marginBottom: 10 },
  disabledButton: { backgroundColor: '#9E9E9E', opacity: 0.7 },
  payButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: 'bold' },
  note: { fontSize: 11, color: '#6B7280', textAlign: 'center', lineHeight: 16 },

  popupOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24, zIndex: 2000 },
  popupCard: { backgroundColor: '#fff', borderRadius: 12, padding: 18, width: '100%', maxWidth: 420 },
  popupTitle: { fontSize: 17, fontWeight: 'bold', color: '#1B5E20', marginBottom: 8 },
  popupBody: { maxHeight: 260, marginBottom: 14 },
  popupMessage: { fontSize: 14, color: '#444', lineHeight: 20 },
  popupBtnRow: { flexDirection: 'row', gap: 8 },
  popupButton: { flex: 1, backgroundColor: '#388E3C', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  popupCancelBtn: { flex: 1, backgroundColor: '#F0F1F3', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupCancelText: { color: '#4B5563', fontWeight: 'bold', fontSize: 14 },
});