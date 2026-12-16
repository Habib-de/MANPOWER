package com.manpower.controller;

import com.manpower.entity.Member;
import com.manpower.repository.MemberRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/me")
public class MeController {

    @Autowired
    private MemberRepository memberRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    // Edit my own name, email and phone
    @PatchMapping
    public ResponseEntity<?> updateMe(@RequestBody Map<String, String> body, Authentication auth) {
        Member me = memberRepository.findById(auth.getName()).orElse(null);
        if (me == null) return ResponseEntity.notFound().build();

        String firstName = clean(body.get("firstName"));
        String lastName = clean(body.get("lastName"));
        String email = clean(body.get("email"));
        String phone = clean(body.get("phoneNumber"));

        if (firstName.isEmpty() || lastName.isEmpty()) return bad("Enter your first and last name");
        if (!email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) return bad("Enter a valid email");
        if (!phone.matches("^(\\+254|0)\\d{9}$")) return bad("Use +254XXXXXXXXX or 07XXXXXXXX");

        Optional<Member> other = memberRepository.findByEmail(email);
        if (other.isPresent() && !other.get().getId().equals(me.getId())) {
            return bad("That email is already in use");
        }

        me.setFirstName(firstName);
        me.setLastName(lastName);
        me.setEmail(email);
        me.setPhoneNumber(phone);
        me.setModifiedBy(me.getId());
        memberRepository.save(me);

        Map<String, String> result = new HashMap<>();
        result.put("firstName", firstName);
        result.put("lastName", lastName);
        result.put("email", email);
        result.put("phoneNumber", phone);
        return ResponseEntity.ok(result);
    }

    // Change my own password
    @PutMapping("/password")
    public ResponseEntity<?> changePassword(@RequestBody Map<String, String> body, Authentication auth) {
        Member me = memberRepository.findById(auth.getName()).orElse(null);
        if (me == null) return ResponseEntity.notFound().build();

        String current = body.get("currentPassword");
        String next = body.get("newPassword");

        if (current == null || !passwordEncoder.matches(current, me.getPassword())) {
            return bad("Current password is wrong");
        }
        if (next == null || next.length() < 8) return bad("New password needs at least 8 characters");

        me.setPassword(passwordEncoder.encode(next));
        me.setModifiedBy(me.getId());
        memberRepository.save(me);
        return ResponseEntity.ok().build();
    }

    private String clean(String value) {
        return value == null ? "" : value.trim();
    }

    private ResponseEntity<?> bad(String message) {
        Map<String, String> error = new HashMap<>();
        error.put("message", message);
        return ResponseEntity.badRequest().body(error);
    }
}