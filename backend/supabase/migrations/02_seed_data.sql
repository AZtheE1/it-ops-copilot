-- 02_seed_data.sql
-- Northstar Labs IT Ops Copilot — deterministic seed data for the enterprise_it domain.
-- Embeddings are intentionally NULL here; populate them with `python -m app.ingest`.

-- ---------------------------------------------------------------------------
-- Domain
-- ---------------------------------------------------------------------------
insert into domains (id, name, description, is_active)
values (
  'enterprise_it',
  'Northstar Labs Enterprise IT',
  'Internal IT support: VPN, identity, endpoints, policies, tickets, and admin runbooks.',
  true
)
on conflict (id) do update
  set name = excluded.name,
      description = excluded.description,
      is_active = excluded.is_active;

-- ---------------------------------------------------------------------------
-- SLA policies (P1–P4)
-- ---------------------------------------------------------------------------
insert into sla_policies (priority, label, first_response_hr, resolution_hr, escalation_team, examples)
values
  ('P1', 'Critical', 0.25, 2.00, 'Incident Command',
   array['Security breach', 'Company-wide outage', 'Confirmed credential compromise']),
  ('P2', 'High', 0.50, 4.00, 'Core Network Ops',
   array['Multiple users blocked from VPN', 'Production gateway failure', 'MFA lockout with deadline']),
  ('P3', 'Medium', 4.00, 24.00, 'IT Service Desk',
   array['Single-user software issue', 'Printer problem', 'New license request']),
  ('P4', 'Low', 8.00, 72.00, 'IT Service Desk',
   array['Cosmetic device issue', 'Information request', 'Guest Wi-Fi voucher'])
on conflict (priority) do update
  set label = excluded.label,
      first_response_hr = excluded.first_response_hr,
      resolution_hr = excluded.resolution_hr,
      escalation_team = excluded.escalation_team,
      examples = excluded.examples;

