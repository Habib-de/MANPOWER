package com.manpower.enums;

/**
 * Loan status values stored in Loan.status (a String column).
 *
 * Lifecycle for AI-assessed loans:
 *   PENDING_GUARANTOR -> PENDING_ADMIN_REVIEW -> APPROVED | REJECTED
 * A loan with no guarantor skips straight to PENDING_ADMIN_REVIEW.
 * No money moves and no repayment is allowed while a loan is PENDING_ADMIN_REVIEW.
 */
public final class LoanStatuses {
    private LoanStatuses() {}

    public static final String PENDING = "PENDING";
    public static final String PENDING_GUARANTOR = "PENDING_GUARANTOR";
    public static final String PENDING_ADMIN_REVIEW = "PENDING_ADMIN_REVIEW";
    public static final String APPROVED = "APPROVED";
    public static final String REJECTED = "REJECTED";
    public static final String ACTIVE = "ACTIVE";
    public static final String OVERDUE = "OVERDUE";
    public static final String PAID = "PAID";
}