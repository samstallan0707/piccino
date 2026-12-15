# Family access design

- Roles are administrative capabilities; relationship labels (Grandparent, Auntie, etc.) never grant access.
- Only authenticated, authorised owners/parents may issue invitations and edit or revoke grants for their family. Non-parent members receive no permissions by default. Scope grants to a specific baby profile; sharing with one child does not imply access to another.
- Invitations target a verified email, use cryptographically random single-use tokens (store hashes only), expire, and may be cancelled before acceptance. Accept atomically after checking expiry, revocation, recipient identity, and inviter's current authority. Invite acceptance never upgrades a guest to an owner/parent. Parent linking requires its own explicitly authorised flow.
- Check membership and grants server-side on every read, write, matching query and media request. Do not infer permission from a hidden UI or a relationship. Scope media to explicitly shared content; private scans and journal entries stay private. Upload, comment and download also require appropriate shared-album access.
- Keep parent-to-parent name matches independent of relative votes. A relative's own matches are optional and require explicit permission; exposing parent choices or revealing matches must respect the parents' sharing preferences. Suggestions do not automatically alter the parents' shortlist.
- Revocation blocks subsequent requests. Previously downloaded copies or screenshots cannot be revoked. Use private object storage and short-lived or access-checked media delivery.
- Migration 0002 adds storage for these concepts; it does not implement authentication, authorisation, invites, matching or uploads. The current app remains a local preview.
