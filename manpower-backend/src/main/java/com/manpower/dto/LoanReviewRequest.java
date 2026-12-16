package com.manpower.dto;

import lombok.Data;

@Data
public class LoanReviewRequest {
    /** Member id of the group admin making the decision. */
    private String reviewerId;
    /** APPROVE or DECLINE. */
    private String decision;
    /** Required whenever the admin overrides/overturns the AI (or there is no AI decision). */
    private String reason;
}