import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';

import { API_BASE_URL as BASE_URL, ORCHESTRATOR_URL } from '../../../utils/config';

// ✅ UPDATED: DecisionLog interface with per-application rate fields
interface DecisionLog {
  id: number;
  memberId: string;
  memberName?: string;
  requestedAmount: number;
  loanReason: string;
  finalRecommendation: string;
  finalConfidence: number;
  decisionReasoning: string;
  
  eligibilityAmount: number;
  eligibilityConfidence: number;
  
  loanRisk: string;
  riskProbability: number;
  riskConfidence: number;
  
  sentimentRisk: string;
  sentimentConfidence: number;
  
  contributionDisciplineScore?: number;
  contributionDisciplineLevel?: string;
  hasPendingContributions?: boolean;
  hasOverdueContributions?: boolean;
  pendingContributionCount?: number;
  overdueContributionCount?: number;
  totalPendingAmount?: number;
  totalOverdueAmount?: number;
  totalPenalties?: number;
  contributionFlags?: string[];
  
  memberStatus: string;
  memberRole: string;
  membershipMonths: number;
  
  // ✅ NEW: Per-application interest rate fields
  interestRate?: number;
  interestRateBreakdown?: string[];
  eligibilityUsagePercentage?: number;
  
  // ✅ NEW: Early repayment tracking
  earlyPaymentCount?: number;
  avgDaysEarly?: number;
  
  requiresGuarantor?: boolean;
  dataSource: string;
  processedAt: string;
  
  loanStatus?: string;
  loanId?: string;

  // Human in the loop: what the group admin did with this AI decision
  review?: LoanReviewInfo;
  linkedLoan?: { id: string; status: string };
}

interface LoanReviewInfo {
  id: number;
  loanId: string;
  decisionLogId: number | null;
  reviewerId: string;
  reviewerName?: string;
  aiRecommendation?: string;
  aiConfidence?: number;
  aiRiskLevel?: string;
  humanDecision: 'APPROVE' | 'DECLINE';
  outcome: string; // AGREED_WITH_AI | OVERRIDDEN_TO_DECLINE | OVERTURNED_TO_APPROVE | NO_AI_DECISION
  finalStatus: string;
  reason?: string | null;
  reviewedAt: string | number;
}

type ReviewFilter = 'ALL' | 'AWAITING_REVIEW' | 'AGREED_WITH_AI' | 'OVERRIDDEN_TO_DECLINE' | 'OVERTURNED_TO_APPROVE';

interface HumanState {
  key: string;
  icon: string;
  label: string;
  detail: string;
  color: string;
}

// Works out what the human side of an AI decision looks like right now
const getHumanState = (log: DecisionLog): HumanState => {
  const review = log.review;
  if (review) {
    const verb = review.humanDecision === 'APPROVE' ? 'approved' : 'declined';
    switch (review.outcome) {
      case 'AGREED_WITH_AI':
        return { key: 'AGREED_WITH_AI', icon: '✅', label: `Admin agreed — ${verb}`, detail: 'The admin confirmed the AI decision.', color: '#10B981' };
      case 'OVERRIDDEN_TO_DECLINE':
        return { key: 'OVERRIDDEN_TO_DECLINE', icon: '🔻', label: 'Admin overrode AI — declined', detail: 'The AI approved, the admin declined.', color: '#F59E0B' };
      case 'OVERTURNED_TO_APPROVE':
        return { key: 'OVERTURNED_TO_APPROVE', icon: '🔺', label: 'Admin overturned AI — approved', detail: 'The AI rejected, the admin approved.', color: '#F59E0B' };
      default:
        return { key: 'NO_AI_DECISION', icon: '👤', label: `Admin ${verb}`, detail: 'There was no AI decision to compare with.', color: '#64748B' };
    }
  }

  const status = log.linkedLoan?.status;
  if (status === 'PENDING_ADMIN_REVIEW') {
    return { key: 'AWAITING_REVIEW', icon: '⏳', label: 'Awaiting admin review', detail: 'No money moves until the admin decides.', color: '#3B82F6' };
  }
  if (status === 'PENDING_GUARANTOR') {
    return { key: 'AWAITING_GUARANTOR', icon: '🤝', label: 'Awaiting guarantor', detail: 'The guarantor has not responded yet.', color: '#64748B' };
  }
  if (status) {
    return {
      key: 'NO_REVIEW_ON_RECORD',
      icon: '📄',
      label: 'No admin review on record',
      detail: `The loan is ${status.replace(/_/g, ' ')}. This happened before admin review was introduced, or a guarantor declined.`,
      color: '#64748B',
    };
  }
  return { key: 'NO_APPLICATION', icon: '—', label: 'No loan application', detail: 'No loan was created from this AI decision yet.', color: '#94A3B8' };
};

const REVIEW_FILTERS: Array<{ key: ReviewFilter; label: string }> = [
  { key: 'ALL', label: 'Any admin outcome' },
  { key: 'AWAITING_REVIEW', label: '⏳ Awaiting' },
  { key: 'AGREED_WITH_AI', label: '✅ Agreed' },
  { key: 'OVERRIDDEN_TO_DECLINE', label: '🔻 Overridden' },
  { key: 'OVERTURNED_TO_APPROVE', label: '🔺 Overturned' },
];

const MiniChip = ({ text, color, bg }: { text: string; color: string; bg?: string }) => (
  <View style={[styles.miniChip, { backgroundColor: bg || '#F1F5F9' }]}>
    <Text style={[styles.miniChipText, { color }]} numberOfLines={1}>{text}</Text>
  </View>
);

// Cache for member names and discipline data
const memberNameCache: Record<string, string> = {};
const disciplineCache: Record<string, any> = {};

