import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TextInput,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { useRouter, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import GroupAdminBottomNav from '../../components/GroupAdminBottomNav';
import { Ionicons } from '@expo/vector-icons';

import { API_BASE_URL } from '../../../utils/config';



type Group = {
  id: string;
  groupName: string;
  description: string;
  creationDate: string;
  status: string;
};

type Member = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  role: string;
  status: string;
};

type Expense = {
  id: string;
  amount: number;
  description: string;
  dateIncurred: string;
  approvedBy: {
    id: string;
    firstName: string;
    lastName: string;
  };
};

type FormData = {
  amount: string;
  description: string;
  dateIncurred: string;
  approvedBy: string;
};

type FilterType = 'all' | 'this-month' | 'last-month' | 'custom';

export default function RecordExpenseScreen(): React.JSX.Element {
  const router = useRouter();
  const { width } = useWindowDimensions();   // add
  const isDesktop = width >= 768;    

  const [groupId, setGroupId] = useState('');
  const [adminId, setAdminId] = useState('');
  const [groupData, setGroupData] = useState<Group | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [groupBalance, setGroupBalance] = useState<number>(0);
  const [totalContributions, setTotalContributions] = useState<number>(0);
  const [totalExpenses, setTotalExpenses] = useState<number>(0);
  const [totalInvested, setTotalInvested] = useState<number>(0);
  const [pendingContributions, setPendingContributions] = useState<number>(0);
  const [groupExpenses, setGroupExpenses] = useState<Expense[]>([]);
  const [filteredExpenses, setFilteredExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [customMonth, setCustomMonth] = useState<string>('');
  const [customYear, setCustomYear] = useState<string>('');
  const [showCustomFilter, setShowCustomFilter] = useState<boolean>(false);
    const [showForm, setShowForm] = useState(false);
      const [popup, setPopup] = useState<{ title: string; message: string; onOk?: () => void } | null>(null);
  const showAlert = (title: string, message: string, onOk?: () => void) => setPopup({ title, message, onOk });
  const closePopup = () => {
    const cb = popup?.onOk;
    setPopup(null);
    if (cb) cb();
  };

  const [picker, setPicker] = useState<null | 'month' | 'year'>(null);
  
  const [formData, setFormData] = useState<FormData>({
    amount: '',
    description: '',
    dateIncurred: new Date().toISOString().split('T')[0],
    approvedBy: '',
  });

  const months = [
    { value: '01', label: 'January' },
    { value: '02', label: 'February' },
    { value: '03', label: 'March' },
    { value: '04', label: 'April' },
    { value: '05', label: 'May' },
    { value: '06', label: 'June' },
    { value: '07', label: 'July' },
    { value: '08', label: 'August' },
    { value: '09', label: 'September' },
    { value: '10', label: 'October' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' },
  ];

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 10 }, (_, i) => 
    (currentYear - 5 + i).toString()
  );

  useFocusEffect(
    React.useCallback(() => {
      if (groupId) {
        fetchGroupBalance(groupId);
        fetchGroupExpenses(groupId);
      }
    }, [groupId])
  );

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const storedGroupId = await AsyncStorage.getItem('userGroupId');
        const storedAdminId = await AsyncStorage.getItem('userId');

        if (storedGroupId && storedAdminId) {
          setGroupId(storedGroupId);
          setAdminId(storedAdminId);
          await Promise.all([
            fetchGroupData(storedGroupId),
            fetchGroupMembers(storedGroupId),
            fetchGroupBalance(storedGroupId),
            fetchGroupExpenses(storedGroupId)
          ]);
        } else {
          showAlert('Error', 'User session is invalid. Please log in again.');
        }
      } catch (err) {
        console.error('❌ Failed to load storage:', err);
        showAlert('Error', 'Could not load user or group data.');
      } finally {
        setLoading(false);
      }
    };
    fetchInitialData();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [groupExpenses, filterType, selectedMonth, selectedYear, customMonth, customYear]);

  const fetchGroupData = async (gId: string) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/groups/${gId}`);
      setGroupData(response.data);
    } catch (err) {
      console.error('❌ Error fetching group:', err);
      showAlert('Error', 'Could not fetch group details.');
    }
  };

  const fetchGroupMembers = async (gId: string) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/members/by-group/${gId}`);
      setMembers(response.data);
      
      const currentUserId = await AsyncStorage.getItem('userId');
      if (currentUserId && response.data.find((m: Member) => m.id === currentUserId)) {
        setFormData(prev => ({ ...prev, approvedBy: currentUserId }));
      }
    } catch (err) {
      console.error('❌ Error fetching members:', err);
      showAlert('Error', 'Could not fetch group members.');
    }
  };

  const fetchGroupBalance = async (gId: string) => {
    try {
      const [contributionsRes, expensesRes, investmentsRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/contributions/group/${gId}`),
        axios.get(`${API_BASE_URL}/expenses`),
        axios.get(`${API_BASE_URL}/investments/group/${gId}`)
      ]);

      const allContributions = contributionsRes.data;
      const completedContributions = allContributions.filter((c: any) => c.status === 'Completed');
      const pendingContributionsList = allContributions.filter((c: any) => c.status === 'Pending');
      
      const totalCompleted = completedContributions.reduce(
        (sum: number, contribution: any) => sum + contribution.amount, 0
      );
      const totalPending = pendingContributionsList.reduce(
        (sum: number, contribution: any) => sum + contribution.amount, 0
      );

      const groupExpensesList = expensesRes.data.filter(
        (expense: any) => expense.group?.id === gId
      );
      
      const totalExpensesSum = groupExpensesList.reduce(
        (sum: number, expense: any) => sum + expense.amount, 0
      );

      const groupInvestments = investmentsRes.data.filter(
        (investment: any) => investment.group?.id === gId
      );
      
      const totalInvestedSum = groupInvestments.reduce(
        (sum: number, investment: any) => sum + investment.amountInvested, 0
      );

      // Available balance = Completed Contributions - Expenses - Investments
      const balance = totalCompleted - totalExpensesSum - totalInvestedSum;
      
      setTotalContributions(totalCompleted);
      setPendingContributions(totalPending);
      setTotalExpenses(totalExpensesSum);
      setTotalInvested(totalInvestedSum);
      setGroupBalance(balance);
    } catch (err) {
      console.error('❌ Error calculating balance:', err);
      setGroupBalance(0);
    }
  };

  const fetchGroupExpenses = async (gId: string) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/expenses`);
      const allExpenses = response.data;
      
      const expenses = allExpenses
        .filter((expense: any) => expense.group?.id === gId)
        .map((expense: any) => ({
          id: expense.id,
          amount: expense.amount,
          description: expense.description,
          dateIncurred: expense.dateIncurred,
          approvedBy: expense.approvedBy || { id: '', firstName: 'Unknown', lastName: '' }
        }))
        .sort((a: Expense, b: Expense) => new Date(b.dateIncurred).getTime() - new Date(a.dateIncurred).getTime());

      setGroupExpenses(expenses);
      setFilteredExpenses(expenses);
    } catch (err) {
      console.error('❌ Error fetching expenses:', err);
      setGroupExpenses([]);
      setFilteredExpenses([]);
    }
  };

  const applyFilters = () => {
    let filtered = [...groupExpenses];

    switch (filterType) {
      case 'this-month':
        const now = new Date();
        const currentMonth = now.getMonth() + 1;
        const currentYearNum = now.getFullYear();
        filtered = filtered.filter(expense => {
          const expenseDate = new Date(expense.dateIncurred);
          return expenseDate.getMonth() + 1 === currentMonth && 
                 expenseDate.getFullYear() === currentYearNum;
        });
        break;

      case 'last-month':
        const lastMonth = new Date();
        lastMonth.setMonth(lastMonth.getMonth() - 1);
        const lastMonthNum = lastMonth.getMonth() + 1;
        const lastMonthYear = lastMonth.getFullYear();
        filtered = filtered.filter(expense => {
          const expenseDate = new Date(expense.dateIncurred);
          return expenseDate.getMonth() + 1 === lastMonthNum && 
                 expenseDate.getFullYear() === lastMonthYear;
        });
        break;

      case 'custom':
        if (customMonth && customYear) {
          filtered = filtered.filter(expense => {
            const expenseDate = new Date(expense.dateIncurred);
            const expenseMonth = (expenseDate.getMonth() + 1).toString().padStart(2, '0');
            const expenseYear = expenseDate.getFullYear().toString();
            return expenseMonth === customMonth && expenseYear === customYear;
          });
        }
        break;
    }

    if (selectedMonth) {
      filtered = filtered.filter(expense => {
        const expenseDate = new Date(expense.dateIncurred);
        const expenseMonth = (expenseDate.getMonth() + 1).toString().padStart(2, '0');
        return expenseMonth === selectedMonth;
      });
    }

    if (selectedYear) {
      filtered = filtered.filter(expense => {
        const expenseDate = new Date(expense.dateIncurred);
        const expenseYear = expenseDate.getFullYear().toString();
        return expenseYear === selectedYear;
      });
    }

    setFilteredExpenses(filtered);
  };

  const handleFilterChange = (type: FilterType) => {
    setFilterType(type);
    setShowCustomFilter(type === 'custom');
    
    if (type !== 'all') {
      setSelectedMonth('');
      setSelectedYear('');
    }
  };

  const getFilterSummary = () => {
    switch (filterType) {
      case 'this-month':
        return 'Showing expenses for this month';
      case 'last-month':
        return 'Showing expenses for last month';
      case 'custom':
        if (customMonth && customYear) {
          const monthName = months.find(m => m.value === customMonth)?.label;
          return `Showing expenses for ${monthName} ${customYear}`;
        }
        return 'Select custom month/year';
      case 'all':
      default:
        return selectedMonth || selectedYear 
          ? `Filtered expenses${selectedMonth ? ` (Month: ${months.find(m => m.value === selectedMonth)?.label})` : ''}${selectedYear ? ` (Year: ${selectedYear})` : ''}`
          : 'Showing all expenses';
    }
  };

  const calculateFilteredTotal = () => {
    return filteredExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  };

  const updateForm = (field: keyof FormData, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value,
    }));
  };

  const validateForm = (): boolean => {
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      showAlert('Validation', 'Please enter a valid amount.');
      return false;
    }
    
    if (!formData.description.trim()) {
      showAlert('Validation', 'Please enter a description for the expense.');
      return false;
    }

    if (!formData.approvedBy) {
      showAlert('Validation', 'Please select who approved this expense.');
      return false;
    }

    const expenseAmount = parseFloat(formData.amount);
    
    if (expenseAmount > groupBalance) {
      showAlert(
        'Insufficient Funds', 
        `Expense amount (KES ${expenseAmount.toLocaleString()}) exceeds available balance (KES ${groupBalance.toLocaleString()}).\n\n` +
        `💰 Total Completed Contributions: KES ${totalContributions.toLocaleString()}\n` +
        `📋 Pending Contributions: KES ${pendingContributions.toLocaleString()}\n` +
        `💸 Total Expenses: KES ${totalExpenses.toLocaleString()}\n` +
        `📈 Total Invested: KES ${totalInvested.toLocaleString()}`
      );
      return false;
    }

    return true;
  };

  const handleSubmit = async () => {
    if (!validateForm() || !groupData) {
      return;
    }

    setSubmitting(true);
    try {
      const approvedByMember = members.find(m => m.id === formData.approvedBy);
      
      if (!approvedByMember) {
        showAlert('Error', 'Selected approver not found in group members.');
        return;
      }

      const payload = {
        group: {
          id: groupData.id,
        },
        amount: parseFloat(formData.amount),
        description: formData.description,
        dateIncurred: `${formData.dateIncurred}T00:00:00.000Z`,
        approvedBy: {
          id: approvedByMember.id,
        },
        createdBy: adminId,
        modifiedBy: adminId,
        createdOn: new Date().toISOString(),
        modifiedOn: new Date().toISOString(),
        mansoftTenantId: await AsyncStorage.getItem('mansoftTenantId') || '',
      };

      await axios.post(`${API_BASE_URL}/expenses`, payload);

      showAlert(
        'Success', 
        `Expense of KES ${parseFloat(formData.amount).toLocaleString()} recorded successfully.`,
        () => {
          setFormData({
            amount: '',
            description: '',
            dateIncurred: new Date().toISOString().split('T')[0],
            approvedBy: adminId,
          });
          setShowForm(false);
          fetchGroupBalance(groupId);
          fetchGroupExpenses(groupId);
        }
      );

    } catch (err: unknown) {
      console.error('❌ Expense submission error:', err);
      
      let errorMessage = 'Failed to record expense.';
      
      if (axios.isAxiosError(err)) {
        if (err.response) {
          errorMessage = err.response.data?.message || 'Server error. Please try again.';
        } else if (err.request) {
          errorMessage = 'No response from server. Check your network connection.';
        } else {
          errorMessage = err.message;
        }
      }
      
      showAlert('Error', errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  const expenseAmount = parseFloat(formData.amount) || 0;
  const remainingBalance = groupBalance - expenseAmount;

    const pickerOptions =
    picker === 'month'
      ? [{ id: '', label: 'All Months' }, ...months.map((m) => ({ id: m.value, label: m.label }))]
      : [{ id: '', label: 'All Years' }, ...years.map((y) => ({ id: y, label: y }))];
  const pickerSelected = picker === 'month' ? selectedMonth : selectedYear;
  const choosePickerOption = (id: string) => {
    setFilterType('all');
    if (picker === 'month') setSelectedMonth(id);
    else setSelectedYear(id);
    setPicker(null);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
            {/* Header: phone only, desktop header comes from the layout */}
      {!isDesktop && (
        <View style={styles.headerContainer}>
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

      <ScrollView contentContainerStyle={[styles.container, isDesktop && styles.containerDesktop]}>
        <Text style={styles.title}>Record Group Expense</Text>
        
                {/* Compact Balance Card */}
                <View style={styles.tileRow}>
          {[
            { label: 'Balance', value: groupBalance, color: groupBalance >= 0 ? '#2E7D32' : '#D32F2F' },
            { label: 'Contributions', value: totalContributions, color: '#2E7D32' },
            { label: 'Pending', value: pendingContributions, color: '#FF9800' },
            { label: 'Expenses', value: totalExpenses, color: '#F44336' },
            { label: 'Invested', value: totalInvested, color: '#9C27B0' },
          ].map((t) => (
            <View key={t.label} style={[styles.tile, { flexBasis: isDesktop ? '17%' : '30%' }]}>
              <Text style={styles.tileLabel}>{t.label}</Text>
              <Text style={[styles.tileValue, { color: t.color }]} numberOfLines={1} adjustsFontSizeToFit>
                KES {t.value.toLocaleString()}
              </Text>
            </View>
          ))}
        </View>

                {loading ? (
          <ActivityIndicator size="large" color="#2E7D32" />
        ) : (
          <>
            {/* 👇 Collapsible form */}
            <View style={styles.formCard}>
              <TouchableOpacity
                style={styles.createToggleButton}
                onPress={() => setShowForm(!showForm)}
                activeOpacity={0.85}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons
                    name={showForm ? 'remove-circle' : 'add-circle'}
                    size={20}
                    color="#1565C0"
                  />
                  <Text style={styles.createToggleText}>
                    {showForm ? 'Cancel' : 'Record New Expense'}
                  </Text>
                </View>
                <Ionicons
                  name={showForm ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color="#1565C0"
                />
              </TouchableOpacity>

              {showForm && (
                <View style={styles.formBody}>
                  <Text style={styles.sectionTitle}>Expense Details</Text>

                  <Text style={styles.label}>Amount (KES) *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter amount"
                    keyboardType="numeric"
                    value={formData.amount}
                    onChangeText={(val) => updateForm('amount', val)}
                  />
                  {expenseAmount > 0 && (
                    <Text style={[styles.previewText, { color: remainingBalance >= 0 ? '#2E7D32' : '#D32F2F' }]}>
                      After this expense: KES {remainingBalance.toLocaleString()}
                    </Text>
                  )}

                  <Text style={styles.label}>Description *</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    placeholder="Describe the expense purpose..."
                    value={formData.description}
                    onChangeText={(val) => updateForm('description', val)}
                    multiline
                    numberOfLines={3}
                  />

                  <Text style={styles.label}>Date Incurred *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="YYYY-MM-DD"
                    value={formData.dateIncurred}
                    onChangeText={(val) => updateForm('dateIncurred', val)}
                  />

                  <Text style={styles.label}>Approved By *</Text>
                  <Picker
                    selectedValue={formData.approvedBy}
                    onValueChange={(val) => updateForm('approvedBy', val)}
                    style={styles.picker}
                  >
                    <Picker.Item label="Select approver..." value="" />
                    {members.map((member) => (
                      <Picker.Item
                        key={member.id}
                        label={`${member.firstName} ${member.lastName} (${member.role})`}
                        value={member.id}
                      />
                    ))}
                  </Picker>

                  <Text style={styles.helperText}>
                    * Expenses are deducted from the group's available balance.
                  </Text>

                  <TouchableOpacity
                    style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
                    onPress={handleSubmit}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.submitBtnText}>
                        Record Expense {expenseAmount > 0 && `(KES ${expenseAmount.toLocaleString()})`}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Expense History Section */}
                        <View style={styles.historySection}>
              <View style={styles.historyTop}>
                <Text style={styles.historyTitle}>Expense History</Text>
                {filteredExpenses.length > 0 && (
                  <Text style={styles.historyTotal}>
                    {filteredExpenses.length} {filteredExpenses.length === 1 ? 'expense' : 'expenses'} · Total: KES {calculateFilteredTotal().toLocaleString()}
                  </Text>
                )}
              </View>

              <View style={styles.toolbar}>
                <TouchableOpacity
                  style={[styles.chip, filterType === 'all' && !selectedMonth && !selectedYear && styles.chipActive]}
                  onPress={() => {
                    handleFilterChange('all');
                    setSelectedMonth('');
                    setSelectedYear('');
                  }}
                >
                  <Text style={[styles.chipText, filterType === 'all' && !selectedMonth && !selectedYear && styles.chipTextActive]}>All</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, filterType === 'this-month' && styles.chipActive]}
                  onPress={() => handleFilterChange('this-month')}
                >
                  <Text style={[styles.chipText, filterType === 'this-month' && styles.chipTextActive]}>This Month</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, filterType === 'last-month' && styles.chipActive]}
                  onPress={() => handleFilterChange('last-month')}
                >
                  <Text style={[styles.chipText, filterType === 'last-month' && styles.chipTextActive]}>Last Month</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, !!selectedMonth && styles.chipActive]}
                  onPress={() => setPicker('month')}
                >
                  <Text style={[styles.chipText, !!selectedMonth && styles.chipTextActive]}>
                    📅 {selectedMonth ? months.find((m) => m.value === selectedMonth)?.label : 'Month'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, !!selectedYear && styles.chipActive]}
                  onPress={() => setPicker('year')}
                >
                  <Text style={[styles.chipText, !!selectedYear && styles.chipTextActive]}>
                    🗓️ {selectedYear || 'Year'}
                  </Text>
                </TouchableOpacity>
              </View>

              {filteredExpenses.length === 0 ? (
                <Text style={styles.noExpenses}>No expenses found</Text>
              ) : (
                filteredExpenses.map((expense) => (
                  <View key={expense.id} style={styles.compactRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.compactName} numberOfLines={1}>{expense.description}</Text>
                      <Text style={styles.compactMeta} numberOfLines={1}>
                        {new Date(expense.dateIncurred).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                        {` · ${expense.approvedBy.firstName} ${expense.approvedBy.lastName}`}
                      </Text>
                    </View>
                    <Text style={styles.compactAmount}>KES {expense.amount.toLocaleString()}</Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>

            <Modal visible={!!picker} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{picker === 'month' ? 'Select month' : 'Select year'}</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {pickerOptions.map((o) => (
                <TouchableOpacity
                  key={o.id || 'all'}
                  style={[styles.optionRow, pickerSelected === o.id && styles.optionRowActive]}
                  onPress={() => choosePickerOption(o.id)}
                >
                  <Text style={[styles.optionText, pickerSelected === o.id && styles.optionTextActive]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={[styles.popupBtn, styles.popupCancel]} onPress={() => setPicker(null)}>
              <Text style={styles.popupCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={closePopup}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{popup?.title}</Text>
            <Text style={styles.popupMessage}>{popup?.message}</Text>
            <TouchableOpacity style={styles.popupBtn} onPress={closePopup}>
              <Text style={styles.popupOkText}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <GroupAdminBottomNav current="record-expenses" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#E3F2FD' },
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
  container: { padding: 20, paddingBottom: 100 },
  title: { 
    fontSize: 22, 
    fontWeight: 'bold', 
    color: '#1733a5ff', 
    marginBottom: 10,
    textAlign: 'center',
  },
  balanceCard: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 10,
    marginBottom: 14,
    elevation: 3,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  balanceLabel: { 
    fontSize: 16, 
    color: '#666', 
    marginBottom: 8,
    fontWeight: '600',
  },
  balanceAmount: { 
    fontSize: 22, 
    fontWeight: 'bold', 
    color: '#2E7D32',
  },
  financialSummary: {
    width: '100%',
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  summaryLabel: {
    fontSize: 13,
    color: '#666',
  },
  summaryLabelBold: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#333',
  },
  summaryValueGreen: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2E7D32',
  },
  summaryValueOrange: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FF9800',
  },
  summaryValueRed: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F44336',
  },
  summaryValuePurple: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9C27B0',
  },
  summaryFormula: {
    fontSize: 12,
    color: '#666',
    fontStyle: 'italic',
  },
  divider: {
    height: 1,
    backgroundColor: '#E0E0E0',
    marginVertical: 8,
  },
  balancePreview: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  remainingLabel: { fontSize: 14, color: '#666', fontWeight: '500' },
  remainingAmount: { fontSize: 16, fontWeight: 'bold' },
  formCard: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 10,
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  sectionTitle: { 
    fontSize: 18, 
    fontWeight: 'bold', 
    color: '#333', 
    marginBottom: 20,
    borderBottomWidth: 2,
    borderBottomColor: '#E3F2FD',
    paddingBottom: 10,
  },
    label: { fontWeight: 'bold', marginBottom: 6, color: '#333', fontSize: 13 },
  input: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
    borderColor: '#ddd',
    borderWidth: 1,
    fontSize: 14,
    color: '#333',
  },
  picker: { backgroundColor: '#f9f9f9', marginBottom: 12, borderWidth: 1, borderColor: '#ddd', borderRadius: 8 },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  helperText: {
    fontSize: 12,
    color: '#666',
    fontStyle: 'italic',
    marginTop: 10,
    textAlign: 'center',
  },
  submitBtn: {
    backgroundColor: '#2E7D32',
    padding: 16,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  submitBtnDisabled: {
    backgroundColor: '#81C784',
  },
  submitBtnText: { 
    color: '#fff', 
    fontWeight: 'bold', 
    fontSize: 16,
  },
  historySection: {
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 10,
    marginTop: 20,
    elevation: 2,
  },
  historyHeader: {
    borderBottomWidth: 2,
    borderBottomColor: '#2196F3',
    marginBottom: 15,
    paddingBottom: 8,
  },
  historyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1565C0',
    textAlign: 'center',
  },
  filterSummary: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    marginTop: 5,
    fontStyle: 'italic',
  },
  filterContainer: {
    backgroundColor: '#F8F9FA',
    padding: 15,
    borderRadius: 8,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#E9ECEF',
  },
  filterLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#495057',
    marginBottom: 10,
  },
  filterButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 15,
    gap: 8,
  },
  filterButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#E9ECEF',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DEE2E6',
  },
  filterButtonActive: {
    backgroundColor: '#2196F3',
    borderColor: '#1976D2',
  },
  filterButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#495057',
  },
  filterButtonTextActive: {
    color: '#FFFFFF',
  },
  customFilterContainer: {
    backgroundColor: '#F1F8E9',
    padding: 12,
    borderRadius: 6,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#DCEDC8',
  },
  customFilterLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#33691E',
    marginBottom: 8,
  },
  monthYearFilterContainer: {
    marginTop: 10,
  },
  pickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  monthPicker: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 6,
  },
  yearPicker: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 6,
  },
  filteredTotalContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFF3CD',
    padding: 12,
    borderRadius: 6,
    marginTop: 15,
    borderWidth: 1,
    borderColor: '#FFEEBA',
  },
  filteredTotalLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#856404',
  },
  filteredTotalAmount: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#856404',
  },
  noExpenses: {
    fontStyle: 'italic',
    color: '#888',
    textAlign: 'center',
    paddingVertical: 20,
  },
  expenseRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    backgroundColor: '#F5F5F5',
    padding: 12,
    borderRadius: 8,
  },
  expenseDetails: {
    flex: 1,
  },
  expenseDescription: {
    fontSize: 14,
    fontWeight: '500',
    color: '#333',
    marginBottom: 4,
  },
  expenseDate: {
    fontSize: 12,
    color: '#666',
    marginBottom: 2,
  },
  approvedBy: {
    fontSize: 12,
    color: '#777',
    fontStyle: 'italic',
  },
  expenseAmount: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#D32F2F',
    textAlign: 'right',
  },
    // Compact balance card
  compactSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  compactItem: {
    flex: 1,
    alignItems: 'center',
  },
  compactLabel: {
    fontSize: 10,
    color: '#888',
    fontWeight: '600',
    marginBottom: 4,
  },
  compactValueGreen: { fontSize: 12, fontWeight: 'bold', color: '#2E7D32' },
  compactValueOrange: { fontSize: 12, fontWeight: 'bold', color: '#FF9800' },
  compactValueRed: { fontSize: 12, fontWeight: 'bold', color: '#F44336' },
  compactValuePurple: { fontSize: 12, fontWeight: 'bold', color: '#9C27B0' },
  compactDivider: {
    width: 1,
    height: 26,
    backgroundColor: '#EEE',
  },
  compactFormula: {
    fontSize: 10,
    color: '#999',
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 10,
  },
    createToggleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  createToggleText: {
    color: '#1565C0',
    fontWeight: '700',
    fontSize: 15,
    marginLeft: 8,
  },
  formBody: {
    marginTop: 16,
  },
    containerDesktop: { width: '100%', maxWidth: 1100, alignSelf: 'center' },

  tileRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  tile: { flexGrow: 1, backgroundColor: '#FFFFFF', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center', elevation: 1 },
  tileLabel: { fontSize: 10, color: '#666', marginBottom: 2 },
  tileValue: { fontSize: 13, fontWeight: 'bold' },

  previewText: { fontSize: 12, fontWeight: '600', marginTop: -6, marginBottom: 10 },

  historyTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  historyTotal: { fontSize: 12, fontWeight: 'bold', color: '#D32F2F' },

  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DDD' },
  chipActive: { backgroundColor: '#2196F3', borderColor: '#2196F3' },
  chipText: { fontSize: 12, color: '#333', fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF' },

  compactRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F5F7FA', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, marginBottom: 6 },
  compactName: { fontSize: 13, fontWeight: 'bold', color: '#333' },
  compactMeta: { fontSize: 11, color: '#666', marginTop: 1 },
  compactAmount: { fontSize: 13, fontWeight: 'bold', color: '#D32F2F', minWidth: 90, textAlign: 'right' },

  popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popupCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 13, color: '#333333', textAlign: 'center', marginBottom: 16 },
  popupBtn: { backgroundColor: '#1976D2', paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  popupCancel: { backgroundColor: '#EEEEEE' },
  popupOkText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  popupCancelText: { color: '#000000', fontWeight: 'bold', fontSize: 13 },
  optionRow: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8 },
  optionRowActive: { backgroundColor: '#E3F2FD' },
  optionText: { fontSize: 14, color: '#333' },
  optionTextActive: { color: '#1565C0', fontWeight: 'bold' },
});