package com.manpower.controller;

import com.manpower.dto.LoanReviewRequest;
import com.manpower.service.LoanReviewService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.persistence.EntityNotFoundException;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Supplier;

@RestController
@RequestMapping("/api/loans")

@RequiredArgsConstructor
@Slf4j
public class LoanReviewController {

    private final LoanReviewService loanReviewService;

    /** Loans waiting for this group's admin. */
    @GetMapping("/groups/{groupId}/review-queue")
    public ResponseEntity<?> reviewQueue(@PathVariable String groupId, @RequestParam String reviewerId) {
        return handle(() -> loanReviewService.getReviewQueue(groupId, reviewerId));
    }

    /** The admin's decision on one loan: APPROVE or DECLINE (+ reason when overriding the AI). */
    @PostMapping("/{loanId}/review")
    public ResponseEntity<?> review(@PathVariable String loanId, @RequestBody LoanReviewRequest request) {
        return handle(() -> loanReviewService.review(loanId, request));
    }

    /** Group-level review history (group admin only). */
    @GetMapping("/groups/{groupId}/reviews")
    public ResponseEntity<?> groupReviews(@PathVariable String groupId, @RequestParam String reviewerId) {
        return handle(() -> loanReviewService.getGroupReviews(groupId, reviewerId));
    }

    /** Member-level review history: only that member's own loans. */
    @GetMapping("/members/{memberId}/reviews")
    public ResponseEntity<?> memberReviews(@PathVariable String memberId) {
        return handle(() -> loanReviewService.getMemberReviews(memberId));
    }

    // ------------------------------------------------------------------

    private ResponseEntity<?> handle(Supplier<Object> action) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("success", true);
            body.put("data", action.get());
            return ResponseEntity.ok(body);
        } catch (EntityNotFoundException e) {
            return error(HttpStatus.NOT_FOUND, e.getMessage());
        } catch (SecurityException e) {
            return error(HttpStatus.FORBIDDEN, e.getMessage());
        } catch (IllegalStateException e) {
            return error(HttpStatus.CONFLICT, e.getMessage());
        } catch (IllegalArgumentException e) {
            return error(HttpStatus.BAD_REQUEST, e.getMessage());
        } catch (Exception e) {
            log.error("Loan review request failed", e);
            return error(HttpStatus.INTERNAL_SERVER_ERROR, "Unexpected error while processing the review.");
        }
    }

    private ResponseEntity<?> error(HttpStatus status, String message) {
        Map<String, Object> body = new HashMap<>();
        body.put("success", false);
        body.put("error", message);
        body.put("timestamp", System.currentTimeMillis());
        return ResponseEntity.status(status).body(body);
    }
}