-- ---------------------------------------------------------------------------
-- Tier-1 rules (18). Priority ASC: lower number = evaluated first.
-- ---------------------------------------------------------------------------
insert into rules (id, domain_id, rule_key, category, match_type, patterns, reply_text, action_hint, priority, is_active)
values
  ('a0000000-0000-4000-8000-000000000001', 'enterprise_it', 'phishing_report', 'security', 'keyword',
   array['clicked phishing', 'clicked a phishing', 'phishing link', 'phishing email', 'suspicious email', 'entered my password', 'gave my password'],
   'Thanks for reporting this immediately. Disconnect the device from Wi-Fi, do not enter any more credentials, and report the message with the Report Phishing button. If you already entered your password, reset it now at sso.northstar.example and open a P1 ticket with the Security team.',
   'open_ticket:P1:security', 5, true),

  ('a0000000-0000-4000-8000-000000000002', 'enterprise_it', 'greeting', 'general', 'keyword',
   array['hello', 'hi there', 'hey', 'good morning', 'good afternoon'],
   'Hello! I am the Northstar Labs IT Ops Copilot. Ask me about error codes, IT policies, VPN or MFA issues, or ticket status.',
   null, 10, true),

  ('a0000000-0000-4000-8000-000000000003', 'enterprise_it', 'thanks', 'general', 'keyword',
   array['thank you', 'thanks', 'cheers'],
   'You are welcome. If anything else comes up, I am here to help.',
   null, 20, true),

  ('a0000000-0000-4000-8000-000000000004', 'enterprise_it', 'password_reset', 'identity', 'keyword',
   array['reset password', 'forgot password', 'change my password', 'password expired'],
   'You can reset your password at the Northstar SSO portal (sso.northstar.example) after completing an MFA prompt. If you cannot sign in, open a P2 ticket for identity verification. [IT-POL-002 · §1]',
   null, 30, true),

  ('a0000000-0000-4000-8000-000000000005', 'enterprise_it', 'mfa_help', 'identity', 'keyword',
   array['mfa reset', 'lost phone', 'new phone', 'authenticator', 'ERR_MFA_881'],
   'ERR_MFA_881 means your MFA factor must be re-enrolled. Re-enroll in Okta Verify and wait up to 10 minutes. If you lost your only factor, open a P2 ticket for identity verification. [IT-POL-002 · §2]',
   null, 35, true),

  ('a0000000-0000-4000-8000-000000000006', 'enterprise_it', 'vpn_help', 'network', 'keyword',
   array['vpn', 'ERR_VPN_403', 'wireguard'],
   'For ERR_VPN_403: refresh Okta Verify, run `ns-vpn refresh --clear-state`, then reconnect to the us-west-2 gateway. For other VPN issues, include the error code and your OS version so I can find the right guide. [IT-POL-001 · §2]',
   null, 40, true),

  ('a0000000-0000-4000-8000-000000000007', 'enterprise_it', 'guest_wifi', 'network', 'keyword',
   array['guest wifi', 'guest wi-fi', 'guest network'],
   'Guest Wi-Fi vouchers are issued by the IT Service Desk or the office front desk. They are valid for 24 hours and must be requested by a Northstar employee hosting the visitor.',
   'open_ticket:P4:network', 45, true),

  ('a0000000-0000-4000-8000-000000000008', 'enterprise_it', 'laptop_refresh', 'hardware', 'keyword',
   array['laptop refresh', 'new laptop', 'hardware refresh', 'laptop replacement'],
   'Laptops are refreshed every 3 years for engineers and every 4 years for other roles. Early refresh requires manager approval and a failing battery or repeated repair history. [IT-POL-004 · §1]',
   null, 50, true),

  ('a0000000-0000-4000-8000-000000000009', 'enterprise_it', 'software_request', 'software', 'keyword',
   array['install software', 'software request', 'license', 'licence'],
   'Check the Northstar Self-Service app for pre-approved software first. Anything outside the catalog needs a software request with a business justification and manager approval. [IT-POL-005 · §1]',
   null, 55, true),

  ('a0000000-0000-4000-8000-000000000010', 'enterprise_it', 'printer_support', 'hardware', 'keyword',
   array['printer', 'print queue', 'toner'],
   'For printer issues, confirm the printer is on the office network, clear the print queue, and retry. If paper or toner is needed, open a P3 ticket with the printer asset tag.',
   'open_ticket:P3:hardware', 60, true),

  ('a0000000-0000-4000-8000-000000000011', 'enterprise_it', 'bitlocker_recovery', 'security', 'keyword',
   array['bitlocker', 'ERR_BITLOCKER_77'],
   'ERR_BITLOCKER_77 means BitLocker is asking for a recovery key after a firmware, TPM, or boot change. Retrieve your own key at mykeys.northstar.example after MFA. Never share recovery keys in chat or email. [IT-POL-003 · §2]',
   null, 65, true),

  ('a0000000-0000-4000-8000-000000000012', 'enterprise_it', 'ticket_reference', 'support', 'regex',
   array['\bINC-\d{4}\b'],
   'Your message references a ticket number. Live ticket lookup will be enabled with the tool-calling release; until then, the IT Service Desk can check its status for you.',
   'tool_pending:lookup_ticket', 70, true),

  ('a0000000-0000-4000-8000-000000000013', 'enterprise_it', 'sla_question', 'support', 'keyword',
   array['sla', 'service level', 'response time', 'resolution time'],
   'SLA targets: P1 first response in 15 minutes (2h resolution), P2 in 30 minutes (4h resolution), P3 in 4 hours (24h resolution), P4 in 8 hours (72h resolution). Live SLA lookup arrives with the tool-calling release. [IT-SUP-010 · §2]',
   'tool_pending:lookup_sla', 75, true),

  ('a0000000-0000-4000-8000-000000000014', 'enterprise_it', 'ticket_creation', 'support', 'keyword',
   array['open a ticket', 'create a ticket', 'file a ticket', 'new ticket'],
   'Ticket creation through chat will be enabled with the tool-calling release. For now, please open the request in the IT Service Portal and include any error code and affected device.',
   'tool_pending:create_ticket', 80, true),

  ('a0000000-0000-4000-8000-000000000015', 'enterprise_it', 'offboarding_help', 'identity', 'keyword',
   array['offboarding', 'offboard', 'terminate employee', 'leaver'],
   'Offboarding is handled by the employee''s manager through the HR system. IT receives the leaver workflow automatically; do not disable accounts manually outside an active security incident.',
   null, 85, true),

  ('a0000000-0000-4000-8000-000000000016', 'enterprise_it', 'admin_access_request', 'identity', 'keyword',
   array['admin access', 'sudo', 'elevate privileges', 'break-glass'],
   'Elevated access requires manager approval plus a documented business justification and is reviewed by Identity & Access. Time-bound admin access is granted for a maximum of 8 hours; break-glass procedures are restricted to authorized IT admins.',
   null, 90, true),

  ('a0000000-0000-4000-8000-000000000017', 'enterprise_it', 'out_of_scope', 'general', 'keyword',
   array['weather', 'stock price', 'sports score', 'tell me a joke', 'write a poem'],
   'I can only help with Northstar Labs IT support topics such as error codes, devices, access, and IT policies. For anything else, please use an appropriate tool.',
   null, 95, true),

  ('a0000000-0000-4000-8000-000000000018', 'enterprise_it', 'goodbye', 'general', 'exact',
   array['bye', 'goodbye', 'see you', 'see ya'],
   'Goodbye! Come back any time you need IT help.',
   null, 100, true)
