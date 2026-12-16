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
  Platform,
  useWindowDimensions,   
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Picker } from '@react-native-picker/picker';
import { Ionicons } from '@expo/vector-icons';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';



// ========== INTERFACES ==========
interface VolunteerCampaign {
  id: string;
  campaignName: string;
  description: string;
  targetAmount: number | null;
  raisedAmount: number;
  progress: number;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'CLOSED' | 'COMPLETED' | 'CANCELLED';
  createdByName: string;
  createdOn: string;
  contributorCount: number;
  totalContributions: number;
  daysRemaining: number;
  isOpen: boolean;
  isExpired: boolean;
  contributions?: VolunteerContribution[];
}

interface VolunteerContribution {
  id: string;
  memberId?: string;
  member?: { 
    id: string; 
    firstName: string; 
    lastName: string;
    email?: string;
  };
  amount: number;
  description: string;
  contributionDate: string;
  status: string;
  paymentMethod?: string;
  createdOn: string;
}

interface MemberCache {
  [key: string]: {
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
  };
}

type FilterType = 'all' | 'active' | 'closed' | 'completed';

export default function VolunteerCampaignsScreen() {
    const { width } = useWindowDimensions();   // add
  const isDesktop = width >= 768;   
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [groupId, setGroupId] = useState('');
  const [userId, setUserId] = useState('');
  const [groupName, setGroupName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [memberCache, setMemberCache] = useState<MemberCache>({});
  
  // Form fields for creating campaign
  const [campaignName, setCampaignName] = useState('');
  const [description, setDescription] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );

  // Campaigns list
  const [campaigns, setCampaigns] = useState<VolunteerCampaign[]>([]);
  const [filteredCampaigns, setFilteredCampaigns] = useState<VolunteerCampaign[]>([]);
  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null);
  const [menuCampaign, setMenuCampaign] = useState<VolunteerCampaign | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Popup modal (replaces window.alert / Alert.alert)
  const [popup, setPopup] = useState<{ title: string; message: string; onOk?: () => void } | null>(null);
  const showAlert = (title: string, message: string, onOk?: () => void) => setPopup({ title, message, onOk });
  const closePopup = () => {
    const cb = popup?.onOk;
    setPopup(null);
    if (cb) cb();
  };
  
  // Filter states
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<string>('');

  // Months and years for filters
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

  // ========== Helper function to get member name ==========
  const getMemberName = async (memberId: string) => {
    // Check cache first
    if (memberCache[memberId]) {
      return memberCache[memberId];
    }

    // If not in cache, try to fetch from API
    try {
      const response = await fetch(`${BASE_URL}/members/${memberId}`);
      if (response.ok) {
        const memberData = await response.json();
        const member = {
          id: memberData.id,
          firstName: memberData.firstName || 'Unknown',
          lastName: memberData.lastName || 'Member',
        };
        
        // Update cache
        const updatedCache = { ...memberCache, [memberId]: member };
        setMemberCache(updatedCache);
        await AsyncStorage.setItem('memberCache', JSON.stringify(updatedCache));
        
        return member;
      } else {
        const errorText = await response.text();
        console.warn(`Failed to fetch member ${memberId}: ${response.status} - ${errorText}`);
      }
    } catch (error: any) {
      console.error(`Error fetching member ${memberId}:`, error.message);
    }

    return null;
  };

  // ========== Fetch campaigns with contributions ==========
  const fetchCampaignsWithContributions = async (gId: string) => {
    try {
      // 1. Fetch all campaigns for the group
      const campaignsResponse = await fetch(`${BASE_URL}/volunteer-campaigns/group/${gId}`);
      
      if (!campaignsResponse.ok) {
        const errorText = await campaignsResponse.text();
        let errorMessage = 'Failed to fetch campaigns';
        try {
          const errorJson = JSON.parse(errorText);
          errorMessage = errorJson.message || errorJson.error || errorText;
        } catch {
          errorMessage = errorText || `Server error: ${campaignsResponse.status}`;
        }
        throw new Error(errorMessage);
      }

      const allCampaigns: VolunteerCampaign[] = await campaignsResponse.json();
      
      // 2. For each campaign, fetch its contributions
      const campaignsWithContributions = await Promise.all(
        allCampaigns.map(async (campaign) => {
          try {
            const contributionsResponse = await fetch(
              `${BASE_URL}/volunteer-contributions/campaign/${campaign.id}`
            );
            
            if (contributionsResponse.ok) {
              const contributions = await contributionsResponse.json();
              
              // Enhance contributions with member names
              const enhancedContributions = await Promise.all(
                contributions.map(async (c: any) => {
                  const member = await getMemberName(c.memberId);
                  
                  if (member) {
                    return {
                      ...c,
                      member: {
                        id: c.memberId,
                        firstName: member.firstName,
                        lastName: member.lastName,
                      }
                    };
                  }
                  
                  return {
                    ...c,
                    member: {
                      id: c.memberId,
                      firstName: 'Unknown',
                      lastName: 'Member',
                    }
                  };
                })
              );
              
              // Recalculate totals from contributions
              const totalRaised = enhancedContributions.reduce((sum: number, c: any) => sum + (c.amount || 0), 0);
              const uniqueContributors = new Set(enhancedContributions.map((c: any) => c.memberId)).size;
              
              const progress = campaign.targetAmount && campaign.targetAmount > 0
                ? (totalRaised / campaign.targetAmount) * 100
                : 0;
              
              return { 
                ...campaign, 
                contributions: enhancedContributions,
                raisedAmount: totalRaised,
                contributorCount: uniqueContributors,
                progress: progress
              };
            } else {
              const errorText = await contributionsResponse.text();
              console.warn(`Failed to fetch contributions for campaign ${campaign.id}: ${contributionsResponse.status} - ${errorText}`);
            }
          } catch (error: any) {
            console.error(`Error fetching contributions for campaign ${campaign.id}:`, error.message);
          }
          return { ...campaign, contributions: [] };
        })
      );

      // Sort by created date (newest first)
      campaignsWithContributions.sort((a, b) => 
        new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime()
      );

      setCampaigns(campaignsWithContributions);
      setFilteredCampaigns(campaignsWithContributions);
      
    } catch (error: any) {
      console.error('Error fetching campaigns:', error);
      showAlert('Error', error.message || 'Failed to load volunteer campaigns');
    }
  };

  useEffect(() => {
    loadUserData();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [campaigns, filterType, selectedMonth, selectedYear]);

  const loadUserData = async () => {
    try {
      const id = await AsyncStorage.getItem('userId');
      const group = await AsyncStorage.getItem('userGroupId');
      const groupNameStored = await AsyncStorage.getItem('userGroupName');
      const firstName = await AsyncStorage.getItem('userFirstName');
      const lastName = await AsyncStorage.getItem('userLastName');
      
      setUserId(id || '');
      setGroupId(group || '');
      setGroupName(groupNameStored || '');
      setAdminName(`${firstName || ''} ${lastName || ''}`.trim());
      
      // Load member cache
      const cacheStr = await AsyncStorage.getItem('memberCache');
      if (cacheStr) {
        setMemberCache(JSON.parse(cacheStr));
      }
      
      if (group) {
        await fetchCampaignsWithContributions(group);
      }
    } catch (error: any) {
      console.error('Error loading user data:', error);
      showAlert('Error', error.message || 'Failed to load user data.');
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    if (groupId) {
      await fetchCampaignsWithContributions(groupId);
    }
    setRefreshing(false);
  };

  const handleCreateCampaign = async () => {
    // Validation
    if (!campaignName.trim()) {
      showAlert('Validation', 'Campaign name is required.');
      return;
    }

    if (!startDate) {
      showAlert('Validation', 'Start date is required.');
      return;
    }

    if (!endDate) {
      showAlert('Validation', 'End date is required.');
      return;
    }

    if (startDate > endDate) {
      showAlert('Validation', 'End date must be after start date.');
      return;
    }

    if (targetAmount && parseFloat(targetAmount) <= 0) {
      showAlert('Validation', 'Target amount must be greater than 0.');
      return;
    }

    if (!groupId) {
      showAlert('Error', 'Group information not found.');
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        campaignName: campaignName.trim(),
        description: description.trim() || `Volunteer campaign created by ${adminName}`,
        targetAmount: targetAmount ? parseFloat(targetAmount) : null,
        startDate: startDate,
        endDate: endDate,
        groupId: groupId
      };

      const response = await fetch(`${BASE_URL}/volunteer-campaigns`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'userId': userId
        },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        showAlert('Success', 'Campaign created successfully!', () => {
          setShowCreateForm(false);
          setCampaignName('');
          setDescription('');
          setTargetAmount('');
          setStartDate(new Date().toISOString().split('T')[0]);
          setEndDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
          // Refresh list
          fetchCampaignsWithContributions(groupId);
        });
      } else {
        const errorText = await response.text();
        let errorMessage = 'Failed to create campaign';
        try {
          const errorJson = JSON.parse(errorText);
          errorMessage = errorJson.message || errorJson.error || errorText;
        } catch {
          errorMessage = errorText || `Server error: ${response.status}`;
        }
        throw new Error(errorMessage);
      }
    } catch (error: any) {
      console.error('Create campaign error:', error);
      showAlert('Error', error.message || 'Failed to create campaign');
    } finally {
      setSubmitting(false);
    }
  };

  const applyFilters = () => {
    let filtered = [...campaigns];

    // Filter by status
    switch (filterType) {
      case 'active':
        filtered = filtered.filter(c => c.status === 'ACTIVE' && !c.isExpired);
        break;
      case 'closed':
        filtered = filtered.filter(c => c.status === 'CLOSED' || c.isExpired);
        break;
      case 'completed':
        filtered = filtered.filter(c => c.status === 'COMPLETED');
        break;
      case 'all':
      default:
        break;
    }

    // Filter by month/year
    if (selectedMonth) {
      filtered = filtered.filter(campaign => {
        const date = new Date(campaign.startDate);
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        return month === selectedMonth;
      });
    }

    if (selectedYear) {
      filtered = filtered.filter(campaign => {
        const date = new Date(campaign.startDate);
        const year = date.getFullYear().toString();
        return year === selectedYear;
      });
    }

    setFilteredCampaigns(filtered);
  };

  const resetFilters = () => {
    setFilterType('all');
    setSelectedMonth('');
    setSelectedYear('');
  };

  const getFilterSummary = () => {
    let summary = 'Showing ';
    if (filterType === 'all') summary += 'all campaigns';
    else if (filterType === 'active') summary += 'active campaigns';
    else if (filterType === 'closed') summary += 'closed/expired campaigns';
    else if (filterType === 'completed') summary += 'completed campaigns';
    
    if (selectedMonth) {
      const monthName = months.find(m => m.value === selectedMonth)?.label;
      summary += ` • ${monthName}`;
    }
    if (selectedYear) summary += ` ${selectedYear}`;
    
    return summary;
  };

  const getStatusColor = (status: string, isExpired: boolean) => {
    if (isExpired) return '#FF9800';
    switch (status) {
      case 'ACTIVE':
        return '#4CAF50';
      case 'COMPLETED':
        return '#2196F3';
      case 'CLOSED':
        return '#9E9E9E';
      case 'CANCELLED':
        return '#F44336';
      default:
        return '#757575';
    }
  };

  const getStatusText = (campaign: VolunteerCampaign) => {
    if (campaign.isExpired) return 'EXPIRED';
    if (campaign.status === 'ACTIVE' && campaign.targetAmount && campaign.raisedAmount >= campaign.targetAmount) {
      return 'TARGET REACHED';
    }
    return campaign.status;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-KE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  const formatDateShort = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString('en-KE', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit'
      });
    } catch (error) {
      return '-';
    }
  };

  const calculateDays = () => {
    if (!startDate || !endDate) return 0;
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const calculateStats = () => {
    const totalRaised = filteredCampaigns.reduce((sum, c) => sum + c.raisedAmount, 0);
    const activeCount = filteredCampaigns.filter(c => c.status === 'ACTIVE' && !c.isExpired).length;
    const completedCount = filteredCampaigns.filter(c => c.status === 'COMPLETED').length;
    return { totalRaised, activeCount, completedCount };
  };

  const stats = calculateStats();

  const toggleCampaign = (campaignId: string) => {
    setExpandedCampaignId(expandedCampaignId === campaignId ? null : campaignId);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header: phone only, desktop header comes from the layout */}
      {!isDesktop && (
        <View style={styles.headerContainer}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Image 
              source={require('../../../assets/images/logo.png')} 
              style={styles.logo} 
            />
            <Text style={styles.logoText}>
              MAN<Text style={{ color: '#4CAF50' }}>POWER</Text>
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.backToHome}>← Back</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView 
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>Volunteer Campaigns</Text>
            {!!groupName && <Text style={styles.subtitle} numberOfLines={1}>{groupName}</Text>}
          </View>

          <TouchableOpacity
            style={styles.createToggleButton}
            onPress={() => setShowCreateForm(!showCreateForm)}
            activeOpacity={0.85}
          >
            <Ionicons name={showCreateForm ? 'close-circle' : 'add-circle'} size={18} color="#1565C0" />
            <Text style={styles.createToggleText}>
              {showCreateForm ? 'Cancel' : isDesktop ? 'Create New Campaign' : 'New'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* CREATE CAMPAIGN FORM */}
        {showCreateForm && (
        <View style={styles.formCard}>
          {true && (
            <View style={styles.formBody}>
              <Text style={styles.label}>Campaign Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., School Building Fund - March 2024"
                placeholderTextColor="#999"
                value={campaignName}
                onChangeText={setCampaignName}
                maxLength={200}
              />

              <Text style={styles.label}>Description / Purpose</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Describe what this campaign is for..."
                placeholderTextColor="#999"
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />

              <Text style={styles.label}>Target Amount (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter target amount"
                placeholderTextColor="#999"
                value={targetAmount}
                onChangeText={setTargetAmount}
                keyboardType="numeric"
              />

              <Text style={styles.label}>Start Date *</Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#999"
                value={startDate}
                onChangeText={setStartDate}
              />

              <Text style={styles.label}>End Date *</Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#999"
                value={endDate}
                onChangeText={setEndDate}
              />

              {!!startDate && !!endDate && (
                <View style={styles.durationPreview}>
                  <Text style={styles.durationText}>
                    📅 Duration: {calculateDays()} days
                  </Text>
                </View>
              )}

              <TouchableOpacity
                style={[
                  styles.createButton,
                  (!campaignName.trim() || !startDate || !endDate || submitting) && styles.disabledButton
                ]}
                onPress={handleCreateCampaign}
                disabled={!campaignName.trim() || !startDate || !endDate || submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.createButtonText}>
                    Create Campaign {targetAmount ? `(KES ${parseFloat(targetAmount).toLocaleString()})` : ''}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
        )}

                {/* STATS */}
        <View style={styles.statsCard}>
          <View style={styles.statCol}>
            <Text style={styles.statValue}>{filteredCampaigns.length}</Text>
            <Text style={styles.statLabel}>Campaigns</Text>
          </View>
          <View style={[styles.statCol, styles.statDivider]}>
            <Text style={styles.statValue}>{stats.activeCount}</Text>
            <Text style={styles.statLabel}>Active</Text>
          </View>
          <View style={[styles.statCol, styles.statDivider]}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {stats.totalRaised.toLocaleString()}
            </Text>
            <Text style={styles.statLabel}>Raised (KES)</Text>
          </View>
        </View>

                {/* CAMPAIGN HISTORY SECTION */}
        <View style={styles.historySection}>
          <View style={styles.historyHeader}>
            <Text style={styles.historyTitle}>Campaigns</Text>
            {(filterType !== 'all' || !!selectedMonth || !!selectedYear) && (
              <TouchableOpacity onPress={resetFilters}>
                <Text style={styles.resetButtonText}>Reset</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.chipRow}>
            {(['all', 'active', 'closed', 'completed'] as FilterType[]).map((type) => (
              <TouchableOpacity
                key={type}
                style={[styles.filterButton, filterType === type && styles.filterButtonActive]}
                onPress={() => setFilterType(type)}
              >
                <Text style={[styles.filterButtonText, filterType === type && styles.filterButtonTextActive]}>
                  {type.charAt(0).toUpperCase() + type.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.pickerRow}>
            <View style={styles.pickerBox}>
              <Picker selectedValue={selectedMonth} onValueChange={setSelectedMonth} style={styles.picker}>
                <Picker.Item label="All months" value="" />
                {months.map((m) => (
                  <Picker.Item key={m.value} label={m.label} value={m.value} />
                ))}
              </Picker>
            </View>
            <View style={styles.pickerBox}>
              <Picker selectedValue={selectedYear} onValueChange={setSelectedYear} style={styles.picker}>
                <Picker.Item label="All years" value="" />
                {years.map((y) => (
                  <Picker.Item key={y} label={y} value={y} />
                ))}
              </Picker>
            </View>
          </View>

          {/* Campaigns List */}
          {loading ? (
            <ActivityIndicator size="large" color="#2E7D32" style={styles.loader} />
          ) : filteredCampaigns.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📭</Text>
              <Text style={styles.emptyText}>No campaigns found</Text>
              {(filterType !== 'all' || !!selectedMonth || !!selectedYear) && (
                <TouchableOpacity onPress={resetFilters}>
                  <Text style={styles.resetFilterText}>Clear filters</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            filteredCampaigns.map((campaign) => (
              <View key={campaign.id} style={styles.campaignContainer}>
                <View style={styles.campaignCard}>
                  <View style={styles.cardTopRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.campaignName} numberOfLines={1}>{campaign.campaignName}</Text>
                      <Text style={styles.raisedAmount}>
                        KES {campaign.raisedAmount.toLocaleString()}
                        <Text style={styles.targetAmount}>
                          {campaign.targetAmount ? `  of ${campaign.targetAmount.toLocaleString()}` : ''}
                          {'  ·  '}
                          {campaign.progress > 0 && campaign.progress < 1 ? '<1%' : `${Math.round(campaign.progress)}%`}
                        </Text>
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: getStatusColor(campaign.status, campaign.isExpired) + '20' },
                      ]}
                    >
                      <Text style={[styles.statusText, { color: getStatusColor(campaign.status, campaign.isExpired) }]}>
                        {getStatusText(campaign)}
                      </Text>
                    </View>

                    <TouchableOpacity style={styles.moreBtn} onPress={() => setMenuCampaign(campaign)}>
                      <Ionicons name="ellipsis-horizontal" size={18} color="#555" />
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.chevronBtn} onPress={() => toggleCampaign(campaign.id)}>
                      <Ionicons
                        name={expandedCampaignId === campaign.id ? 'chevron-up' : 'chevron-down'}
                        size={20}
                        color="#666"
                      />
                    </TouchableOpacity>
                  </View>

                  {expandedCampaignId === campaign.id && (
                    <View style={styles.cardDetails}>
                      <Text style={styles.campaignDate}>
                        {formatDate(campaign.startDate)} - {formatDate(campaign.endDate)}
                      </Text>

                      {!!campaign.description && (
                        <Text style={styles.campaignDescription}>{campaign.description}</Text>
                      )}

                      <View style={styles.progressBarContainer}>
                        <View
                          style={[
                            styles.progressBar,
                            {
                              width: `${Math.min(campaign.progress, 100)}%`,
                              backgroundColor: campaign.progress >= 100 ? '#4CAF50' : '#2196F3',
                            },
                          ]}
                        />
                      </View>

                      <View style={styles.cardBottomRow}>
                        <View style={styles.metaItem}>
                          <Ionicons name="people-outline" size={14} color="#4CAF50" />
                          <Text style={styles.footerText}>{campaign.contributorCount} contributors</Text>
                        </View>
                        <View style={styles.metaItem}>
                          <Ionicons name="time-outline" size={14} color="#FF9800" />
                          <Text style={styles.footerText}>
                            {campaign.isExpired
                              ? 'Expired'
                              : campaign.status === 'ACTIVE'
                                ? `${campaign.daysRemaining} day${campaign.daysRemaining === 1 ? '' : 's'} left`
                                : 'Closed'}
                          </Text>
                        </View>
                      </View>
                    </View>
                  )}
                </View>

                {/* Expanded Contributions Section */}
                {expandedCampaignId === campaign.id && (
                  <View style={styles.contributionsContainer}>
                    <View style={styles.contributionsHeader}>
                      <Text style={styles.contributionsTitle}>
                        Contributions ({campaign.contributions?.length || 0})
                      </Text>
                      <Text style={styles.contributionsTotal}>
                        Total: KES {campaign.contributions?.reduce((sum, c) => sum + c.amount, 0).toLocaleString() || 0}
                      </Text>
                    </View>

                    {!campaign.contributions || campaign.contributions.length === 0 ? (
                      <Text style={styles.noContributionsText}>No contributions yet</Text>
                    ) : (
                      campaign.contributions.map((contribution, index) => (
                        <View key={contribution.id || index} style={styles.contributionRow}>
                          <View style={styles.contributionInfo}>
                            <Text style={styles.contributionMember}>
                              {contribution.member?.firstName} {contribution.member?.lastName}
                            </Text>
                            <Text style={styles.contributionDate}>
                              {formatDateShort(contribution.contributionDate || contribution.createdOn)}
                            </Text>
                          </View>
                          <View style={styles.contributionAmount}>
                            <Text style={styles.contributionAmountText}>
                              KES {contribution.amount.toLocaleString()}
                            </Text>
                            {!!contribution.description && (
                              <Text style={styles.contributionDesc} numberOfLines={1}>
                                {contribution.description}
                              </Text>
                            )}
                          </View>
                        </View>
                      ))
                    )}
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <Modal visible={!!menuCampaign} transparent animationType="fade" onRequestClose={() => setMenuCampaign(null)}>
        <TouchableOpacity style={styles.popupOverlay} activeOpacity={1} onPress={() => setMenuCampaign(null)}>
          <View style={styles.menuCard}>
            <Text style={styles.menuTitle} numberOfLines={1}>{menuCampaign?.campaignName}</Text>

            {menuCampaign?.status === 'ACTIVE' && !menuCampaign?.isExpired ? (
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  const c = menuCampaign;
                  setMenuCampaign(null);
                  router.push({
                    pathname: '/(groupadmin)/record-volunteer-payment',
                    params: { campaignId: c.id, campaignName: c.campaignName },
                  });
                }}
              >
                <Ionicons name="cash-outline" size={20} color="#4CAF50" />
                <Text style={styles.menuItemText}>Record cash payment</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.menuEmpty}>This campaign is closed. No actions available.</Text>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={closePopup}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>{popup?.title}</Text>
            <Text style={styles.popupMessage}>{popup?.message}</Text>
            <TouchableOpacity style={styles.popupBtnFull} onPress={closePopup}>
              <Text style={styles.popupBtnText}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  container: { padding: 16, paddingBottom: 100 },
  title: { fontSize: 20, fontWeight: 'bold', color: '#1565C0', textAlign: 'left' },
  subtitle: { fontSize: 12, color: '#666', textAlign: 'left', marginTop: 1 },

  // Create form
    formCard: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
    elevation: 1,
  },
    createToggleButton: {
    backgroundColor: '#E3F2FD',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BBDEFB',
  },
  createToggleText: { color: '#1565C0', fontWeight: '700', fontSize: 15, marginLeft: 8 },
  formBody: { marginTop: 14 },
  label: { fontWeight: 'bold', marginBottom: 6, color: '#333', fontSize: 14 },
  input: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 11,
    marginBottom: 14,
    borderColor: '#ddd',
    borderWidth: 1,
    fontSize: 15,
    color: '#333',
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  durationPreview: { backgroundColor: '#E8F5E9', padding: 10, borderRadius: 6, marginBottom: 14 },
  durationText: { fontSize: 14, color: '#2E7D32', fontWeight: '600', textAlign: 'center' },
  createButton: {
    backgroundColor: '#2E7D32',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  disabledButton: { backgroundColor: '#81C784' },
  createButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },

  // Stats
  statsCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 10,
    marginBottom: 12,
    elevation: 1,
  },
  statCol: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  statDivider: { borderLeftWidth: 1, borderLeftColor: '#ECEFF1' },
  statValue: { fontSize: 18, fontWeight: 'bold', color: '#263238' },
  statLabel: { fontSize: 11, color: '#78909C', marginTop: 1 },

  // History + filters
  historySection: {
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    elevation: 1,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  historyTitle: { fontSize: 16, fontWeight: 'bold', color: '#1565C0' },
  resetButtonText: { fontSize: 13, color: '#F44336', fontWeight: '600' },
  chipRow: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  filterButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    backgroundColor: '#F1F3F4',
    borderRadius: 8,
  },
  filterButtonActive: { backgroundColor: '#E3F2FD', borderWidth: 1, borderColor: '#90CAF9' },
  filterButtonText: { fontSize: 12, fontWeight: '600', color: '#546E7A' },
  filterButtonTextActive: { color: '#1565C0' },
  pickerRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  pickerBox: {
    flex: 1,
    height: 38,
    justifyContent: 'center',
    backgroundColor: '#F8F9FA',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    overflow: 'hidden',
  },
  picker: { height: 38, fontSize: 13 },

  loader: { marginVertical: 20 },
  emptyState: { alignItems: 'center', padding: 30 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyText: { fontSize: 14, color: '#666', marginBottom: 8 },
  resetFilterText: { fontSize: 13, color: '#2196F3', fontWeight: '600' },

  // Campaign card
  campaignContainer: { marginBottom: 10 },
  campaignCard: {
    backgroundColor: '#fff',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E3E8EC',
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardDetails: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#EEF1F3' },
  moreBtn: {
    height: 28,
    width: 32,
    borderRadius: 8,
    backgroundColor: '#F1F3F4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronBtn: { padding: 2 },
  menuCard: { width: '85%', maxWidth: 340, backgroundColor: '#fff', borderRadius: 16, paddingVertical: 8 },
  menuTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  menuItemText: { fontSize: 15, color: '#333' },
  menuEmpty: { fontSize: 13, color: '#78909C', padding: 16, textAlign: 'center' },
  campaignName: { flex: 1, fontSize: 15, fontWeight: 'bold', color: '#263238' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  statusText: { fontSize: 10, fontWeight: 'bold' },
  campaignDate: { fontSize: 11, color: '#78909C', marginTop: 2 },
  campaignDescription: { fontSize: 12, color: '#607D8B', marginTop: 4 },
  progressBarContainer: {
    height: 6,
    backgroundColor: '#E8ECEF',
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 10,
  },
  progressBar: { height: '100%', borderRadius: 3 },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  raisedAmount: { fontSize: 13, fontWeight: 'bold', color: '#2E7D32' },
  targetAmount: { fontSize: 12, fontWeight: 'normal', color: '#78909C' },
  progressPercentage: { fontSize: 12, fontWeight: 'bold', color: '#2196F3' },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#EEF1F3',
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  footerText: { fontSize: 12, color: '#607D8B' },
  recordPaymentButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#4CAF50',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  recordPaymentButtonText: { color: '#fff', fontWeight: '600', fontSize: 12 },

  // Contributions
  contributionsContainer: {
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    padding: 12,
    marginTop: 6,
    marginHorizontal: 6,
  },
  contributionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  contributionsTitle: { fontSize: 13, fontWeight: '600', color: '#333' },
  contributionsTotal: { fontSize: 13, fontWeight: 'bold', color: '#2E7D32' },
  noContributionsText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    paddingVertical: 12,
    fontStyle: 'italic',
  },
  contributionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  contributionInfo: { flex: 1 },
  contributionMember: { fontSize: 12, fontWeight: '500', color: '#333', marginBottom: 2 },
  contributionDate: { fontSize: 10, color: '#666' },
  contributionAmount: { alignItems: 'flex-end' },
  contributionAmountText: { fontSize: 12, fontWeight: 'bold', color: '#2E7D32' },
  contributionDesc: { fontSize: 10, color: '#666', marginTop: 2 },

  // Popup modal
  popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popupCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000', marginBottom: 8, textAlign: 'center' },
  popupMessage: { fontSize: 14, color: '#333', textAlign: 'center', marginBottom: 16, lineHeight: 20 },
  popupBtnFull: { backgroundColor: '#1976D2', paddingVertical: 11, borderRadius: 8, alignItems: 'center' },
  popupBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 14 },
    titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
});