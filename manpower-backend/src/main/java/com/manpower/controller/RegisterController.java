package com.manpower.controller;

import com.manpower.entity.Group;
import com.manpower.entity.Member;
import com.manpower.enums.MemberRole;
import com.manpower.enums.MemberStatus;
import com.manpower.repository.GroupRepository;
import com.manpower.repository.MemberRepository;
import com.manpower.service.MemberService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/auth")
public class RegisterController {

    @Autowired private MemberService memberService;
    @Autowired private MemberRepository memberRepository;
    @Autowired private GroupRepository groupRepository;

    public static class RegisterRequest {
        public String firstName, lastName, email, phoneNumber, password, role, groupName, groupId;
    }

    // Public group list: only what the screen needs
    @GetMapping("/groups")
    public List<Map<String, String>> groups() {
        List<Map<String, String>> list = new ArrayList<>();
        for (Group g : groupRepository.findAll()) {
            Map<String, String> item = new HashMap<>();
            item.put("id", g.getId());
            item.put("groupName", g.getGroupName());
            list.add(item);
        }
        return list;
    }

    @PostMapping("/register")
    @Transactional
    public ResponseEntity<Map<String, String>> register(@RequestBody RegisterRequest r) {
        boolean isAdmin = "GroupAdmin".equals(r.role);

        if (r.password == null || r.password.length() < 8)
            throw new IllegalArgumentException("Password must be at least 8 characters.");
        if (isAdmin && (r.groupName == null || r.groupName.trim().isEmpty()))
            throw new IllegalArgumentException("Group name is required.");

        Group group = null;
        if (!isAdmin) {
            group = groupRepository.findById(String.valueOf(r.groupId))
                    .orElseThrow(() -> new IllegalArgumentException("Please select a group."));
        }

        Member m = new Member();
        m.setFirstName(r.firstName);
        m.setLastName(r.lastName);
        m.setEmail(r.email);
        m.setPhoneNumber(r.phoneNumber == null ? null : r.phoneNumber.replaceAll("[\\s-]", ""));
        m.setPassword(r.password);
        m.setRole(isAdmin ? MemberRole.GroupAdmin : MemberRole.Member); // never SuperAdmin
        m.setStatus(MemberStatus.Inactive);                             // always needs approval
        m.setMansoftTenantId("tenant-001");
        m.setGroup(group);
        String creator = group != null && group.getCreatedBy() != null ? group.getCreatedBy() : "self";
        m.setCreatedBy(creator);
        m.setModifiedBy(creator);

        Member saved = memberService.saveMember(m);

        if (isAdmin) {
            Group g = new Group();
            g.setGroupName(r.groupName.trim());
            g.setDescription("Group created by: " + r.firstName + " " + r.lastName);
            g.setCreationDate(new java.sql.Date(System.currentTimeMillis()));
            g.setCreatedBy(saved.getId());
            g.setModifiedBy(saved.getId());
            g.setMansoftTenantId("tenant-001");

            saved.setGroup(groupRepository.save(g)); // links the admin to the group
            saved.setCreatedBy(saved.getId());
            saved.setModifiedBy(saved.getId());
            memberRepository.save(saved);
        }

        return new ResponseEntity<>(Collections.singletonMap("message", "Registered"), HttpStatus.CREATED);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> badRequest(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(Collections.singletonMap("message", e.getMessage()));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, String>> duplicate(DataIntegrityViolationException e) {
        return new ResponseEntity<>(Collections.singletonMap("message",
                "Could not save. That email may already be registered."), HttpStatus.CONFLICT);
    }
}