on conflict (domain_id, rule_key) do nothing;

-- ---------------------------------------------------------------------------
-- Documents (10: 7 public, 3 it_admin)
-- ---------------------------------------------------------------------------
insert into documents (id, domain_id, doc_code, title, category, access_level, version, owner_team, source_path, is_active)
values
  ('d1000000-0000-4000-8000-000000000001', 'enterprise_it', 'IT-POL-001', 'Corporate VPN & Remote Access Guide', 'network', 'public', 'v3.2', 'Network Ops', 'domains/enterprise_it/docs/IT-POL-001.md', true),
  ('d1000000-0000-4000-8000-000000000002', 'enterprise_it', 'IT-POL-002', 'Password, SSO & MFA Policy', 'identity', 'public', 'v4.1', 'Identity & Access', 'domains/enterprise_it/docs/IT-POL-002.md', true),
  ('d1000000-0000-4000-8000-000000000003', 'enterprise_it', 'IT-POL-003', 'Endpoint Security & Device Compliance', 'security', 'public', 'v3.0', 'Security Engineering', 'domains/enterprise_it/docs/IT-POL-003.md', true),
  ('d1000000-0000-4000-8000-000000000004', 'enterprise_it', 'IT-POL-004', 'Laptop Refresh & Hardware Lifecycle', 'hardware', 'public', 'v2.3', 'Endpoint Engineering', 'domains/enterprise_it/docs/IT-POL-004.md', true),
  ('d1000000-0000-4000-8000-000000000005', 'enterprise_it', 'IT-POL-005', 'Software Requests & Licensing', 'software', 'public', 'v2.1', 'IT Service Desk', 'domains/enterprise_it/docs/IT-POL-005.md', true),
  ('d1000000-0000-4000-8000-000000000006', 'enterprise_it', 'IT-NET-014', 'WireGuard Gateway & Network Troubleshooting', 'network', 'public', 'v2.0', 'Core Network Ops', 'domains/enterprise_it/docs/IT-NET-014.md', true),
  ('d1000000-0000-4000-8000-000000000007', 'enterprise_it', 'IT-SUP-010', 'Getting Help & Support Channels', 'support', 'public', 'v1.8', 'IT Service Desk', 'domains/enterprise_it/docs/IT-SUP-010.md', true),
  ('d1000000-0000-4000-8000-000000000008', 'enterprise_it', 'IT-ADM-101', 'Privileged IAM & Break-Glass Procedures', 'identity', 'it_admin', 'v2.4', 'Identity & Access', 'domains/enterprise_it/docs/IT-ADM-101.md', true),
  ('d1000000-0000-4000-8000-000000000009', 'enterprise_it', 'IT-ADM-102', 'Database Access & Production Change Control', 'platform', 'it_admin', 'v1.6', 'Platform Engineering', 'domains/enterprise_it/docs/IT-ADM-102.md', true),
  ('d1000000-0000-4000-8000-000000000010', 'enterprise_it', 'IT-ADM-103', 'Security Incident Response Runbook — Phishing & Credential Compromise', 'security', 'it_admin', 'v3.1', 'Security Operations', 'domains/enterprise_it/docs/IT-ADM-103.md', true)
