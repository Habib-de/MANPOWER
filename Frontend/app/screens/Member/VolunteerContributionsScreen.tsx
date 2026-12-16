import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Modal,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MemberBottomNav from '../../components/MemberBottomNav';
import { Ionicons } from '@expo/vector-icons';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';

// 👉 Route of your My Contributions screen. Change this if your file name is different.
const CONTRIBUTE_ROUTE = '/(member)/mycontributions';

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
  contributions: VolunteerContribution[];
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

function VolunteerContributionsScreen() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [memberId, setMemberId] = useState<string>('');
  const [groupId, setGroupId] = useState<string>('');
  const [groupName, setGroupName] = useState<string>('');
  const [memberCache, setMemberCache] = useState<MemberCache>({});

  // ========== STATE FOR CAMPAIGNS ==========
  const [campaigns, setCampaigns] = useState<VolunteerCampaign[]>([]);
  const [filteredCampaigns, setFilteredCampaigns] = useState<VolunteerCampaign[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);

  // Filter states
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [showFilterModal, setShowFilterModal] = useState(false);

  const [availableYears, setAvailableYears] = useState<string[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');

  const ALL_MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const goContribute = () => router.push(CONTRIBUTE_ROUTE as any);

  const fetchMemberData = async () => {
    try {
      const storedId = await AsyncStorage.getItem('userId');
      const storedGroupId = await AsyncStorage.getItem('userGroupId');
      const storedGroupName = await AsyncStorage.getItem('userGroupName');
      const storedFirstName = await AsyncStorage.getItem('userFirstName');
      const storedLastName = await AsyncStorage.getItem('userLastName');

      if (storedId) setMemberId(storedId);
      if (storedGroupId) setGroupId(storedGroupId);
      if (storedGroupName) setGroupName(storedGroupName);

      const cacheStr = await AsyncStorage.getItem('memberCache');
      if (cacheStr) {
        setMemberCache(JSON.parse(cacheStr));
      } else if (storedId && storedFirstName && storedLastName) {
        const initialCache: MemberCache = {
          [storedId]: { id: storedId, firstName: storedFirstName, lastName: storedLastName },
        };
        setMemberCache(initialCache);
        await AsyncStorage.setItem('memberCache', JSON.stringify(initialCache));
      }
    } catch (error) {
      console.error('Error fetching member data:', error);
    }
  };

  // ========== Helper function to get member name ==========
  const getMemberName = async (mId: string) => {
    if (memberCache[mId]) return memberCache[mId];

    const currentUserId = await AsyncStorage.getItem('userId');
    if (currentUserId === mId) {
      const firstName = await AsyncStorage.getItem('userFirstName');
      const lastName = await AsyncStorage.getItem('userLastName');
      if (firstName && lastName) {
        const member = { id: mId, firstName, lastName };
        const updatedCache = { ...memberCache, [mId]: member };
        setMemberCache(updatedCache);
        await AsyncStorage.setItem('memberCache', JSON.stringify(updatedCache));
        return member;
      }
    }

    try {
      const response = await fetch(`${BASE_URL}/members/${mId}`);
      if (response.ok) {
        const memberData = await response.json();
        const member = {
          id: memberData.id,
          firstName: memberData.firstName || 'Unknown',
          lastName: memberData.lastName || 'Member',
        };
        const updatedCache = { ...memberCache, [mId]: member };
        setMemberCache(updatedCache);
        await AsyncStorage.setItem('memberCache', JSON.stringify(updatedCache));
        return member;
      }
    } catch (error) {
      console.error(`Error fetching member ${mId}:`, error);
    }

    return null;
  };

  // ========== Fetch campaigns with member names ==========
  const fetchVolunteerCampaigns = async () => {
    try {
      if (!groupId) {
        setLoading(false);
        return;
      }

      const campaignsResponse = await fetch(`${BASE_URL}/volunteer-campaigns/group/${groupId}`);
      if (!campaignsResponse.ok) throw new Error('Failed to fetch campaigns');

      const allCampaigns: VolunteerCampaign[] = await campaignsResponse.json();

      const campaignsWithContributions = await Promise.all(
        allCampaigns.map(async (campaign) => {
          try {
            const contributionsResponse = await fetch(
              `${BASE_URL}/volunteer-contributions/campaign/${campaign.id}`
            );

            if (contributionsResponse.ok) {
              const contributions = await contributionsResponse.json();

              const enhancedContributions = await Promise.all(
                contributions.map(async (c: any) => {
                  const member = await getMemberName(c.memberId);

                  if (member) {
                    return {
                      ...c,
                      member: { id: c.memberId, firstName: member.firstName, lastName: member.lastName },
                    };
                  }

                  // Fallback: extract from description
                  let firstName = 'Unknown';
                  let lastName = 'Member';

                  if (c.description) {
                    const match = c.description.match(/volunteer_([^\s|]+)/);
                    if (match && match[1]) {
                      const nameParts = match[1].split('_');
                      if (nameParts.length >= 2) {
                        firstName = nameParts[0];
                        lastName = nameParts.slice(1).join(' ');
                      } else {
                        firstName = nameParts[0];
                        lastName = '';
                      }
                    }
                  }

                  return { ...c, member: { id: c.memberId, firstName, lastName } };
                })
              );

              const totalRaised = enhancedContributions.reduce((sum: number, c: any) => sum + (c.amount || 0), 0);
              const uniqueContributors = new Set(enhancedContributions.map((c: any) => c.memberId)).size;
              const totalContributions = enhancedContributions.length;
              const progress = campaign.targetAmount && campaign.targetAmount > 0
                ? (totalRaised / campaign.targetAmount) * 100
                : 0;

              return {
                ...campaign,
                contributions: enhancedContributions,
                raisedAmount: totalRaised,
                contributorCount: uniqueContributors,
                totalContributions,
                progress,
              };
            }
          } catch (error) {
            console.error(`Error fetching contributions for campaign ${campaign.id}:`, error);
          }
          return { ...campaign, contributions: [] };
        })
      );

      campaignsWithContributions.sort(
        (a, b) => new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime()
      );

      setCampaigns(campaignsWithContributions);
      setFilteredCampaigns(campaignsWithContributions);
      extractAvailableYears(campaignsWithContributions);
    } catch (error) {
      console.error('Error fetching volunteer campaigns:', error);
      Alert.alert('Error', 'Failed to load volunteer campaigns.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const extractAvailableYears = (list: VolunteerCampaign[]) => {
    const yearsSet = new Set<string>();
    yearsSet.add(new Date().getFullYear().toString());

    list.forEach((campaign) => {
      try {
        const date = new Date(campaign.startDate);
        if (!isNaN(date.getTime())) yearsSet.add(date.getFullYear().toString());
      } catch (error) {
        console.error('Error parsing date:', error);
      }
    });

    setAvailableYears(Array.from(yearsSet).sort((a, b) => parseInt(b) - parseInt(a)));
  };

  // ========== Apply filters to campaigns ==========
  const applyFilters = () => {
    let filtered = [...campaigns];

    switch (filterType) {
      case 'active':
        filtered = filtered.filter((c) => c.status === 'ACTIVE' && !c.isExpired);
        break;
      case 'closed':
        filtered = filtered.filter((c) => c.status === 'CLOSED' || c.isExpired);
        break;
      case 'completed':
        filtered = filtered.filter((c) => c.status === 'COMPLETED');
        break;
      default:
        break;
    }

    if (selectedMonth !== 'all') {
      filtered = filtered.filter((campaign) => {
        const date = new Date(campaign.startDate);
        return date.toLocaleString('en-US', { month: 'long' }) === selectedMonth;
      });
    }

    if (selectedYear !== 'all') {
      filtered = filtered.filter((campaign) => {
        const date = new Date(campaign.startDate);
        return date.getFullYear().toString() === selectedYear;
      });
    }

    setFilteredCampaigns(filtered);
    setShowFilterModal(false);
  };

  const resetFilters = () => {
    setFilterType('all');
    setSelectedMonth('all');
    setSelectedYear('all');
    setFilteredCampaigns(campaigns);
    setShowFilterModal(false);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchVolunteerCampaigns();
    resetFilters();
  };

  useEffect(() => {
    fetchMemberData();
  }, []);

  useEffect(() => {
    if (groupId) fetchVolunteerCampaigns();
  }, [groupId]);

  // ========== Helper functions ==========
  const getStatusColor = (status: string, isExpired: boolean) => {
    if (isExpired) return '#FF9800';
    switch (status) {
      case 'ACTIVE': return '#4CAF50';
      case 'COMPLETED': return '#2196F3';
      case 'CLOSED': return '#9E9E9E';
      case 'CANCELLED': return '#F44336';
      default: return '#757575';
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
    try {
      return new Date(dateString).toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (error) {
      return 'Invalid Date';
    }
  };

  const formatDateShort = (dateString: string) => {
    try {
      return new Date(dateString).toLocaleDateString('en-KE', { day: '2-digit', month: '2-digit', year: '2-digit' });
    } catch (error) {
      return '-';
    }
  };

  const formatProgress = (p: number) =>
    p < 0.01 ? '< 0.01%' : p < 0.1 ? p.toFixed(2) + '%' : p.toFixed(1) + '%';

  const hasActiveFilters = filterType !== 'all' || selectedMonth !== 'all' || selectedYear !== 'all';

  const getFilterSummary = () => {
    let summary = filterType !== 'all'
      ? `${filterType.charAt(0).toUpperCase() + filterType.slice(1)} campaigns`
      : 'All campaigns';

    if (selectedMonth !== 'all' && selectedYear !== 'all') summary += ` • ${selectedMonth} ${selectedYear}`;
    else if (selectedMonth !== 'all') summary += ` • Month: ${selectedMonth}`;
    else if (selectedYear !== 'all') summary += ` • Year: ${selectedYear}`;

    return summary;
  };

  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId) || null;
  const cardWidth: any = isDesktop ? '32.3%' : '100%';

  const totalRaised = filteredCampaigns.reduce((sum, c) => sum + c.raisedAmount, 0);
  const activeCount = filteredCampaigns.filter((c) => c.status === 'ACTIVE' && !c.isExpired).length;

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#388E3C" />
        <Text style={styles.loadingText}>Loading volunteer campaigns...</Text>
      </SafeAreaView>
    );
  }

  const renderFilterChip = (label: string, selected: boolean, onPress: () => void, key?: string) => (
    <TouchableOpacity
      key={key || label}
      style={[styles.filterOption, selected && styles.filterOptionSelected]}
      onPress={onPress}
    >
      <Text style={[styles.filterOptionText, selected && styles.filterOptionTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );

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
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#388E3C']} />}
      >
        <View style={[styles.contentContainer, isDesktop && styles.contentDesktop]}>
          {/* Summary row */}
          <View style={styles.statRow}>
            <View style={[styles.statCard, styles.tintGreen, isDesktop ? styles.statThird : styles.statHalf]}>
              <Text style={styles.statTitle}>Volunteer Campaigns</Text>
              <Text style={styles.statSub} numberOfLines={1}>{groupName || 'Group'}</Text>
            </View>

            <View style={[styles.statCard, styles.tintBlue, isDesktop ? styles.statThird : styles.statHalf]}>
              <Text style={styles.statTitle}>{filteredCampaigns.length} total</Text>
              <Text style={styles.statSub}>{activeCount} active</Text>
            </View>

            <View style={[styles.statCard, styles.tintGold, isDesktop ? styles.statThird : styles.statFull]}>
              <Text style={styles.statSub}>Total Raised</Text>
              <Text style={styles.statAmount}>KES {totalRaised.toLocaleString()}</Text>
            </View>
          </View>

          {/* Actions: Contribute + Filter */}
          <View style={styles.actionRow}>
            <TouchableOpacity style={[styles.contributeBtn, styles.actionFlex]} onPress={goContribute}>
              <Text style={styles.contributeBtnText}>🤝 Contribute</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.filterButton, styles.actionFlex]} onPress={() => setShowFilterModal(true)}>
              <Ionicons name="filter" size={14} color="#2E7D32" />
              <Text style={styles.filterButtonText}>Filter</Text>
              {hasActiveFilters && <View style={styles.activeFilterIndicator} />}
            </TouchableOpacity>
          </View>
          <Text style={styles.filterSummary} numberOfLines={1}>{getFilterSummary()}</Text>

          {/* Campaigns List */}
          {filteredCampaigns.length === 0 ? (
            <View style={[styles.glassBox, styles.emptyState]}>
              <Text style={styles.emptyIcon}>📭</Text>
              <Text style={styles.emptyTitle}>No Campaigns Found</Text>
              <Text style={styles.emptyText}>
                {hasActiveFilters ? 'Try adjusting your filters' : 'No volunteer campaigns have been created yet'}
              </Text>
              {hasActiveFilters && (
                <TouchableOpacity onPress={resetFilters}>
                  <Text style={styles.resetFilterText}>Clear filters</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={styles.cardGrid}>
              {filteredCampaigns.map((campaign) => {
                const statusColor = getStatusColor(campaign.status, campaign.isExpired);
                return (
                  <TouchableOpacity
                    key={campaign.id}
                    style={[styles.campaignCard, { width: cardWidth }]}
                    onPress={() => setSelectedCampaignId(campaign.id)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.campaignHeader}>
                      <Text style={[styles.campaignName, { flex: 1 }]} numberOfLines={1}>
                        {campaign.campaignName}
                      </Text>
                      <View style={[styles.statusBadge, { backgroundColor: statusColor + '20' }]}>
                        <Text style={[styles.statusText, { color: statusColor }]}>{getStatusText(campaign)}</Text>
                      </View>
                    </View>

                    <View style={styles.progressHeader}>
                      <Text style={styles.raisedAmount}>KES {campaign.raisedAmount.toLocaleString()}</Text>
                      <Text style={styles.targetAmount}>
                        {campaign.targetAmount ? formatProgress(campaign.progress) : 'no target'}
                      </Text>
                    </View>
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

                    <View style={styles.campaignFooter}>
                      <View style={styles.footerItem}>
                        <Ionicons name="people-outline" size={13} color="#388E3C" />
                        <Text style={styles.footerText}>{campaign.contributorCount}</Text>
                      </View>
                      <View style={styles.footerItem}>
                        <Ionicons name="time-outline" size={13} color="#FF9800" />
                        <Text style={styles.footerText}>
                          {campaign.isExpired ? 'Expired' : campaign.status === 'ACTIVE' ? `${campaign.daysRemaining} days left` : 'Closed'}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Info Box */}
          <View style={[styles.glassBox, { marginTop: 4 }]}>
            <Text style={styles.infoTitle}>ℹ️ About Volunteer Campaigns</Text>
            <Text style={styles.infoText}>
              • Tap a campaign to view its contributions{'\n'}
              • Active campaigns are open for contributions{'\n'}
              • Your volunteer contributions help the community and boost loan eligibility
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Campaign details popup */}
      <Modal visible={!!selectedCampaign} transparent animationType="fade" onRequestClose={() => setSelectedCampaignId(null)}>
        <View style={styles.popupOverlay}>
          <View style={[styles.popupCard, styles.detailCard]}>
            {selectedCampaign && (() => {
              const c = selectedCampaign;
              const statusColor = getStatusColor(c.status, c.isExpired);
              const isOpen = c.status === 'ACTIVE' && !c.isExpired;
              return (
                <>
                  <ScrollView showsVerticalScrollIndicator={false}>
                    <View style={styles.campaignHeader}>
                      <Text style={[styles.detailName, { flex: 1 }]}>{c.campaignName}</Text>
                      <View style={[styles.statusBadge, { backgroundColor: statusColor + '20' }]}>
                        <Text style={[styles.statusText, { color: statusColor }]}>{getStatusText(c)}</Text>
                      </View>
                    </View>
                    <Text style={styles.campaignDate}>{formatDate(c.startDate)} - {formatDate(c.endDate)}</Text>

                    {!!c.description && <Text style={styles.detailDescription}>{c.description}</Text>}

                    <View style={styles.detailBox}>
                      <View style={styles.progressHeader}>
                        <Text style={styles.raisedAmount}>KES {c.raisedAmount.toLocaleString()}</Text>
                        <Text style={styles.targetAmount}>
                          {c.targetAmount
                            ? `${formatProgress(c.progress)} of KES ${c.targetAmount.toLocaleString()}`
                            : 'no target'}
                        </Text>
                      </View>
                      <View style={styles.progressBarContainer}>
                        <View
                          style={[
                            styles.progressBar,
                            { width: `${Math.min(c.progress, 100)}%`, backgroundColor: c.progress >= 100 ? '#4CAF50' : '#2196F3' },
                          ]}
                        />
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Contributors:</Text>
                        <Text style={styles.detailValue}>{c.contributorCount}</Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Time left:</Text>
                        <Text style={styles.detailValue}>
                          {c.isExpired ? 'Expired' : c.status === 'ACTIVE' ? `${c.daysRemaining} days` : 'Closed'}
                        </Text>
                      </View>
                      {!!c.createdByName && (
                        <View style={styles.detailRow}>
                          <Text style={styles.detailLabel}>Created by:</Text>
                          <Text style={styles.detailValue}>{c.createdByName}</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.contributionsHeader}>
                      <Text style={styles.contributionsTitle}>Contributions ({c.contributions.length})</Text>
                      <Text style={styles.contributionsTotal}>
                        Total: KES {c.contributions.reduce((sum, x) => sum + x.amount, 0).toLocaleString()}
                      </Text>
                    </View>

                    {c.contributions.length === 0 ? (
                      <Text style={styles.noContributionsText}>No contributions yet</Text>
                    ) : (
                      c.contributions.map((contribution, index) => (
                        <View key={contribution.id || index} style={styles.contributionRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.contributionMember}>
                              {contribution.member?.firstName} {contribution.member?.lastName}
                            </Text>
                            <Text style={styles.contributionDate}>
                              {formatDateShort(contribution.contributionDate || contribution.createdOn)}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={styles.contributionAmountText}>KES {contribution.amount.toLocaleString()}</Text>
                            {contribution.description ? (
                              <Text style={styles.contributionDesc} numberOfLines={1}>{contribution.description}</Text>
                            ) : null}
                          </View>
                        </View>
                      ))
                    )}
                  </ScrollView>

                  <View style={styles.popupButtons}>
                    <TouchableOpacity style={[styles.popupBtn, styles.popupCancel]} onPress={() => setSelectedCampaignId(null)}>
                      <Text style={styles.popupCancelText}>Close</Text>
                    </TouchableOpacity>
                    {isOpen && (
                      <TouchableOpacity
                        style={styles.popupBtn}
                        onPress={() => {
                          setSelectedCampaignId(null);
                          goContribute();
                        }}
                      >
                        <Text style={styles.popupOkText}>🤝 Contribute</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>

      {/* Filter Modal (same look as the dividends popup) */}
      <Modal visible={showFilterModal} transparent animationType="fade" onRequestClose={() => setShowFilterModal(false)}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <Text style={styles.popupTitle}>Filter Campaigns</Text>

            <Text style={styles.filterLabel}>Status</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
              {(['all', 'active', 'closed', 'completed'] as FilterType[]).map((type) =>
                renderFilterChip(type.charAt(0).toUpperCase() + type.slice(1), filterType === type, () => setFilterType(type), type)
              )}
            </ScrollView>

            <Text style={styles.filterLabel}>Month</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
              {renderFilterChip('All', selectedMonth === 'all', () => setSelectedMonth('all'), 'm-all')}
              {ALL_MONTHS.map((month) =>
                renderFilterChip(month.substring(0, 3), selectedMonth === month, () => setSelectedMonth(month), month)
              )}
            </ScrollView>

            <Text style={styles.filterLabel}>Year</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
              {renderFilterChip('All', selectedYear === 'all', () => setSelectedYear('all'), 'y-all')}
              {availableYears.map((year) =>
                renderFilterChip(year, selectedYear === year, () => setSelectedYear(year), year)
              )}
            </ScrollView>

            <View style={styles.popupButtons}>
              <TouchableOpacity style={[styles.popupBtn, styles.popupCancel]} onPress={() => setShowFilterModal(false)}>
                <Text style={styles.popupCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.popupBtn} onPress={applyFilters}>
                <Text style={styles.popupOkText}>Apply</Text>
              </TouchableOpacity>
            </View>

            {hasActiveFilters && (
              <TouchableOpacity style={styles.resetButton} onPress={resetFilters}>
                <Text style={styles.resetButtonText}>Reset all filters</Text>
              </TouchableOpacity>
            )}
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
  scrollContent: { paddingBottom: 100 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#E8F5E9' },
  loadingText: { marginTop: 10, fontSize: 16, color: '#388E3C' },

  // Header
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

  // Summary row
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

  // Actions
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  actionFlex: { flex: 1 },
  contributeBtn: { backgroundColor: '#e7eff7', borderWidth: 1, borderColor: '#A5D6A7', paddingVertical: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
contributeBtnText: { color: '#2E7D32', fontWeight: 'bold', fontSize: 13 },
  filterButton: { ...glass, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 8 },
  filterButtonText: { fontSize: 13, fontWeight: '600', color: '#2E7D32', marginLeft: 6 },
  activeFilterIndicator: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#4CAF50', marginLeft: 6 },
  filterSummary: { fontSize: 11, color: '#666', marginBottom: 8, textAlign: 'center' },

  // Empty state
  emptyState: { alignItems: 'center', padding: 30, marginBottom: 8 },
  emptyIcon: { fontSize: 40, marginBottom: 8 },
  emptyTitle: { fontSize: 14, fontWeight: 'bold', color: '#1B5E20', marginBottom: 4 },
  emptyText: { fontSize: 12, color: '#666', textAlign: 'center', marginBottom: 10 },
  resetFilterText: { fontSize: 13, color: '#388E3C', fontWeight: '600' },

  // Campaign cards
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  campaignCard: { ...glass, padding: 10 },
  campaignHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4, gap: 8 },
  campaignName: { fontSize: 13, fontWeight: 'bold', color: '#333' },
  campaignDate: { fontSize: 10, color: '#888', marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  statusText: { fontSize: 10, fontWeight: 'bold' },

  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  raisedAmount: { fontSize: 14, fontWeight: 'bold', color: '#2E7D32' },
  targetAmount: { fontSize: 11, color: '#666' },
  progressBarContainer: { height: 6, backgroundColor: '#E0E0E0', borderRadius: 3, overflow: 'hidden' },
  progressBar: { height: '100%', borderRadius: 3 },

  campaignFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#E0E0E0' },
  footerItem: { flexDirection: 'row', alignItems: 'center' },
  footerText: { fontSize: 11, color: '#666', marginLeft: 4 },


  // Expanded contributions
  contributionsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#E0E0E0' },
  contributionsTitle: { fontSize: 12, fontWeight: '600', color: '#333' },
  contributionsTotal: { fontSize: 12, fontWeight: 'bold', color: '#2E7D32' },
  noContributionsText: { fontSize: 12, color: '#666', textAlign: 'center', paddingVertical: 10, fontStyle: 'italic' },
  contributionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
  contributionMember: { fontSize: 12, fontWeight: '500', color: '#333', marginBottom: 2 },
  contributionDate: { fontSize: 10, color: '#888' },
  contributionAmountText: { fontSize: 12, fontWeight: 'bold', color: '#2E7D32' },
  contributionDesc: { fontSize: 10, color: '#888', marginTop: 2 },

  // Info box
  glassBox: { ...glass, padding: 10 },
  infoTitle: { fontSize: 13, fontWeight: 'bold', color: '#1B5E20', marginBottom: 4 },
  infoText: { fontSize: 11, color: '#555', lineHeight: 16 },

  // Campaign details popup
  detailCard: { maxWidth: 440, maxHeight: '85%' },
  detailName: { fontSize: 16, fontWeight: 'bold', color: '#000000' },
  detailDescription: { fontSize: 13, color: '#555', lineHeight: 18, marginTop: 8 },
  detailBox: { backgroundColor: '#F6FAF6', borderRadius: 10, padding: 10, marginTop: 10, marginBottom: 10 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  detailLabel: { fontSize: 12, color: '#666' },
  detailValue: { fontSize: 12, fontWeight: '600', color: '#333' },

  // Filter popup (same as dividends popup)
  popupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popupCard: { width: '100%', maxWidth: 400, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  popupTitle: { fontSize: 16, fontWeight: 'bold', color: '#000000', marginBottom: 12, textAlign: 'center' },
  filterLabel: { fontSize: 12, fontWeight: '600', color: '#333333', marginBottom: 6, marginTop: 4 },
  filterScroll: { marginBottom: 8, flexGrow: 0 },
  filterOption: { backgroundColor: '#EEF7EE', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, marginRight: 6, borderWidth: 1, borderColor: '#D9ECD9' },
  filterOptionSelected: { backgroundColor: '#388E3C', borderColor: '#388E3C' },
  filterOptionText: { fontSize: 12, color: '#2E7D32' },
  filterOptionTextSelected: { color: '#FFFFFF', fontWeight: 'bold' },
  popupButtons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  popupBtn: { flex: 1, backgroundColor: '#388E3C', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  popupCancel: { backgroundColor: '#EEEEEE' },
  popupOkText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 },
  popupBtnSoft: { backgroundColor: '#E8F5E9', borderWidth: 1, borderColor: '#A5D6A7' },
popupSoftText: { color: '#2E7D32', fontWeight: 'bold', fontSize: 13 },
  popupCancelText: { color: '#000000', fontWeight: 'bold', fontSize: 13 },
  resetButton: { marginTop: 12, alignItems: 'center' },
  resetButtonText: { fontSize: 13, color: '#F44336', textDecorationLine: 'underline' },
});

export default VolunteerContributionsScreen;