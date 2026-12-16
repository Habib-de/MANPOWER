package com.manpower.controller;

import com.manpower.entity.Group;
import com.manpower.entity.Member;
import com.manpower.enums.MemberRole;
import com.manpower.enums.MemberStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import java.security.Principal;
import java.util.List;

@RestController
@RequestMapping("/api/members")
public class RoleSwitchController {

    @PersistenceContext
    private EntityManager em;

    @PostMapping("/{id}/make-admin")
    @Transactional
    public ResponseEntity<String> makeAdmin(@PathVariable String id, Principal principal) {
        // Only a SuperAdmin may do this
        List<MemberRole> caller = em.createQuery(
                "select m.role from Member m where m.email = :n or m.id = :n", MemberRole.class)
                .setParameter("n", principal.getName())
                .getResultList();
        if (!caller.contains(MemberRole.SuperAdmin)) {
            return ResponseEntity.status(403).body("Only a SuperAdmin can switch roles");
        }

        Member target = em.find(Member.class, id);
        if (target == null || target.getGroup() == null) {
            return ResponseEntity.badRequest().body("Member not found or has no group");
        }
        if (target.getRole() != MemberRole.Member || target.getStatus() != MemberStatus.Active) {
            return ResponseEntity.badRequest().body("Only an active Member can be made GroupAdmin");
        }
        Group group = target.getGroup();

        List<String> oldAdmins = em.createQuery(
                "select m.id from Member m where m.role = :role and (m.group.id = :g or m.id = :owner)",
                String.class)
                .setParameter("role", MemberRole.GroupAdmin)
                .setParameter("g", group.getId())
                .setParameter("owner", group.getCreatedBy())
                .getResultList();

        // Move group ownership to the new admin
        em.createQuery("update Group g set g.createdBy = :id where g.id = :g")
                .setParameter("id", id).setParameter("g", group.getId()).executeUpdate();

        if (!oldAdmins.isEmpty()) {
            em.createQuery("update Group g set g.createdBy = :id where g.createdBy in :old")
                    .setParameter("id", id).setParameter("old", oldAdmins).executeUpdate();
            em.createQuery("update Member m set m.role = :role where m.id in :old")
                    .setParameter("role", MemberRole.Member).setParameter("old", oldAdmins).executeUpdate();
        }

        em.createQuery("update Member m set m.role = :role where m.id = :id")
                .setParameter("role", MemberRole.GroupAdmin).setParameter("id", id).executeUpdate();

        return ResponseEntity.ok("Role switched");
    }
}