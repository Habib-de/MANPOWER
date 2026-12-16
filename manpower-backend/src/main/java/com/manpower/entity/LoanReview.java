package com.manpower.entity;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

import javax.persistence.*;
import java.util.Date;

/**
 * Append-only audit record of a group admin's decision on an AI-assessed loan.
 * The AI's own decision stays untouched in LoanDecisionLog; this row records what the human did with it.
 * One row per loan. Rows are never updated or deleted by the application.
 */
@Entity
@Immutable
@Table(
    name = "loan_reviews",
    uniqueConstraints = @UniqueConstraint(name = "uk_loan_reviews_loan", columnNames = "loan_id"),
    indexes = {
        @Index(name = "idx_loan_reviews_group", columnList = "group_id"),
        @Index(name = "idx_loan_reviews_member", columnList = "member_id")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LoanReview {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "loan_id", nullable = false, updatable = false)
    private String loanId;

    /** The LoanDecisionLog this review is about (may be null for non-AI loans). */
    @Column(name = "decision_log_id", updatable = false)
    private Long decisionLogId;

    /** The borrower. */
    @Column(name = "member_id", nullable = false, updatable = false)
    private String memberId;

    @Column(name = "group_id", nullable = false, updatable = false)
    private String groupId;

    /** The group admin who made the decision. */
    @Column(name = "reviewer_id", nullable = false, updatable = false)
    private String reviewerId;

    // ---- Snapshot of what the AI said at review time ----
    @Column(name = "ai_recommendation", updatable = false)
    private String aiRecommendation;

    @Column(name = "ai_confidence", updatable = false)
    private Double aiConfidence;

    @Column(name = "ai_risk_level", updatable = false)
    private String aiRiskLevel;

    // ---- What the human decided ----
    /** APPROVE or DECLINE. */
    @Column(name = "human_decision", nullable = false, updatable = false, length = 20)
    private String humanDecision;

    /** AGREED_WITH_AI, OVERRIDDEN_TO_DECLINE, OVERTURNED_TO_APPROVE or NO_AI_DECISION. */
    @Column(name = "outcome", nullable = false, updatable = false, length = 30)
    private String outcome;

    /** Status the loan was moved to: APPROVED or REJECTED. */
    @Column(name = "final_status", nullable = false, updatable = false, length = 30)
    private String finalStatus;

    @Column(name = "reason", updatable = false, length = 1000)
    private String reason;

    @Temporal(TemporalType.TIMESTAMP)
    @Column(name = "reviewed_at", nullable = false, updatable = false)
    private Date reviewedAt;
}