on conflict (doc_code) do update
  set title = excluded.title,
      category = excluded.category,
      access_level = excluded.access_level,
      version = excluded.version,
      owner_team = excluded.owner_team,
      source_path = excluded.source_path,
      is_active = excluded.is_active,
      updated_at = now();

-- ---------------------------------------------------------------------------
-- Document chunks (24). Embeddings stay NULL until app.ingest runs.
-- ---------------------------------------------------------------------------
insert into document_chunks (id, document_id, domain_id, access_level, chunk_index, section, content, error_codes, token_count, metadata)
values
  -- IT-POL-001 (3 chunks)
  ('c0000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'enterprise_it', 'public', 0,
   'ERR_VPN_403 — Access Denied / Stale Group',
   'ERR_VPN_403 occurs when Okta SSO succeeds but the WireGuard gateway rejects the device certificate or the user''s group membership is stale. It commonly appears after a macOS update, a password change, or returning from travel with an expired posture token.',
   array['ERR_VPN_403'], 52, '{}'),
  ('c0000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001', 'enterprise_it', 'public', 1,
   'ERR_VPN_403 — Remediation Steps',
   'To fix ERR_VPN_403: (1) open Okta Verify and complete a biometric prompt to refresh your device posture assertion; (2) run ns-vpn refresh --clear-state in Terminal to flush stale WireGuard peer keys; (3) reconnect to the us-west-2 gateway. If ERR_VPN_403 persists, open a P2 ticket for certificate re-enrollment.',
   array['ERR_VPN_403'], 66, '{}'),
  ('c0000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000001', 'enterprise_it', 'public', 2,
   'Remote Access Requirements',
   'All remote access requires a Northstar-managed device with full-disk encryption, an active EDR agent, and MFA. Split tunneling is disabled by default; exceptions require manager and Security approval.',
   '{}', 37, '{}'),

  -- IT-POL-002 (3 chunks)
  ('c0000000-0000-4000-8000-000000000004', 'd1000000-0000-4000-8000-000000000002', 'enterprise_it', 'public', 0,
   'Password Standards',
   'Passwords must be at least 14 characters and are managed through the Northstar SSO portal at sso.northstar.example. Self-service reset requires a registered MFA factor. Passwords rotate automatically only when compromise is suspected.',
   '{}', 41, '{}'),
  ('c0000000-0000-4000-8000-000000000005', 'd1000000-0000-4000-8000-000000000002', 'enterprise_it', 'public', 1,
   'ERR_MFA_881 — MFA Factor Reset Required',
   'ERR_MFA_881 means the registered MFA factor was removed, replaced, or invalidated, for example after a phone upgrade. Re-enroll in Okta Verify, then wait up to 10 minutes for propagation. If you lost your only factor, open a P2 ticket for identity verification.',
   array['ERR_MFA_881'], 56, '{}'),
  ('c0000000-0000-4000-8000-000000000006', 'd1000000-0000-4000-8000-000000000002', 'enterprise_it', 'public', 2,
   'ERR_SSO_112 — Session Expired / Device Not Trusted',
   'ERR_SSO_112 indicates the SSO session expired or the device is not registered as trusted. Sign out of all browser sessions, clear cookies for sso.northstar.example, and sign in again with Okta Verify.',
   array['ERR_SSO_112'], 46, '{}'),

  -- IT-POL-003 (3 chunks)
  ('c0000000-0000-4000-8000-000000000007', 'd1000000-0000-4000-8000-000000000003', 'enterprise_it', 'public', 0,
   'ERR_CERT_519 — Device Certificate Expired',
   'ERR_CERT_519 appears when the device compliance certificate has expired. Connect to the corporate network or VPN and run ns-mdm enroll --renew-cert. Compliance certificates are valid for 180 days.',
   array['ERR_CERT_519'], 43, '{}'),
  ('c0000000-0000-4000-8000-000000000008', 'd1000000-0000-4000-8000-000000000003', 'enterprise_it', 'public', 1,
   'ERR_BITLOCKER_77 — BitLocker Recovery Key Required',
   'ERR_BITLOCKER_77 is shown when BitLocker enters recovery mode after firmware, TPM, or boot configuration changes. Employees retrieve their own recovery key at mykeys.northstar.example after MFA. IT admins must never share recovery keys over chat or email.',
   array['ERR_BITLOCKER_77'], 55, '{}'),
  ('c0000000-0000-4000-8000-000000000009', 'd1000000-0000-4000-8000-000000000003', 'enterprise_it', 'public', 2,
   'ERR_DNS_204 — Internal DNS Resolution Failure',
   'ERR_DNS_204 means the device cannot resolve internal hostnames. Confirm the device is on the corporate network, then run ns-dns flush && ns-dns check. Do not edit /etc/hosts manually.',
   array['ERR_DNS_204'], 41, '{}'),

  -- IT-POL-004 (2 chunks)
  ('c0000000-0000-4000-8000-000000000010', 'd1000000-0000-4000-8000-000000000004', 'enterprise_it', 'public', 0,
   'Eligibility & Refresh Cadence',
   'Standard laptops are refreshed every 3 years for engineers and every 4 years for other roles. Devices with failing batteries or repeated repairs qualify for an early refresh with manager approval.',
   '{}', 41, '{}'),
  ('c0000000-0000-4000-8000-000000000011', 'd1000000-0000-4000-8000-000000000004', 'enterprise_it', 'public', 1,
   'Request & Return Process',
   'Open a hardware request in the IT Service Portal. After the new laptop is enrolled and data migration is verified, return the old device within 5 business days so it can be securely wiped.',
   '{}', 41, '{}'),

  -- IT-POL-005 (2 chunks)
  ('c0000000-0000-4000-8000-000000000012', 'd1000000-0000-4000-8000-000000000005', 'enterprise_it', 'public', 0,
   'Approved Software Catalog',
   'Pre-approved software is available from the Northstar Self-Service app. Titles outside the catalog require a software request with a business justification and manager approval; Security reviews privacy and data-handling impact.',
   '{}', 43, '{}'),
  ('c0000000-0000-4000-8000-000000000013', 'd1000000-0000-4000-8000-000000000005', 'enterprise_it', 'public', 1,
   'License Allocation',
   'License keys are assigned per user and must never be shared. Requests for design, database, or developer tooling are fulfilled within 2 business days after approval.',
   '{}', 35, '{}'),

  -- IT-NET-014 (2 chunks)
  ('c0000000-0000-4000-8000-000000000014', 'd1000000-0000-4000-8000-000000000006', 'enterprise_it', 'public', 0,
   'Refreshing the Local VPN State',
   'The ns-vpn refresh --clear-state command flushes cached WireGuard peer keys and re-enrolls the device certificate with the nearest gateway. Run it only while disconnected from the VPN.',
   '{}', 37, '{}'),
  ('c0000000-0000-4000-8000-000000000015', 'd1000000-0000-4000-8000-000000000006', 'enterprise_it', 'public', 1,
   'Gateway Regions & Failover',
   'Primary gateways are us-west-2 (Oregon) and eu-central-1 (Frankfurt). If the primary gateway is unreachable, reconnect to the secondary region. Planned maintenance is announced in #it-status at least 24 hours ahead.',
   '{}', 42, '{}'),

  -- IT-SUP-010 (2 chunks)
  ('c0000000-0000-4000-8000-000000000016', 'd1000000-0000-4000-8000-000000000007', 'enterprise_it', 'public', 0,
   'Support Channels & Hours',
   'The IT Service Desk is staffed 24/7 for P1 incidents and 08:00-20:00 local time on weekdays for P2-P4 requests. Use chat for how-to questions and the Service Portal for anything that needs a tracked ticket.',
   '{}', 46, '{}'),
  ('c0000000-0000-4000-8000-000000000017', 'd1000000-0000-4000-8000-000000000007', 'enterprise_it', 'public', 1,
   'Escalation Path',
   'If a P1 incident is not acknowledged within 15 minutes, escalate to the Incident Command channel. P2 tickets without a first response within 1 hour are auto-escalated to the on-call lead.',
   '{}', 41, '{}'),

  -- IT-ADM-101 (2 chunks, it_admin only)
  ('c0000000-0000-4000-8000-000000000018', 'd1000000-0000-4000-8000-000000000008', 'enterprise_it', 'it_admin', 0,
   'ERR_BG_901 — Break-Glass Account Recovery',
   'ERR_BG_901 indicates the primary identity provider is unavailable and the break-glass admin path is required. Two authorized IT admins must approve break-glass access in the #sec-breakglass channel. Break-glass sessions expire after 60 minutes and are fully recorded.',
   array['ERR_BG_901'], 55, '{}'),
  ('c0000000-0000-4000-8000-000000000019', 'd1000000-0000-4000-8000-000000000008', 'enterprise_it', 'it_admin', 1,
   'ERR_IAM_610 — Privileged Role Misconfiguration',
   'ERR_IAM_610 occurs when an admin role assignment conflicts with the least-privilege policy, for example through nested group inheritance. IT admins must reconcile the group mapping in the IAM console and re-run the role audit before restoring access.',
   array['ERR_IAM_610'], 51, '{}'),

  -- IT-ADM-102 (2 chunks, it_admin only)
  ('c0000000-0000-4000-8000-000000000020', 'd1000000-0000-4000-8000-000000000009', 'enterprise_it', 'it_admin', 0,
   'ERR_PG_503 — Primary Database Unavailable',
   'ERR_PG_503 is raised when the production PostgreSQL primary fails health checks or a controlled failover is in progress. Confirm the failover state in the platform console before restarting services or opening an incident bridge.',
   array['ERR_PG_503'], 49, '{}'),
  ('c0000000-0000-4000-8000-000000000021', 'd1000000-0000-4000-8000-000000000009', 'enterprise_it', 'it_admin', 1,
   'Production Change Control',
   'Production schema changes require a reviewed migration, a staging run, and a maintenance window approved by Platform Engineering. Emergency changes need incident-commander approval and a post-incident review within 48 hours.',
   '{}', 43, '{}'),

  -- IT-ADM-103 (3 chunks, it_admin only)
  ('c0000000-0000-4000-8000-000000000022', 'd1000000-0000-4000-8000-000000000010', 'enterprise_it', 'it_admin', 0,
   'Phishing Triage',
   'When an employee reports a phishing email, preserve the original message, extract headers and URLs, and check the campaign against the email gateway. If credentials were submitted, force a password reset and revoke all sessions immediately.',
   '{}', 47, '{}'),
  ('c0000000-0000-4000-8000-000000000023', 'd1000000-0000-4000-8000-000000000010', 'enterprise_it', 'it_admin', 1,
   'Containment & Evidence',
   'Isolate compromised endpoints through the EDR console. Export audit logs before remediation and record the incident timeline in the case management system.',
   '{}', 32, '{}'),
  ('c0000000-0000-4000-8000-000000000024', 'd1000000-0000-4000-8000-000000000010', 'enterprise_it', 'it_admin', 2,
   'Severity & Notification',
   'Confirmed credential compromise is a P1 security incident. Notify the Security Incident Commander within 15 minutes and follow the regulatory notification checklist if personal data may have been exposed.',
   '{}', 40, '{}')
