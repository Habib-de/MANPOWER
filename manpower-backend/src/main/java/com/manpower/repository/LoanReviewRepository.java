package com.manpower.repository;

import com.manpower.entity.LoanReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface LoanReviewRepository extends JpaRepository<LoanReview, Long> {

    Optional<LoanReview> findByLoanId(String loanId);

    List<LoanReview> findByGroupIdOrderByReviewedAtDesc(String groupId);

    List<LoanReview> findByMemberIdOrderByReviewedAtDesc(String memberId);
}