export default function DecisionLogsScreen() {
  const router = useRouter();
  const [decisionLogs, setDecisionLogs] = useState<DecisionLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedLog, setSelectedLog] = useState<DecisionLog | null>(null);
  const [isDetailModalVisible, setIsDetailModalVisible] = useState(false);
  const [groupAdminId, setGroupAdminId] = useState<string | null>(null);
  const [userGroupId, setUserGroupId] = useState<string | null>(null);
  
  const [filterDecision, setFilterDecision] = useState<'ALL' | 'APPROVE' | 'REJECT' | 'APPROVE_WITH_CAUTION'>('ALL');
  const [filterDiscipline, setFilterDiscipline] = useState<'ALL' | 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR' | 'CRITICAL'>('ALL');
  const [filterReview, setFilterReview] = useState<ReviewFilter>('ALL');
  const [reviewDataError, setReviewDataError] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

  const { width } = useWindowDimensions();
  const isWide = width >= 768;
  const cardWidth: any = isWide ? '49.3%' : '100%';

  // Phone: each filter group scrolls sideways. Desktop: groups wrap across the width.
  const renderChipRow = (key: string, children: React.ReactNode) =>
    isWide ? (
      <View key={key} style={styles.chipGroupWide}>{children}</View>
    ) : (
      <ScrollView key={key} horizontal showsHorizontalScrollIndicator={false} style={styles.disciplineFilterRow}>
        {children}
      </ScrollView>
    );

  const getDisciplineColor = (score?: number, level?: string) => {
    if (level === 'EXCELLENT' || (score && score >= 80)) return '#4CAF50';
    if (level === 'GOOD' || (score && score >= 65)) return '#8BC34A';
    if (level === 'FAIR' || (score && score >= 50)) return '#FFC107';
    if (level === 'POOR' || (score && score >= 35)) return '#FF9800';
    return '#F44336';
  };

  const getRiskColor = (risk: string) => {
    switch (risk?.toUpperCase()) {
      case 'VERY LOW': case 'VERY_LOW': return '#4CAF50';
      case 'LOW': return '#8BC34A';
      case 'MEDIUM': return '#FFC107';
      case 'HIGH': return '#FF9800';
      case 'VERY HIGH': case 'VERY_HIGH': return '#F44336';
      default: return '#666';
    }
  };

  const getDecisionColor = (decision: string) => {
    if (decision?.includes('REJECT')) return '#F44336';
    if (decision?.includes('CAUTION')) return '#FF9800';
    if (decision?.includes('APPROVE')) return '#4CAF50';
    return '#666';
  };

  // ✅ UPDATED: Get interest rate with priority
  const getInterestRate = (log: DecisionLog): string => {
    if (log.interestRate && log.interestRate > 0) return `${log.interestRate}%`;
    const risk = log.loanRisk?.toUpperCase() || '';
    if (risk.includes('VERY LOW')) return '7.5%';
    if (risk.includes('LOW')) return '9.0%';
    if (risk.includes('MEDIUM')) return '10.0%';
    if (risk.includes('HIGH')) return '13.0%';
    if (risk.includes('VERY HIGH')) return '15.0%';
    return '10.0%';
  };

  // ✅ NEW: Get usage color
  const getUsageColor = (usagePercent?: number): string => {
    if (!usagePercent) return '#666';
    if (usagePercent > 80) return '#F44336';
    if (usagePercent > 60) return '#FF9800';
    if (usagePercent > 40) return '#FFC107';
    return '#4CAF50';
  };

  const fetchMemberName = async (memberId: string): Promise<string> => {
    if (memberNameCache[memberId]) return memberNameCache[memberId];
    try {
      const res = await fetch(`${BASE_URL}/members/${memberId}`);
      if (res.ok) {
        const member = await res.json();
        const name = `${member.firstName || ''} ${member.lastName || ''}`.trim() || memberId.substring(0, 8);
        memberNameCache[memberId] = name;
        return name;
      }
    } catch (e) {}
    return memberId.substring(0, 8) + '...';
  };

  // ✅ UPDATED: Fetch contribution discipline with early payment tracking
  const fetchMemberContributionDiscipline = async (memberId: string) => {
    if (disciplineCache[memberId]) return disciplineCache[memberId];
    
    try {
      const res = await fetch(`${BASE_URL}/contributions/member/${memberId}`);
      if (!res.ok) return null;
      
      const contributions = await res.json();
      
      const pending = contributions.filter((c: any) => c.status === 'Pending');
      const completed = contributions.filter((c: any) => c.status === 'Completed');
      const overdue = pending.filter((c: any) => {
        const dueDate = c.dueDate || c.due_date || c.transactionDate;
        return dueDate && new Date(dueDate) < new Date();
      });
      
      // ✅ NEW: Track early payments
      const earlyPayments = completed.filter((c: any) => {
        const payDate = c.paymentDate || c.payment_date;
        const dueDate = c.dueDate || c.due_date;
        return payDate && dueDate && new Date(payDate) < new Date(dueDate);
      });
      
      const earlyPaymentCount = earlyPayments.length;
      const avgDaysEarly = earlyPayments.length > 0
        ? earlyPayments.reduce((sum: number, c: any) => {
            const payDate = new Date(c.paymentDate || c.payment_date);
            const dueDate = new Date(c.dueDate || c.due_date);
            const daysEarly = Math.ceil((dueDate.getTime() - payDate.getTime()) / (1000 * 60 * 60 * 24));
            return sum + daysEarly;
          }, 0) / earlyPayments.length
        : 0;
      
      const pendingCount = pending.length;
      const overdueCount = overdue.length;
      const totalPending = pending.reduce((sum: number, c: any) => sum + (c.amount || 0), 0);
      const totalPenalties = contributions.reduce((sum: number, c: any) => sum + (c.penaltyApplied || c.penalty_applied || 0), 0);
      const completionRate = contributions.length > 0 ? completed.length / contributions.length : 0;
      
      const sortedCompleted = completed.sort((a: any, b: any) => 
        new Date(b.transactionDate || b.transaction_date).getTime() - 
        new Date(a.transactionDate || a.transaction_date).getTime()
      );
      const lastDate = sortedCompleted[0]?.transactionDate || sortedCompleted[0]?.transaction_date;
      const daysSinceLast = lastDate 
        ? Math.floor((Date.now() - new Date(lastDate).getTime()) / (1000 * 60 * 60 * 24))
        : 999;
      
      const latePayments = completed.filter((c: any) => {
        const payDate = c.paymentDate || c.payment_date;
        const dueDate = c.dueDate || c.due_date;
        return payDate && dueDate && new Date(payDate) > new Date(dueDate);
      }).length;
      
      const flags: string[] = [];
      if (pendingCount > 0) flags.push(`HAS_PENDING_CONTRIBUTIONS (${pendingCount} pending, KES ${totalPending.toLocaleString()})`);
      if (overdueCount > 0) flags.push(`HAS_OVERDUE_CONTRIBUTIONS (${overdueCount} overdue)`);
      if (totalPenalties > 0) flags.push(`Penalties: KES ${totalPenalties.toLocaleString()}`);
      if (daysSinceLast > 90) flags.push(`No contribution for ${daysSinceLast} days`);
      if (earlyPaymentCount > 0) flags.push(`✅ Early payer (${earlyPaymentCount} times, avg ${Math.round(avgDaysEarly)} days early)`);
      
      // Calculate discipline score (same as orchestrator)
      let score = 70;
      if (completionRate >= 0.9) score += 15;
      else if (completionRate >= 0.8) score += 10;
      else if (completionRate >= 0.7) score += 5;
      const totalCompleted = completed.reduce((sum: number, c: any) => sum + (c.amount || 0), 0);
      if (totalCompleted > 50000) score += 10;
      else if (totalCompleted > 20000) score += 5;
      if (completed.length > 12) score += 10;
      else if (completed.length > 6) score += 5;
      if (daysSinceLast <= 30) score += 10;
      else if (daysSinceLast <= 60) score += 5;
      if (latePayments === 0 && completed.length > 0) score += 5;
      
      // ✅ NEW: Early payment bonus
      if (earlyPaymentCount > 0) {
        const earlyBonus = Math.min(15, earlyPaymentCount * 3);
        score += earlyBonus;
      }
      if (avgDaysEarly > 7) {
        score += 5;
      }
      
      if (pendingCount > 0) score -= Math.min(15, pendingCount * 5);
      if (overdueCount > 0) score -= Math.min(30, overdueCount * 10);
      if (totalPenalties > 1000) score -= Math.min(15, Math.floor(totalPenalties / 1000));
      else if (totalPenalties > 100) score -= 3;
      if (completionRate < 0.3) score -= 20;
      else if (completionRate < 0.5) score -= 10;
      else if (completionRate < 0.6) score -= 5;
      if (daysSinceLast > 180) score -= 20;
      else if (daysSinceLast > 90) score -= 10;
      else if (daysSinceLast > 60) score -= 5;
      if (latePayments > 5) score -= 15;
      else if (latePayments > 3) score -= 8;
      else if (latePayments > 0) score -= 3;
      
      score = Math.max(0, Math.min(100, score));
      
      let level = 'UNKNOWN';
      if (score >= 80) level = 'EXCELLENT';
      else if (score >= 65) level = 'GOOD';
      else if (score >= 50) level = 'FAIR';
      else if (score >= 35) level = 'POOR';
      else level = 'CRITICAL';
      
      const result = {
        pendingCount, overdueCount, totalPending, totalPenalties,
        completionRate, daysSinceLast, latePayments, flags, score, level,
        earlyPaymentCount, avgDaysEarly
      };
      
      disciplineCache[memberId] = result;
      return result;
    } catch (e) {
      return null;
    }
  };

  // Admin reviews for this group + the loan each AI decision led to (matched by decision log id)
  const fetchReviewData = async (adminId: string | null, groupId: string) => {
    const reviewsByLog: Record<string, LoanReviewInfo> = {};
    const loansByLog: Record<string, { id: string; status: string }> = {};
    let ok = true;

    try {
      if (!adminId) throw new Error('No admin id');
      const res = await fetch(`${BASE_URL}/loans/groups/${groupId}/reviews?reviewerId=${encodeURIComponent(adminId)}`);
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success || !Array.isArray(body.data)) throw new Error(body?.error || 'Reviews unavailable');
      body.data.forEach((r: LoanReviewInfo) => {
        if (r.decisionLogId != null) reviewsByLog[String(r.decisionLogId)] = r;
      });
    } catch (e) {
      console.error('Error fetching loan reviews:', e);
      ok = false;
    }

    try {
      const res = await fetch(`${BASE_URL}/loans`);
      if (res.ok) {
        const loans = await res.json();
        loans.forEach((l: any) => {
          if (l.mlDecisionLogId != null) loansByLog[String(l.mlDecisionLogId)] = { id: l.id, status: l.status };
        });
      }
    } catch (e) {
      console.error('Error fetching loans for decision logs:', e);
    }

    return { reviewsByLog, loansByLog, ok };
  };

  const fetchDecisionLogs = async () => {
    setLoading(true);
    try {
      const orchRes = await fetch(`${ORCHESTRATOR_URL}/debug/decisions/all`);
      if (!orchRes.ok) throw new Error('Failed to fetch');
      
      let logs: DecisionLog[] = await orchRes.json();
      
      // Filter by group admin's group members
      if (userGroupId && logs.length > 0) {
        try {
          const groupRes = await fetch(`${BASE_URL}/groups/${userGroupId}`);
          if (groupRes.ok) {
            const group = await groupRes.json();
            const memberIds = new Set<string>();
            if (group.members) {
              group.members.forEach((m: any) => {
                const id = typeof m === 'string' ? m : m.id;
                if (id) memberIds.add(id);
              });
            }
            logs = logs.filter(log => memberIds.has(log.memberId));
          }
        } catch (e) {}
      }
      
      // Fetch member names AND contribution discipline for each log
      const enrichedLogs = await Promise.all(
        logs.map(async (log) => {
          const memberName = await fetchMemberName(log.memberId);
          const discipline = await fetchMemberContributionDiscipline(log.memberId);
          
          if (discipline) {
            return {
              ...log,
              memberName,
              contributionDisciplineScore: discipline.score,
              contributionDisciplineLevel: discipline.level,
              pendingContributionCount: discipline.pendingCount,
              overdueContributionCount: discipline.overdueCount,
              totalPendingAmount: discipline.totalPending,
              totalOverdueAmount: 0,
              totalPenalties: discipline.totalPenalties,
              contributionFlags: discipline.flags,
              hasPendingContributions: discipline.pendingCount > 0,
              hasOverdueContributions: discipline.overdueCount > 0,
              earlyPaymentCount: discipline.earlyPaymentCount,
              avgDaysEarly: discipline.avgDaysEarly,
            };
          }
          
          return { ...log, memberName };
        })
      );
      
      // Attach what the group admin decided to each AI decision
      const adminId = groupAdminId || (await AsyncStorage.getItem('userId'));
      const reviewData = userGroupId ? await fetchReviewData(adminId, userGroupId) : null;
      setReviewDataError(reviewData ? !reviewData.ok : false);
      const withReviews: DecisionLog[] = await Promise.all(
        enrichedLogs.map(async (log) => {
          const review = reviewData?.reviewsByLog[String(log.id)];
          const linkedLoan = reviewData?.loansByLog[String(log.id)];
          if (!review) return { ...log, linkedLoan };
          const reviewerName = await fetchMemberName(review.reviewerId);
          return { ...log, linkedLoan, review: { ...review, reviewerName } };
        })
      );

      withReviews.sort((a, b) => 
        new Date(b.processedAt || '').getTime() - new Date(a.processedAt || '').getTime()
      );
      
      setDecisionLogs(withReviews);
    } catch (err) {
      console.error('Error fetching decision logs:', err);
      setDecisionLogs([]);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchDecisionLogs();
    setRefreshing(false);
  }, [userGroupId]);

  useEffect(() => {
    const init = async () => {
      const adminId = await AsyncStorage.getItem('userId');
      const groupId = await AsyncStorage.getItem('userGroupId');
      setGroupAdminId(adminId);
      setUserGroupId(groupId);
    };
    init();
  }, []);

  useEffect(() => {
    if (userGroupId) fetchDecisionLogs();
  }, [userGroupId]);

  const getFilteredLogs = () => {
    let filtered = decisionLogs;
    if (filterDecision !== 'ALL') {
      filtered = filtered.filter(log => {
        const decision = log.finalRecommendation?.toUpperCase() || '';
        if (filterDecision === 'APPROVE') return decision === 'APPROVE';
        if (filterDecision === 'REJECT') return decision === 'REJECT';
        if (filterDecision === 'APPROVE_WITH_CAUTION') return decision.includes('CAUTION');
        return true;
      });
    }
    if (filterDiscipline !== 'ALL') {
      filtered = filtered.filter(log => log.contributionDisciplineLevel?.toUpperCase() === filterDiscipline);
    }
    if (filterReview !== 'ALL') {
      filtered = filtered.filter(log => getHumanState(log).key === filterReview);
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      filtered = filtered.filter(log =>
        (log.memberName || '').toLowerCase().includes(q) ||
        (log.loanReason || '').toLowerCase().includes(q) ||
        (log.finalRecommendation || '').replace(/_/g, ' ').toLowerCase().includes(q) ||
        String(log.requestedAmount ?? '').includes(q)
      );
    }
    return filtered;
  };

  const showDetail = (log: DecisionLog) => {
    setSelectedLog(log);
    setIsDetailModalVisible(true);
  };

      // One labelled cell: small title on top, value underneath
  const renderStat = (label: string, value: string, color: string = '#1E293B') => (
    <View style={[styles.statCell, { width: isWide ? '25%' : '50%' }]}>
      <Text style={styles.statCellLabel}>{label}</Text>
      <Text style={[styles.statCellValue, { color }]} numberOfLines={1}>{value}</Text>
    </View>
  );

  // AI decision vs what the admin did, with titles
  const renderHumanStrip = (log: DecisionLog) => {
    const hs = getHumanState(log);
    return (
      <View style={[styles.humanStrip, { borderLeftColor: hs.color }]}>
        <Text style={styles.humanStripLabel}>
          AI decision:{' '}
          <Text style={{ fontWeight: '700', color: getDecisionColor(log.finalRecommendation) }}>
            {(log.finalRecommendation || 'UNKNOWN').replace(/_/g, ' ')}
          </Text>
        </Text>
        <Text style={styles.humanStripLabel}>
          Admin action:{' '}
          <Text style={{ fontWeight: '700', color: hs.color }}>{hs.icon} {hs.label}</Text>
        </Text>
      </View>
    );
  };

    const renderLogCard = (log: DecisionLog, index: number) => {
    const decisionColor = getDecisionColor(log.finalRecommendation);
    const disciplineColor = getDisciplineColor(log.contributionDisciplineScore, log.contributionDisciplineLevel);
    const riskColor = getRiskColor(log.loanRisk);

    return (
      <TouchableOpacity key={log.id || index} style={[styles.logCard, { width: cardWidth }]} onPress={() => showDetail(log)}>
        {/* Who + when + AI verdict */}
        <View style={styles.cardTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardName} numberOfLines={1}>
              {log.memberName || log.memberId?.substring(0, 8) + '...'}
            </Text>
            <Text style={styles.logDate}>
              Applied on {log.processedAt ? new Date(log.processedAt).toLocaleDateString() : 'N/A'}
            </Text>
          </View>
          <View style={[styles.decisionBadge, { backgroundColor: decisionColor + '20' }]}>
            <Text style={[styles.decisionBadgeText, { color: decisionColor }]}>
              {(log.finalRecommendation || 'UNKNOWN').replace(/_/g, ' ')}
            </Text>
          </View>
        </View>

        {/* Purpose of the loan */}
        <Text style={styles.logReason} numberOfLines={1}>
          Purpose: {log.loanReason || 'No reason provided'}
        </Text>

        {isWide ? (
          <>
            {/* Key numbers, each with a title */}
            <View style={styles.statGrid}>
              {renderStat('Amount requested', `KES ${log.requestedAmount?.toLocaleString() || '0'}`)}
              {renderStat('Risk level', log.loanRisk || 'N/A', riskColor)}
              {renderStat(
                'Contribution discipline',
                `${log.contributionDisciplineLevel || 'N/A'}${log.contributionDisciplineScore != null ? ` (${log.contributionDisciplineScore}/100)` : ''}`,
                disciplineColor
              )}
              {renderStat('AI confidence', `${((log.finalConfidence || 0) * 100).toFixed(0)}%`)}
            </View>

            {renderHumanStrip(log)}
          </>
        ) : (
          <>
            {/* Phone: only the essentials. Everything else is in the detail modal. */}
            <View style={styles.statGrid}>
              {renderStat('Amount requested', `KES ${log.requestedAmount?.toLocaleString() || '0'}`)}
              {renderStat('Risk level', log.loanRisk || 'N/A', riskColor)}
            </View>
            <View style={[styles.humanStrip, { borderLeftColor: getHumanState(log).color }]}>
              <Text style={styles.humanStripLabel} numberOfLines={1}>
                Admin action:{' '}
                <Text style={{ fontWeight: '700', color: getHumanState(log).color }}>
                  {getHumanState(log).icon} {getHumanState(log).label}
                </Text>
              </Text>
            </View>
          </>
        )}
      </TouchableOpacity>
    );
  };

  // ============ RENDER ============
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📋 Decision Logs</Text>
        <View style={styles.headerSpacer} />
      </View>

            <View style={styles.filterContainer}>
        <View style={[styles.page, isWide && styles.filtersWide]}>
          {renderChipRow('decision', (
            <>
              <TouchableOpacity style={[styles.filterChip, filterDecision === 'ALL' && styles.filterChipActive]} onPress={() => { setFilterDecision('ALL'); setFilterDiscipline('ALL'); setFilterReview('ALL'); }}>
                <Text style={[styles.filterChipText, filterDecision === 'ALL' && styles.filterChipTextActive]}>All</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.filterChip, filterDecision === 'APPROVE' && styles.filterChipActive, { borderColor: '#4CAF50' }]} onPress={() => setFilterDecision('APPROVE')}>
                <Text style={[styles.filterChipText, filterDecision === 'APPROVE' && { color: '#4CAF50' }]}>✅ Approved</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.filterChip, filterDecision === 'APPROVE_WITH_CAUTION' && styles.filterChipActive, { borderColor: '#FF9800' }]} onPress={() => setFilterDecision('APPROVE_WITH_CAUTION')}>
                <Text style={[styles.filterChipText, filterDecision === 'APPROVE_WITH_CAUTION' && { color: '#FF9800' }]}>⚠️ With Caution</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.filterChip, filterDecision === 'REJECT' && styles.filterChipActive, { borderColor: '#F44336' }]} onPress={() => setFilterDecision('REJECT')}>
                <Text style={[styles.filterChipText, filterDecision === 'REJECT' && { color: '#F44336' }]}>❌ Rejected</Text>
              </TouchableOpacity>
            </>
          ))}

          {renderChipRow('discipline', (
            <>
              {['ALL', 'EXCELLENT', 'GOOD', 'FAIR', 'POOR', 'CRITICAL'].map(level => (
                <TouchableOpacity key={level} style={[styles.filterChipSmall, filterDiscipline === level && styles.filterChipSmallActive, { borderColor: getDisciplineColor(undefined, level) }]} onPress={() => setFilterDiscipline(level as any)}>
                  <Text style={[styles.filterChipSmallText, filterDiscipline === level && { color: getDisciplineColor(undefined, level) }]}>{level === 'ALL' ? 'All Levels' : level}</Text>
                </TouchableOpacity>
              ))}
            </>
          ))}

          {renderChipRow('review', (
            <>
              {REVIEW_FILTERS.map(f => (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.filterChipSmall, filterReview === f.key && styles.filterChipSmallActive, { borderColor: '#3B82F6' }]}
                  onPress={() => setFilterReview(f.key)}
                >
                  <Text style={[styles.filterChipSmallText, filterReview === f.key && { color: '#3B82F6' }]}>{f.label}</Text>
                </TouchableOpacity>
              ))}
            </>
          ))}
        </View>
      </View>

      <View style={[styles.statsBar, styles.page]}>
        <View style={styles.statItem}><Text style={styles.statNumber}>{decisionLogs.length}</Text><Text style={styles.statLabel}>Total Logs</Text></View>
        <View style={styles.statItem}><Text style={[styles.statNumber, { color: '#4CAF50' }]}>{decisionLogs.filter(l => l.finalRecommendation === 'APPROVE').length}</Text><Text style={styles.statLabel}>Approved</Text></View>
        <View style={styles.statItem}><Text style={[styles.statNumber, { color: '#F44336' }]}>{decisionLogs.filter(l => l.finalRecommendation === 'REJECT').length}</Text><Text style={styles.statLabel}>Rejected</Text></View>
        <View style={styles.statItem}><Text style={[styles.statNumber, { color: '#FF9800' }]}>{decisionLogs.filter(l => l.finalRecommendation?.includes('CAUTION')).length}</Text><Text style={styles.statLabel}>Caution</Text></View>
        <View style={styles.statItem}><Text style={[styles.statNumber, { color: '#F59E0B' }]}>{decisionLogs.filter(l => { const k = getHumanState(l).key; return k === 'OVERRIDDEN_TO_DECLINE' || k === 'OVERTURNED_TO_APPROVE'; }).length}</Text><Text style={styles.statLabel}>Overruled</Text></View>
      </View>

      {reviewDataError && (
        <View style={styles.reviewBanner}>
          <Text style={styles.reviewBannerText}>
            ⚠️ Admin decisions could not be loaded, so reviews may be missing below. Pull down to refresh.
          </Text>
        </View>
      )}

            <View style={[styles.searchWrap, styles.page]}>
        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, purpose, amount or decision"
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.searchClear}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#8B5CF6" style={styles.loader} />
      ) : (
        <ScrollView style={styles.scrollView} contentContainerStyle={[styles.scrollContent, styles.page]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
          {getFilteredLogs().length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyEmoji}>📋</Text>
              <Text style={styles.emptyText}>No decision logs found</Text>
              <Text style={styles.emptySubtext}>Logs will appear when AI processes loan requests</Text>
            </View>
          ) : (
            <View style={styles.cardGrid}>
              {getFilteredLogs().map((log, index) => renderLogCard(log, index))}
            </View>
          )}
        </ScrollView>
      )}

      {/* Detail Modal */}
      <Modal animationType="slide" transparent={true} visible={isDetailModalVisible} onRequestClose={() => setIsDetailModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.detailModal, !isWide && { padding: 14 }]}>
            <ScrollView showsVerticalScrollIndicator={true}>
              <Text style={styles.detailTitle}>📋 Decision Details</Text>
              {selectedLog && (
                <>
                  <View style={[styles.detailSection, { backgroundColor: getDecisionColor(selectedLog.finalRecommendation) + '15' }]}>
                    <Text style={styles.detailSectionTitle}>Final Decision</Text>
                    <Text style={[styles.detailDecision, { color: getDecisionColor(selectedLog.finalRecommendation) }]}>{selectedLog.finalRecommendation?.replace('_', ' ') || 'N/A'}</Text>
                    <Text style={styles.detailReason}>{selectedLog.decisionReasoning}</Text>
                    <Text style={styles.detailConfidence}>Confidence: {((selectedLog.finalConfidence || 0) * 100).toFixed(0)}%</Text>
                  </View>

                  {(() => {
                    const hs = getHumanState(selectedLog);
                    const review = selectedLog.review;
                    const aiColor = getDecisionColor(selectedLog.finalRecommendation);
                    return (
                      <View style={styles.compareSection}>
                        <Text style={styles.detailSectionTitle}>⚖️ AI vs Group Admin</Text>
                                                <View style={[styles.compareRow, !isWide && styles.compareRowStacked]}>
                          <View style={[styles.compareCol, !isWide && styles.compareColCompact, { borderColor: aiColor }]}>
                            <Text style={[styles.compareColTitle, !isWide && styles.compareColTitleCompact]}>🤖 AI</Text>
                            <Text style={[styles.compareDecision, !isWide && styles.compareDecisionCompact, { color: aiColor }]}>
                              {(selectedLog.finalRecommendation || 'N/A').replace(/_/g, ' ')}
                            </Text>
                            <Text style={[styles.compareMeta, !isWide && styles.compareMetaCompact]}>
                              {((selectedLog.finalConfidence || 0) * 100).toFixed(0)}% confidence
                            </Text>
                            <Text style={[styles.compareMeta, !isWide && styles.compareMetaCompact]}>
                              {selectedLog.loanRisk || 'N/A'} risk
                            </Text>
                          </View>
                          <View style={[styles.compareCol, !isWide && styles.compareColCompact, { borderColor: hs.color }]}>
                            <Text style={[styles.compareColTitle, !isWide && styles.compareColTitleCompact]}>👤 Group admin</Text>
                            {review ? (
                              <>
                                <Text style={[styles.compareDecision, !isWide && styles.compareDecisionCompact, { color: review.humanDecision === 'APPROVE' ? '#10B981' : '#EF4444' }]}>
                                  {review.humanDecision === 'APPROVE' ? 'APPROVED' : 'DECLINED'}
                                </Text>
                                <Text style={[styles.compareMeta, !isWide && styles.compareMetaCompact]}>by {review.reviewerName || 'Group admin'}</Text>
                                <Text style={[styles.compareMeta, !isWide && styles.compareMetaCompact]}>{new Date(review.reviewedAt).toLocaleString()}</Text>
                              </>
                            ) : (
                              <>
                                <Text style={[styles.compareDecision, { color: hs.color, fontSize: isWide ? 15 : 12 }]}>{hs.label}</Text>
                                <Text style={[styles.compareMeta, !isWide && styles.compareMetaCompact]}>
  {hs.detail}
</Text>
                              </>
                            )}
                          </View>
                        </View>

                        {review && (
                          <View style={[styles.outcomeBanner, { backgroundColor: hs.color + '20' }]}>
                            <Text style={[styles.outcomeText, { color: hs.color }]}>{hs.icon} {hs.label}</Text>
                          </View>
                        )}
                        {review && !!review.reason && (
                          <View style={styles.reasonBox}>
                            <Text style={styles.reasonTitle}>Admin’s reason</Text>
                            <Text style={styles.reasonText}>{review.reason}</Text>
                          </View>
                        )}
                        {review && !review.reason && (
                          <Text style={styles.compareMeta}>No reason recorded (the admin agreed with the AI).</Text>
                        )}
                      </View>
                    );
                  })()}

                  <View style={[styles.detailSection, { backgroundColor: getDisciplineColor(selectedLog.contributionDisciplineScore, selectedLog.contributionDisciplineLevel) + '15' }]}>
                    <Text style={styles.detailSectionTitle}>📊 Contribution Discipline</Text>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Score:</Text>
                      <Text style={[styles.detailValue, { color: getDisciplineColor(selectedLog.contributionDisciplineScore, selectedLog.contributionDisciplineLevel) }]}>
                        {selectedLog.contributionDisciplineScore != null 
                          ? `${selectedLog.contributionDisciplineScore}/100 (${selectedLog.contributionDisciplineLevel || 'N/A'})`
                          : 'Loading...'}
                      </Text>
                    </View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Pending:</Text><Text style={styles.detailValue}>{selectedLog.pendingContributionCount || 0} (KES {selectedLog.totalPendingAmount?.toLocaleString() || '0'})</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Overdue:</Text><Text style={[styles.detailValue, { color: (selectedLog.overdueContributionCount || 0) > 0 ? '#F44336' : '#4CAF50' }]}>{selectedLog.overdueContributionCount || 0}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Penalties:</Text><Text style={styles.detailValue}>KES {selectedLog.totalPenalties?.toLocaleString() || '0'}</Text></View>
                    
                    {/* ✅ NEW: Early payment info in modal */}
                    {selectedLog.earlyPaymentCount && selectedLog.earlyPaymentCount > 0 && (
                      <>
                        <View style={styles.detailRow}>
                          <Text style={styles.detailLabel}>Early Payments:</Text>
                          <Text style={[styles.detailValue, { color: '#4CAF50' }]}>{selectedLog.earlyPaymentCount} times</Text>
                        </View>
                        <View style={styles.detailRow}>
                          <Text style={styles.detailLabel}>Avg Days Early:</Text>
                          <Text style={[styles.detailValue, { color: '#4CAF50' }]}>{Math.round(selectedLog.avgDaysEarly || 0)} days</Text>
                        </View>
                      </>
                    )}
                    
                    {selectedLog.contributionFlags && selectedLog.contributionFlags.length > 0 && (
                      <View style={styles.flagsContainer}><Text style={styles.flagsTitle}>⚠️ Flags:</Text>{selectedLog.contributionFlags.map((flag, i) => (
                        <Text key={i} style={[styles.flagItem, flag.includes('✅') && styles.positiveFlagItem]}>{flag.includes('✅') ? '✅' : '•'} {flag.replace('✅', '').trim()}</Text>
                      ))}</View>
                    )}
                  </View>

                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>💰 Eligibility</Text>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Eligible:</Text><Text style={styles.detailValue}>KES {selectedLog.eligibilityAmount?.toLocaleString() || '0'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Requested:</Text><Text style={styles.detailValue}>KES {selectedLog.requestedAmount?.toLocaleString() || '0'}</Text></View>
                    {selectedLog.eligibilityUsagePercentage !== undefined && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Limit Used:</Text>
                        <Text style={[styles.detailValue, { color: getUsageColor(selectedLog.eligibilityUsagePercentage), fontWeight: 'bold' }]}>
                          {selectedLog.eligibilityUsagePercentage}%
                          {selectedLog.eligibilityUsagePercentage > 80 && ' ⚠️ Higher rate applies'}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={[styles.detailSection, { backgroundColor: getRiskColor(selectedLog.loanRisk) + '15' }]}>
                    <Text style={styles.detailSectionTitle}>⚠️ Risk Assessment</Text>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Risk Level:</Text><Text style={[styles.detailValue, { color: getRiskColor(selectedLog.loanRisk) }]}>{selectedLog.loanRisk || 'N/A'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Probability:</Text><Text style={styles.detailValue}>{((selectedLog.riskProbability || 0) * 100).toFixed(1)}%</Text></View>
                  </View>

                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>📝 Loan Purpose</Text>
                    <Text style={styles.detailReason}>{selectedLog.loanReason || 'N/A'}</Text>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Sentiment:</Text><Text style={styles.detailValue}>{selectedLog.sentimentRisk || 'N/A'}</Text></View>
                  </View>

                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>👤 Member Info</Text>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Name:</Text><Text style={styles.detailValue}>{selectedLog.memberName || selectedLog.memberId?.substring(0, 8) + '...'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Status:</Text><Text style={styles.detailValue}>{selectedLog.memberStatus || 'N/A'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Role:</Text><Text style={styles.detailValue}>{selectedLog.memberRole || 'N/A'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Membership:</Text><Text style={styles.detailValue}>{selectedLog.membershipMonths?.toFixed(1) || '0'} months</Text></View>
                  </View>

                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>💹 Interest Rate Details</Text>
                    <Text style={[styles.detailValue, { fontSize: 18, fontWeight: 'bold', color: '#2196F3', marginBottom: 8 }]}>
                      {getInterestRate(selectedLog)}
                    </Text>
                    {selectedLog.interestRateBreakdown && selectedLog.interestRateBreakdown.length > 0 && (
                      <View style={styles.rateBreakdownContainer}>
                        <Text style={styles.rateBreakdownTitle}>Rate Breakdown:</Text>
                        {selectedLog.interestRateBreakdown.slice(0, 6).map((line, idx) => (
                          <Text key={idx} style={styles.rateBreakdownLine}>
                            {line.includes('⭐') ? '✨ ' : '   '}{line.replace('⭐', '').trim()}
                          </Text>
                        ))}
                      </View>
                    )}
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Guarantor Required:</Text>
                      <Text style={[styles.detailValue, { color: selectedLog.requiresGuarantor ? '#FF9800' : '#4CAF50' }]}>
                        {selectedLog.requiresGuarantor ? 'Yes' : 'No'}
                      </Text>
                    </View>
                  </View>

                  {/* ✅ NEW: Loan size impact explanation */}
                  {selectedLog.eligibilityUsagePercentage !== undefined && selectedLog.eligibilityUsagePercentage > 60 && (
                    <View style={styles.impactCard}>
                      <Text style={styles.impactTitle}>💡 Loan Size Impact</Text>
                      <Text style={styles.impactText}>
                        Member used {selectedLog.eligibilityUsagePercentage}% of eligible amount.
                        {selectedLog.eligibilityUsagePercentage > 80 
                          ? ' Higher utilization increases interest rate.'
                          : selectedLog.eligibilityUsagePercentage > 60
                          ? ' Moderate utilization - standard rate applied.'
                          : ' Conservative borrowing helps get better rates!'}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </ScrollView>
            <TouchableOpacity style={styles.closeDetailButton} onPress={() => setIsDetailModalVisible(false)}>
              <Text style={styles.closeDetailButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// Styles
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  backButton: { paddingRight: 10 },
  backButtonText: { fontSize: 16, color: '#8B5CF6', fontWeight: '600' },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#1E293B' },
  headerSpacer: { width: 60 },

  // Page width (keeps desktop from stretching edge to edge)
  page: { width: '100%', maxWidth: 1200, alignSelf: 'center' },

  // Filters
  filterContainer: { paddingHorizontal: 12, paddingTop: 10, backgroundColor: '#FFFFFF' },
  filtersWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 8, paddingBottom: 10 },
  chipGroupWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 6, paddingRight: 8, marginRight: 10, borderRightWidth: 1, borderRightColor: '#E2E8F0' },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', marginRight: 6, backgroundColor: '#F8FAFC' },
  filterChipActive: { backgroundColor: '#8B5CF615', borderColor: '#8B5CF6' },
  filterChipText: { fontSize: 12, color: '#64748B', fontWeight: '500' },
  filterChipTextActive: { color: '#8B5CF6', fontWeight: '700' },
  disciplineFilterRow: { marginTop: 8, paddingBottom: 10 },
  filterChipSmall: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 15, borderWidth: 1, borderColor: '#E2E8F0', marginRight: 6, backgroundColor: '#F8FAFC' },
  filterChipSmallActive: { backgroundColor: '#F1F5F9' },
  filterChipSmallText: { fontSize: 11, color: '#64748B', fontWeight: '500' },

  // Stats
  statsBar: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', marginBottom: 4 },
  statItem: { alignItems: 'center' },
  statNumber: { fontSize: 16, fontWeight: 'bold', color: '#8B5CF6' },
  statLabel: { fontSize: 10, color: '#64748B', marginTop: 2 },

  loader: { marginTop: 50 },
  scrollView: { flex: 1 },
  scrollContent: { padding: 12, paddingBottom: 30 },
  emptyState: { alignItems: 'center', padding: 40 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyText: { fontSize: 16, fontWeight: '600', color: '#64748B' },
  emptySubtext: { fontSize: 12, color: '#94A3B8', marginTop: 4, textAlign: 'center' },

  // Compact cards
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  logCard: { backgroundColor: '#FFFFFF', borderRadius: 10, padding: 10, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardName: { fontSize: 14, fontWeight: '700', color: '#1E293B' },
  decisionBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  decisionBadgeText: { fontSize: 10, fontWeight: '700' },
  logDate: { fontSize: 10, color: '#94A3B8', marginTop: 2 },
  logReason: { fontSize: 11, color: '#64748B', fontStyle: 'italic', marginTop: 6 },

  // Labelled stats on the card
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, rowGap: 8 },
  statCell: { paddingRight: 6 },
  statCellLabel: { fontSize: 10, color: '#94A3B8', marginBottom: 2 },
  statCellValue: { fontSize: 13, fontWeight: '700' },

  humanStrip: { backgroundColor: '#F8FAFC', borderLeftWidth: 3, borderRadius: 6, paddingVertical: 5, paddingHorizontal: 8, marginTop: 10, gap: 2 },
  humanStripLabel: { fontSize: 11, color: '#475569' },

  // Details modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  detailModal: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, maxHeight: '85%' },
  detailTitle: { fontSize: 20, fontWeight: 'bold', color: '#1E293B', marginBottom: 15, textAlign: 'center' },
  detailSection: { backgroundColor: '#F8FAFC', borderRadius: 10, padding: 12, marginBottom: 10 },
  detailSectionTitle: { fontSize: 14, fontWeight: '700', color: '#1E293B', marginBottom: 8 },
  detailDecision: { fontSize: 18, fontWeight: 'bold', marginBottom: 4 },
  detailReason: { fontSize: 13, color: '#64748B', marginBottom: 4, lineHeight: 18 },
  detailConfidence: { fontSize: 12, color: '#94A3B8' },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  detailLabel: { fontSize: 13, color: '#64748B' },
  detailValue: { fontSize: 13, fontWeight: '600', color: '#1E293B' },
  flagsContainer: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  flagsTitle: { fontSize: 12, fontWeight: '600', color: '#F44336', marginBottom: 4 },
  flagItem: { fontSize: 11, color: '#F44336', marginLeft: 4, marginBottom: 2 },
  positiveFlagItem: { color: '#4CAF50' },
  rateBreakdownContainer: { marginTop: 8, padding: 8, backgroundColor: '#F5F5F5', borderRadius: 6 },
  rateBreakdownTitle: { fontSize: 12, fontWeight: 'bold', color: '#333', marginBottom: 4 },
  rateBreakdownLine: { fontSize: 10, color: '#555', marginBottom: 2, fontFamily: 'monospace' },
  impactCard: { backgroundColor: '#E3F2FD', padding: 12, borderRadius: 8, marginTop: 8, borderLeftWidth: 4, borderLeftColor: '#2196F3' },
  impactTitle: { fontSize: 13, fontWeight: 'bold', color: '#1976D2', marginBottom: 4 },
  impactText: { fontSize: 12, color: '#555', lineHeight: 16 },
  closeDetailButton: { backgroundColor: '#8B5CF6', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  closeDetailButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },

  // AI vs Group admin boxes
  compareSection: { backgroundColor: '#FFFFFF', borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  compareRow: { flexDirection: 'row' },
  compareCol: { flex: 1, borderWidth: 2, borderRadius: 10, padding: 10, marginHorizontal: 3, backgroundColor: '#F8FAFC' },
  compareColTitle: { fontSize: 12, fontWeight: '700', color: '#64748B', marginBottom: 6 },
  compareDecision: { fontSize: 17, fontWeight: 'bold', marginBottom: 4 },
  compareMeta: { fontSize: 11, color: '#64748B', marginTop: 2 },
  // Phone-only compact versions
  compareRowStacked: { flexDirection: 'column', alignItems: 'stretch' },
    compareColCompact: { flex: undefined, flexGrow: 0, flexShrink: 0, flexBasis: 'auto', padding: 10, borderWidth: 1, marginHorizontal: 0, marginBottom: 8 },
  compareColTitleCompact: { fontSize: 11, marginBottom: 4 },
  compareDecisionCompact: { fontSize: 15, marginBottom: 2 },
  compareMetaCompact: { fontSize: 11, marginTop: 2 },

  outcomeBanner: { borderRadius: 8, padding: 10, marginTop: 10 },
  outcomeText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  reasonBox: { backgroundColor: '#FFFBEB', borderRadius: 8, padding: 10, marginTop: 10, borderWidth: 1, borderColor: '#FDE68A' },
  reasonTitle: { fontSize: 12, fontWeight: '700', color: '#92400E', marginBottom: 4 },
  reasonText: { fontSize: 13, color: '#78350F', lineHeight: 18 },
  reviewBanner: { backgroundColor: '#FEF3C7', paddingVertical: 8, paddingHorizontal: 14 },
  reviewBannerText: { fontSize: 12, color: '#92400E' },
  miniChip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  miniChipText: { fontSize: 10, fontWeight: '600' },

    // Search
  searchWrap: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 10 },
  searchIcon: { fontSize: 14, marginRight: 6 },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: '#1E293B' },
  searchClear: { fontSize: 14, color: '#94A3B8', paddingLeft: 8 },
});