on conflict (document_id, chunk_index) do update
  set access_level = excluded.access_level,
      section = excluded.section,
      content = excluded.content,
      error_codes = excluded.error_codes,
      token_count = excluded.token_count,
      metadata = excluded.metadata;

-- ---------------------------------------------------------------------------
-- Semantic cache (3 entries, embeddings NULL until ingest)
-- ---------------------------------------------------------------------------
insert into semantic_cache (id, domain_id, access_level, question, answer, citations)
select v.id::uuid, 'enterprise_it', v.access_level::doc_access_level, v.question, v.answer, v.citations::jsonb
from (values
  ('e0000000-0000-4000-8000-000000000001', 'public',
   'How do I fix ERR_VPN_403 on macOS?',
   'ERR_VPN_403 is caused by a stale device posture token or a rejected WireGuard certificate. Refresh Okta Verify, run ns-vpn refresh --clear-state, then reconnect to the us-west-2 gateway. If it persists, open a P2 ticket. [IT-POL-001 · §1][IT-POL-001 · §2][IT-NET-014 · §4]',
   '[{"doc_code":"IT-POL-001","section":"ERR_VPN_403 — Access Denied / Stale Group"},{"doc_code":"IT-POL-001","section":"ERR_VPN_403 — Remediation Steps"},{"doc_code":"IT-NET-014","section":"Refreshing the Local VPN State"}]'),
  ('e0000000-0000-4000-8000-000000000002', 'public',
   'What are the SLA targets for P1 and P2 tickets?',
   'P1: 15-minute first response with a 2-hour resolution target and Incident Command escalation. P2: 30-minute first response with a 4-hour resolution target and Core Network Ops escalation. [IT-SUP-010 · §2]',
   '[{"doc_code":"IT-SUP-010","section":"Escalation Path"}]'),
  ('e0000000-0000-4000-8000-000000000003', 'it_admin',
   'What is the break-glass procedure for ERR_BG_901?',
   'ERR_BG_901 requires two authorized IT admins to approve break-glass access in the #sec-breakglass channel. Sessions expire after 60 minutes and are fully recorded. [IT-ADM-101 · §1]',
   '[{"doc_code":"IT-ADM-101","section":"ERR_BG_901 — Break-Glass Account Recovery"}]')
) as v(id, access_level, question, answer, citations)
where not exists (select 1 from semantic_cache sc where sc.id = v.id::uuid);

