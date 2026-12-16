package com.manpower.service;

import com.manpower.dto.LoanReviewRequest;
import com.manpower.entity.Group;
import com.manpower.entity.Loan;
import com.manpower.entity.LoanReview;
import com.manpower.entity.Member;
import com.manpower.enums.LoanStatuses;
import com.manpower.enums.MemberRole;
import com.manpower.enums.MemberStatus;
import com.manpower.repository.GroupRepository;
import com.manpower.repository.LoanRepository;
import com.manpower.repository.LoanReviewRepository;
import com.manpower.repository.MemberRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.persistence.EntityNotFoundException;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Human-in-the-loop gate: an AI-assessed loan cannot become APPROVED or REJECTED
 * until a group admin has reviewed it.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class LoanReviewService {

    public static final String DECISION_APPROVE = "APPROVE";
    public static final String DECISION_DECLINE = "DECLINE";

    public static final String OUTCOME_AGREED = "AGREED_WITH_AI";
    public static final String OUTCOME_OVERRIDDEN = "OVERRIDDEN_TO_DECLINE";
    public static final String OUTCOME_OVERTURNED = "OVERTURNED_TO_APPROVE";
    public static final String OUTCOME_NO_AI = "NO_AI_DECISION";

    private static final int MAX_REASON_LENGTH = 1000;

    private final LoanRepository loanRepository;
    private final MemberRepository memberRepository;
    private final GroupRepository groupRepository;
    private final LoanReviewRepository loanReviewRepository;

    /** Loans in this group waiting for the admin, oldest first. */
    @Transactional(readOnly = true)
    public List<Loan> getReviewQueue(String groupId, String reviewerId) {
        requireGroupAdmin(groupId, reviewerId);
        return loanRepository.findByGroupIdAndStatusOrderByCreatedOnAsc(groupId, LoanStatuses.PENDING_ADMIN_REVIEW);
    }

    /** Every review in the group (group admin only). */
    @Transactional(readOnly = true)
    public List<LoanReview> getGroupReviews(String groupId, String reviewerId) {
        requireGroupAdmin(groupId, reviewerId);
        return loanReviewRepository.findByGroupIdOrderByReviewedAtDesc(groupId);
    }

    /** Reviews of one member's loans (what the member sees in their own logs). */
    @Transactional(readOnly = true)
    public List<LoanReview> getMemberReviews(String memberId) {
        return loanReviewRepository.findByMemberIdOrderByReviewedAtDesc(memberId);
    }

    /**
     * The admin's decision. Moves the loan out of PENDING_ADMIN_REVIEW to APPROVED or REJECTED
     * and writes the audit row in the same transaction.
     */
    @Transactional
    public Map<String, Object> review(String loanId, LoanReviewRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body is required.");
        }

        Loan loan = loanRepository.findById(loanId)
                .orElseThrow(() -> new EntityNotFoundException("Loan not found: " + loanId));

        if (!LoanStatuses.PENDING_ADMIN_REVIEW.equals(loan.getStatus())) {
            throw new IllegalStateException(
                    "This loan is not waiting for admin review. Current status: " + loan.getStatus());
        }
        if (loanReviewRepository.findByLoanId(loanId).isPresent()) {
            throw new IllegalStateException("This loan has already been reviewed.");
        }

        Member reviewer = requireGroupAdmin(loan.getGroup().getId(), request.getReviewerId());
        if (loan.getMember().getId().equals(reviewer.getId())) {
            throw new SecurityException("You cannot review your own loan application.");
        }

        String decision = normalizeDecision(request.getDecision());
        boolean approve = DECISION_APPROVE.equals(decision);

        String aiRecommendation = normalize(loan.getMlRecommendation());
        String outcome = computeOutcome(aiRecommendation, approve);

        String reason = request.getReason() == null ? "" : request.getReason().trim();
        if (!OUTCOME_AGREED.equals(outcome) && reason.isEmpty()) {
            throw new IllegalArgumentException(
                    "A reason is required when you override or overturn the AI decision, or when there is no AI decision.");
        }
        if (reason.length() > MAX_REASON_LENGTH) {
            throw new IllegalArgumentException("Reason must be at most " + MAX_REASON_LENGTH + " characters.");
        }

        String finalStatus = approve ? LoanStatuses.APPROVED : LoanStatuses.REJECTED;
        Date now = new Date();

        loan.setStatus(finalStatus);
        loan.setApprovedBy(reviewer);          // the real human decision-maker, not the borrower
        loan.setModifiedBy(reviewer.getId());
        loan.setModifiedOn(now);
        Loan savedLoan = loanRepository.save(loan);

        LoanReview review = LoanReview.builder()
                .loanId(loan.getId())
                .decisionLogId(loan.getMlDecisionLogId())
                .memberId(loan.getMember().getId())
                .groupId(loan.getGroup().getId())
                .reviewerId(reviewer.getId())
                .aiRecommendation(aiRecommendation)
                .aiConfidence(loan.getMlConfidenceScore() == null ? null : loan.getMlConfidenceScore().doubleValue())
                .aiRiskLevel(loan.getMlRiskLevel())
                .humanDecision(decision)
                .outcome(outcome)
                .finalStatus(finalStatus)
                .reason(reason.isEmpty() ? null : reason)
                .reviewedAt(now)
                .build();
        LoanReview savedReview = loanReviewRepository.save(review);

        log.info("Loan {} reviewed by {}: AI={}, human={}, outcome={}, finalStatus={}",
                loanId, reviewer.getId(), aiRecommendation, decision, outcome, finalStatus);

        Map<String, Object> result = new HashMap<>();
        result.put("loan", savedLoan);
        result.put("review", savedReview);
        return result;
    }

    // ---------------------------------------------------------------- helpers

    private String computeOutcome(String aiRecommendation, boolean humanApproves) {
        if (aiRecommendation == null) {
            return OUTCOME_NO_AI;
        }
        if (aiRecommendation.startsWith("APPROVE")) {
            return humanApproves ? OUTCOME_AGREED : OUTCOME_OVERRIDDEN;
        }
        if ("REJECT".equals(aiRecommendation)) {
            return humanApproves ? OUTCOME_OVERTURNED : OUTCOME_AGREED;
        }
        return OUTCOME_NO_AI; // e.g. ERROR
    }

    private String normalizeDecision(String decision) {
        String d = normalize(decision);
        if (DECISION_APPROVE.equals(d) || DECISION_DECLINE.equals(d)) {
            return d;
        }
        throw new IllegalArgumentException("decision must be APPROVE or DECLINE.");
    }

    private String normalize(String value) {
        if (value == null) {
            return null;
        }
        String n = value.trim().toUpperCase().replace(' ', '_').replace('-', '_');
        return n.isEmpty() ? null : n;
    }

    /**
     * Confirms the person is an active GroupAdmin who belongs to this group.
     * NOTE: this trusts the reviewerId sent by the client (same as the existing approveLoan/rejectLoan).
     * Once authentication is added, replace reviewerId with the authenticated user's id.
     */
    private Member requireGroupAdmin(String groupId, String reviewerId) {
        if (reviewerId == null || reviewerId.trim().isEmpty()) {
            throw new IllegalArgumentException("reviewerId is required.");
        }
        Member reviewer = memberRepository.findById(reviewerId)
                .orElseThrow(() -> new EntityNotFoundException("Reviewer not found: " + reviewerId));

        if (!MemberRole.GroupAdmin.equals(reviewer.getRole())) {
            throw new SecurityException("Only a group admin can review loans.");
        }
        if (reviewer.getStatus() != MemberStatus.Active) {
            throw new SecurityException("Your account is not active.");
        }

        Group group = groupRepository.findById(groupId)
                .orElseThrow(() -> new EntityNotFoundException("Group not found: " + groupId));
        boolean inGroup = group.getMembers() != null
                && group.getMembers().stream().anyMatch(m -> reviewerId.equals(m.getId()));
        if (!inGroup) {
            throw new SecurityException("You are not an admin of this group.");
        }
        return reviewer;
    }
}