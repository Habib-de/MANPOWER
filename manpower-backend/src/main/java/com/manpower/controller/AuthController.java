package com.manpower.controller;

import com.manpower.dto.LoginRequest;
import com.manpower.dto.LoginResponse;
import com.manpower.dto.ForgotPasswordRequest;
import com.manpower.entity.Member;
import com.manpower.repository.MemberRepository;
import com.manpower.security.JwtService;
import com.manpower.service.MemberService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import javax.validation.Valid;
import java.util.Optional;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "*")
public class AuthController {

    @Autowired
    private MemberRepository memberRepository;

    @Autowired
    private MemberService memberService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtService jwtService;

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request) {
        Optional<Member> memberOpt = memberRepository.findByEmail(request.getEmail());

        // Same message for "no such user" and "wrong password" so attackers can't find valid emails
        if (!memberOpt.isPresent()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Invalid email or password");
        }

        Member member = memberOpt.get();
        String stored = member.getPassword();
        String given = request.getPassword();
        boolean ok = false;

        if (stored != null && given != null) {
            if (stored.startsWith("$2")) {
                // Already a BCrypt hash
                ok = passwordEncoder.matches(given, stored);
            } else if (stored.equals(given)) {
                // Old plain-text password: accept it once, then store it hashed
                ok = true;
                member.setPassword(passwordEncoder.encode(given));
                memberRepository.save(member);
            }
        }

        if (!ok) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Invalid email or password");
        }

        String groupId = null;
        if (member.getGroup() != null) {
            groupId = member.getGroup().getId();
        }

        LoginResponse response = new LoginResponse(
                member.getId().toString(),
                member.getFirstName(),
                member.getLastName(),
                member.getEmail(),
                member.getRole().name(),
                member.getStatus().name(),
                member.getMansoftTenantId(),
                groupId,
                member.getPhoneNumber(),
                member.getJoinDate(),
                member.getCreatedBy(),
                member.getModifiedBy(),
                member.getCreatedOn(),
                member.getModifiedOn()
        );

        response.setToken(jwtService.generate(member));

        return ResponseEntity.ok(response);
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        try {
            String message = memberService.resetPassword(request.getEmail());
            return ResponseEntity.ok(message);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(e.getMessage());
        } catch (RuntimeException e) {
            System.err.println("Error during password reset for email " + request.getEmail() + ": " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Failed to reset password. Please try again later.");
        }
    }
}