-- ---------------------------------------------------------------------------
-- Tickets (INC-1041 .. INC-1050)
-- ---------------------------------------------------------------------------
insert into tickets (id, ticket_number, domain_id, requester_name, requester_email, category, priority, status, error_code, summary, description, assigned_to, sla_due_at, created_at, updated_at)
values
  ('b0000000-0000-4000-8000-000000000001', 'INC-1041', 'enterprise_it', 'Maya Chen', 'maya.chen@northstar.example', 'hardware', 'P3', 'open', null,
   'Laptop battery swelling on 2023 MacBook Pro',
   'Battery swelling noticed during travel; device still powers on but trackpad is lifting. Replacement requested.',
   'Endpoint Engineering', '2026-12-19 09:15+00', '2026-12-18 09:15+00', '2026-12-18 09:15+00'),

  ('b0000000-0000-4000-8000-000000000002', 'INC-1042', 'enterprise_it', 'Priya Nair', 'priya.nair@northstar.example', 'network', 'P2', 'in_progress', 'ERR_VPN_403',
   'VPN gateway us-west-2 certificate rotation stalled',
   'Multiple users report ERR_VPN_403 after macOS update. Core Network Ops is rotating the us-west-2 gateway certificate; workaround is the eu-central-1 secondary gateway.',
   'Core Network Ops', '2026-12-18 10:10+00', '2026-12-18 06:10+00', '2026-12-18 06:40+00'),

  ('b0000000-0000-4000-8000-000000000003', 'INC-1043', 'enterprise_it', 'Daniel Okafor', 'daniel.okafor@northstar.example', 'software', 'P3', 'waiting_user', null,
   'Figma license request for design team',
   'Manager approved two additional Figma seats. Waiting for the requester to confirm billing cost center.',
   'IT Service Desk', '2026-12-19 14:20+00', '2026-12-18 14:20+00', '2026-12-18 15:05+00'),

  ('b0000000-0000-4000-8000-000000000004', 'INC-1044', 'enterprise_it', 'Sofia Alvarez', 'sofia.alvarez@northstar.example', 'network', 'P4', 'resolved', null,
   'Guest Wi-Fi voucher for client workshop',
   'Requested 10 guest vouchers for a client workshop in the Lisbon office. Vouchers issued and validated.',
   'IT Service Desk', '2026-12-21 11:00+00', '2026-12-17 11:00+00', '2026-12-17 13:30+00'),

  ('b0000000-0000-4000-8000-000000000005', 'INC-1045', 'enterprise_it', 'Liam O''Connor', 'liam.oconnor@northstar.example', 'security', 'P1', 'open', null,
   'Suspected phishing credential submission',
   'Employee entered SSO credentials on a lookalike login page. Password reset and session revocation in progress; Security Operations investigating.',
   'Security Operations', '2026-12-18 08:05+00', '2026-12-18 07:50+00', '2026-12-18 08:02+00'),

  ('b0000000-0000-4000-8000-000000000006', 'INC-1046', 'enterprise_it', 'Hana Kobayashi', 'hana.kobayashi@northstar.example', 'identity', 'P2', 'in_progress', 'ERR_MFA_881',
   'ERR_MFA_881 re-enrollment after phone upgrade',
   'New phone does not have Okta Verify enrolled. Identity verification call scheduled.',
   'Identity & Access', '2026-12-18 12:30+00', '2026-12-18 12:00+00', '2026-12-18 12:20+00'),

  ('b0000000-0000-4000-8000-000000000007', 'INC-1047', 'enterprise_it', 'Tomasz Nowak', 'tomasz.nowak@northstar.example', 'network', 'P3', 'resolved', 'ERR_DNS_204',
   'ERR_DNS_204 after office move',
   'Internal hostnames failed to resolve on the new floor. Switched to the correct VLAN and ran ns-dns flush; resolved.',
   'Core Network Ops', '2026-12-16 08:00+00', '2026-12-15 08:00+00', '2026-12-15 10:12+00'),

  ('b0000000-0000-4000-8000-000000000008', 'INC-1048', 'enterprise_it', 'Grace Kim', 'grace.kim@northstar.example', 'identity', 'P3', 'open', 'ERR_SSO_112',
   'ERR_SSO_112 only in Safari',
   'Safari shows ERR_SSO_112 after sleep. Chrome works. Advised to clear sso.northstar.example cookies; awaiting confirmation.',
   'IT Service Desk', '2026-12-19 10:40+00', '2026-12-18 10:40+00', '2026-12-18 10:40+00'),

  ('b0000000-0000-4000-8000-000000000009', 'INC-1049', 'enterprise_it', 'Noah Williams', 'noah.williams@northstar.example', 'hardware', 'P4', 'waiting_user', null,
   'Laptop refresh for finance analyst',
   'Four-year-old laptop eligible for standard refresh. Waiting for manager to confirm preferred delivery date.',
   'Endpoint Engineering', '2026-12-21 09:00+00', '2026-12-16 09:00+00', '2026-12-16 11:20+00'),

  ('b0000000-0000-4000-8000-000000000010', 'INC-1050', 'enterprise_it', 'Aisha Bello', 'aisha.bello@northstar.example', 'security', 'P2', 'open', 'ERR_CERT_519',
   'ERR_CERT_519 device certificates expiring on lab machines',
   'Eight lab workstations report ERR_CERT_519. Certificate renewal via ns-mdm enroll --renew-cert is scheduled for the next maintenance window.',
   'Security Engineering', '2026-12-18 13:30+00', '2026-12-18 13:00+00', '2026-12-18 13:05+00')
on conflict (ticket_number) do nothing;
