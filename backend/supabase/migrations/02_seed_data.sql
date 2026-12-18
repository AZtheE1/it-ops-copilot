-- ============================================================================
-- 02_seed_data.sql
-- Fictional Company: Northstar Labs — Enterprise IT Ops Copilot Seed Data
-- Run AFTER 01_schema_and_rpc.sql.
-- Safe to re-run (uses ON CONFLICT). Embeddings are NULL initially and get
-- populated by your Python ingestion script (`python -m app.ingest`).
-- ============================================================================

-- 1. Domain
INSERT INTO domains (id, name, description, is_active) VALUES
  ('enterprise_it', 'Enterprise IT Operations', 'Northstar Labs IT policies, error-code runbooks, SLA lookup, and ticket triage.', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 2. SLA Policies (4 deterministic tiers)
INSERT INTO sla_policies (priority, label, first_response_hr, resolution_hr, escalation_team, examples) VALUES
  ('P1', 'Critical Outage',  0.25,   4.00, 'IT Incident Commander', 'Company-wide SSO/VPN outage, active ransomware, production credential leak'),
  ('P2', 'High Impact',      1.00,   8.00, 'Tier-2 Systems Team',   'Individual MFA lockout blocking work, BitLocker recovery lock, stolen laptop'),
  ('P3', 'Standard Request', 4.00,  24.00, 'IT Service Desk',       'Software license request, VPN split-tunnel issue, printer configuration'),
  ('P4', 'Low / Inquiry',    8.00,  72.00, 'IT Service Desk',       'Accessory replacement, ergonomic dock request, general policy question')
ON CONFLICT (priority) DO UPDATE SET
  first_response_hr = EXCLUDED.first_response_hr,
  resolution_hr     = EXCLUDED.resolution_hr,
  escalation_team   = EXCLUDED.escalation_team,
  examples          = EXCLUDED.examples;

-- 3. Tier 1 Deterministic Rules (18 rules — greetings, quick links, exact commands)
INSERT INTO rules (domain_id, rule_key, category, match_type, patterns, reply_text, action_hint, priority) VALUES
  ('enterprise_it', 'greeting', 'general', 'keyword',
    ARRAY['hello', 'hi', 'hey', 'good morning', 'good afternoon'],
    'Hello! I''m the Northstar Labs IT Ops Copilot. Ask me about VPN/MFA error codes, software requests, laptop policies, SLAs, or ticket status.',
    NULL, 10),
  ('enterprise_it', 'thanks', 'general', 'keyword',
    ARRAY['thank you', 'thanks', 'appreciate it', 'cheers'],
    'You''re welcome! Let me know if you need to check another policy, error code, or open a ticket.',
    NULL, 15),
  ('enterprise_it', 'goodbye', 'general', 'keyword',
    ARRAY['bye', 'goodbye', 'see you', 'exit'],
    'Goodbye! If an issue becomes urgent (P1/P2), call the 24/7 IT Hotline at ext. 4911.',
    NULL, 20),
  ('enterprise_it', 'help_menu', 'general', 'keyword',
    ARRAY['what can you do', 'help', 'commands', 'capabilities'],
    'I handle: (1) instant IT FAQs & links, (2) policy & error-code search with citations (e.g., ERR_VPN_403, ERR_MFA_881), and (3) SLA lookups & mock ticket creation.',
    NULL, 25),
  ('enterprise_it', 'service_hours', 'general', 'keyword',
    ARRAY['support hours', 'it hours', 'when is it open', 'opening hours'],
    'Standard IT Service Desk hours are Monday–Friday, 08:00–19:00 local time. P1/P2 emergencies are staffed 24/7 via the on-call hotline (ext. 4911).',
    NULL, 30),
  ('enterprise_it', 'password_portal', 'identity', 'keyword',
    ARRAY['reset password', 'forgot password', 'change password', 'password link'],
    'Reset your SSO password directly at https://id.northstar.internal/reset. If you''re locked out or don''t receive the OTP, ask me about ERR_MFA_881 or open a P2 ticket.',
    'password_reset_link', 35),
  ('enterprise_it', 'wifi_guest', 'network', 'keyword',
    ARRAY['guest wifi', 'guest wi-fi', 'visitor wifi', 'wifi password'],
    'Visitors connect to SSID "Northstar-Guest" and register via the captive portal with a sponsor email. Employee laptops must always use "Northstar-Corp-8021X".',
    NULL, 40),
  ('enterprise_it', 'printer_setup', 'hardware', 'keyword',
    ARRAY['printer', 'print queue', 'add printer'],
    'Install the universal queue "NS-FollowMe-Secure" via Self-Service Portal (macOS/Windows) and tap your employee badge at any floor multifunction printer.',
    NULL, 45),
  ('enterprise_it', 'vpn_portal', 'network', 'keyword',
    ARRAY['download vpn', 'install vpn', 'vpn client'],
    'Download WireGuard Enterprise Client from the Software Center app. Never install personal/consumer VPN clients on company-managed devices.',
    NULL, 50),
  ('enterprise_it', 'ticket_check_hint', 'tickets', 'regex',
    ARRAY['^where is my ticket$', '^ticket status$'],
    'Share your ticket ID (format: INC-1042) and I''ll look up its live status, owner, and SLA deadline.',
    'open_ticket_lookup', 55),
  ('enterprise_it', 'create_ticket_hint', 'tickets', 'exact',
    ARRAY['open ticket', 'create ticket', 'new ticket', 'file a ticket'],
    'I can open an IT ticket for you. Tell me a short summary, any error code, and whether work is blocked (so I assign the right SLA priority).',
    'open_ticket_modal', 60),
  ('enterprise_it', 'phishing_urgent', 'security', 'keyword',
    ARRAY['clicked phishing', 'phishing link', 'suspicious email', 'got hacked', 'compromised'],
    'Urgent: Disconnect from corporate Wi-Fi immediately, do NOT delete the email, and forward it as an attachment to soc@northstar.internal. This triggers a P1/P2 security review.',
    'escalate_soc', 5),
  ('enterprise_it', 'lost_device_urgent', 'security', 'keyword',
    ARRAY['lost laptop', 'stolen laptop', 'stolen phone', 'missing macbook'],
    'Urgent: Report lost or stolen devices within 1 hour to security@northstar.internal or ext. 4911 so IT can trigger remote lock/wipe immediately (P1/P2).',
    'escalate_soc', 6),
  ('enterprise_it', 'slack_channels', 'collaboration', 'keyword',
    ARRAY['it slack', 'help channel', 'slack channel'],
    'Public IT help channels: #it-helpdesk (general), #sec-phishing (security alerts), and #cloud-iam (AWS/GCP permissions).',
    NULL, 65),
  ('enterprise_it', 'zoom_room', 'collaboration', 'keyword',
    ARRAY['meeting room tv', 'zoom room', 'conference room av'],
    'Tap "Reset Room" on the table iPad if HDMI/wireless casting stalls. If the room camera stays offline, log a P3 ticket with the room code.',
    NULL, 70),
  ('enterprise_it', 'onboarding_checklist', 'lifecycle', 'keyword',
    ARRAY['new hire setup', 'onboarding laptop', 'first day it'],
    'New hires receive laptop enrollment instructions 3 days before start date. Required Day-1 setup: Okta Verify MFA, WireGuard VPN, CrowdStrike sensor, and disk encryption check.',
    NULL, 75),
  ('enterprise_it', 'sla_overview_hint', 'tickets', 'exact',
    ARRAY['sla', 'sla policy', 'response times'],
    'Northstar IT SLAs: P1 (15m resp / 4h fix), P2 (1h / 8h), P3 (4h / 24h), P4 (8h / 72h). Ask about a specific incident to see which priority applies.',
    NULL, 80),
  ('enterprise_it', 'bot_identity', 'general', 'keyword',
    ARRAY['who are you', 'are you human', 'are you a bot'],
    'I''m Northstar Labs'' automated IT Ops Copilot. I answer common questions with fixed rules, check official IT policy docs via hybrid RAG, and can route complex issues to IT humans.',
    NULL, 85)
ON CONFLICT (domain_id, rule_key) DO NOTHING;

-- 4. Documents (10 realistic IT docs: 7 public employee policies, 3 it_admin runbooks)
INSERT INTO documents (domain_id, doc_code, title, category, access_level, version, owner_team, source_path) VALUES
  ('enterprise_it', 'IT-POL-001', 'Corporate VPN & Remote Access Guide',          'network',  'public',   '2.4', 'Network Ops',       'docs/network/vpn_guide.md'),
  ('enterprise_it', 'IT-POL-002', 'Okta SSO & MFA Troubleshooting Policy',         'identity', 'public',   '3.1', 'Identity Team',     'docs/identity/mfa_policy.md'),
  ('enterprise_it', 'IT-POL-003', 'Password, Passkey & Credential Standards',      'security', 'public',   '2.0', 'InfoSec',           'docs/security/passwords.md'),
  ('enterprise_it', 'IT-POL-004', 'Laptop Refresh, Hardware & Lost Device Policy', 'hardware', 'public',   '1.8', 'Endpoint Eng',      'docs/hardware/laptop_policy.md'),
  ('enterprise_it', 'IT-POL-005', 'Software Procurement & SaaS Approval Matrix',   'software', 'public',   '2.2', 'IT Governance',     'docs/software/saas_approval.md'),
  ('enterprise_it', 'IT-POL-006', 'Phishing & Security Incident Response',         'security', 'public',   '3.0', 'SOC',               'docs/security/incident_response.md'),
  ('enterprise_it', 'IT-POL-007', 'Endpoint Encryption & BitLocker Recovery',      'hardware', 'public',   '1.5', 'Endpoint Eng',      'docs/hardware/bitlocker.md'),
  ('enterprise_it', 'IT-ADM-101', 'Active Directory Break-Glass Admin Runbook',    'identity', 'it_admin', '4.0', 'IAM Security',      'docs/admin/ad_breakglass.md'),
  ('enterprise_it', 'IT-ADM-102', 'Production Key Rotation & Cloud IAM Escalation','security', 'it_admin', '2.7', 'Platform Security', 'docs/admin/iam_rotation.md'),
  ('enterprise_it', 'IT-ADM-103', 'PostgreSQL Disaster Recovery & Backup Runbook', 'infra',    'it_admin', '3.3', 'SRE / Infra',       'docs/admin/pg_dr_runbook.md')
ON CONFLICT (domain_id, doc_code) DO NOTHING;

-- 5. Document Chunks (28 richly detailed chunks with exact error codes for hybrid search testing)
INSERT INTO document_chunks (document_id, domain_id, access_level, chunk_index, section, content, error_codes, token_count)
SELECT d.id, 'enterprise_it', d.access_level, v.chunk_index, v.section, v.content, v.error_codes, v.token_count
FROM (VALUES
  -- IT-POL-001: VPN Guide
  ('IT-POL-001', 0, 'Connection & Approved Regions',
    'All remote employees must connect through WireGuard Enterprise before accessing internal hosts (*.northstar.internal). Split tunneling is enabled only for public video calls (Zoom/Meet) and blocked for production subnets (10.40.0.0/16). Travel from non-approved countries requires a Travel Access Request filed 5 business days ahead via IT Governance.',
    ARRAY[]::text[], 68),
  ('IT-POL-001', 1, 'ERR_VPN_403 — Access Denied / Stale Group',
    'ERR_VPN_403 occurs when Okta SSO succeeds but the WireGuard gateway rejects the user certificate because the user is missing from the "vpn-employees" AD group or their device posture check failed. Fix: (1) Open the Company Portal and click Sync Device, (2) verify CrowdStrike sensor shows green/running, (3) wait 10 minutes for group sync. If ERR_VPN_403 persists, raise a P3 ticket including your OS version and gateway region.',
    ARRAY['ERR_VPN_403'], 92),
  ('IT-POL-001', 2, 'ERR_DNS_204 — Internal DNS Timeout',
    'ERR_DNS_204 means the VPN tunnel is established but DNS queries to 10.10.0.53 time out. Common causes: hotel captive portals hijacking UDP/53 or leftover local Docker bridge routes colliding with 10.40.0.0/16. Fix: disable IPv6 temporarily, disconnect/reconnect WireGuard, and run flushdns. On Linux, verify systemd-resolved lists tun0 ahead of wlan0.',
    ARRAY['ERR_DNS_204'], 84),
  ('IT-POL-001', 3, 'ERR_CERT_519 — Expired Device Certificate',
    'ERR_CERT_519 indicates the machine TLS certificate issued by Northstar Internal CA has expired (certificates rotate every 180 days). Connect via corp Wi-Fi or run "ns-cert-renew --force" from the terminal. If the laptop has been offline for more than 45 days, IT Service Desk must re-issue the enrollment token under a P2 ticket.',
    ARRAY['ERR_CERT_519'], 74),

  -- IT-POL-002: MFA Policy
  ('IT-POL-002', 0, 'Mandatory MFA & Hardware Keys',
    'All Northstar Labs accounts require phishing-resistant MFA. Engineering and IT Admin roles must register at least one FIDO2 hardware key (YubiKey 5) plus Okta Verify as backup. SMS one-time passwords are deprecated and disabled for all production systems.',
    ARRAY[]::text[], 54),
  ('IT-POL-002', 1, 'ERR_MFA_881 — Push Loop / Token Lockout',
    'ERR_MFA_881 triggers after 5 consecutive failed or timed-out Okta Verify pushes within 10 minutes, automatically locking MFA for 30 minutes. Self-service wait does not apply if you got a new phone. For a replacement phone, a manager must verify identity on a live video call before IT resets MFA enrollment. File a P2 ticket if work is fully blocked.',
    ARRAY['ERR_MFA_881'], 82),
  ('IT-POL-002', 2, 'ERR_SSO_112 — Clock Skew & SAML Failure',
    'ERR_SSO_112 is caused by device clock drift exceeding 120 seconds between your laptop and the Okta SAML assertion server. Enable Automatic Date & Time (NTP pool: time.cloudflare.com) and retry in an incognito window after clearing northstar.internal cookies.',
    ARRAY['ERR_SSO_112'], 58),

  -- IT-POL-003: Passwords
  ('IT-POL-003', 0, 'Length, Rotation & Managers',
    'SSO passphrases must be at least 16 characters long. Mandatory 90-day rotation is no longer enforced unless a credential is flagged as compromised or exposed in a breach feed. Approved password manager: 1Password Business (personal vaults are allowed free via the work perk, but corporate secrets belong strictly in shared company vaults).',
    ARRAY[]::text[], 67),
  ('IT-POL-003', 1, 'Prohibited Credential Practices',
    'Never paste API keys, database URLs, or service tokens into Slack, email, Jira comments, or public GitHub repos. If a secret is accidentally committed, treat it as compromised immediately: revoke/rotate it within 15 minutes and notify #sec-phishing (P1 if production, P2 if staging).',
    ARRAY[]::text[], 60),

  -- IT-POL-004: Hardware & Lost Device
  ('IT-POL-004', 0, 'Laptop Refresh Eligibility',
    'Standard laptops qualify for refresh every 36 months. Battery degradation below 75% capacity or verified hardware failure accelerates eligibility. Engineering staff may choose MacBook Pro 14/16 (M-series, 32GB RAM minimum) or ThinkPad X1/P-series running Ubuntu 24.04 LTS.',
    ARRAY[]::text[], 56),
  ('IT-POL-004', 1, 'Lost or Stolen Device Protocol',
    'If a corporate laptop or phone is lost or stolen: (1) notify security@northstar.internal or call ext. 4911 within 1 hour, (2) provide last known location and serial number if available, (3) file a local police report for theft within 24 hours for insurance reimbursement. Employees are NOT billed for accidental theft when reported promptly.',
    ARRAY[]::text[], 72),
  ('IT-POL-004', 2, 'Replacement Loaner Laptops',
    'While a repair or stolen-device replacement is in progress, IT Service Desk issues a loaner laptop within 4 business hours for on-site staff or ships overnight for remote staff (P2 ticket). Local data should always live in GitHub, Google Drive, or OneDrive so wipes cause zero data loss.',
    ARRAY[]::text[], 61),

  -- IT-POL-005: Software Procurement
  ('IT-POL-005', 0, 'Approval Thresholds & Cost Tiers',
    'Software under $50/user/month already on the Approved SaaS Catalog needs only manager approval (SLA: 24 hours). Purchases between $50–$500/month require IT Governance + Department VP sign-off. Anything over $500/month, or any tool requesting SSO/OAuth access to production data, requires a full InfoSec vendor review (typical lead time: 10–15 business days).',
    ARRAY[]::text[], 76),
  ('IT-POL-005', 1, 'Shadow IT & Unapproved AI Tools',
    'Uploading confidential source code, customer records, or internal policies into unapproved consumer AI tools is prohibited. Approved AI coding/assistant tools are provisioned exclusively through the Software Center with enterprise zero-data-retention agreements enabled.',
    ARRAY[]::text[], 49),

  -- IT-POL-006: Phishing & IR
  ('IT-POL-006', 0, 'Recognizing & Reporting Phishing',
    'Suspicious emails promising urgent payroll updates, MFA resets, or shared invoice links should be reported using the "Report Phish" Outlook/Gmail button. Never click links or enter credentials to verify. Employees who click a simulated phishing test receive brief refresher training—never disciplinary action on the first occurrence.',
    ARRAY[]::text[], 64),
  ('IT-POL-006', 1, 'If You Entered Credentials',
    'If you accidentally submitted credentials on a phishing page: (1) disconnect Wi-Fi immediately, (2) contact SOC via phone ext. 4911 or #sec-phishing, (3) SOC will revoke all active Okta/OAuth sessions and force a password + MFA reset. Response SLA is 15 minutes (P1).',
    ARRAY[]::text[], 60),

  -- IT-POL-007: BitLocker & Encryption
  ('IT-POL-007', 0, 'ERR_BITLOCKER_77 — Recovery Key Prompt',
    'ERR_BITLOCKER_77 appears after a BIOS/firmware update, TPM reset, or docking-station change triggers Windows BitLocker recovery. Employees should never guess the 48-digit key. Log in to https://id.northstar.internal/devices on your phone using Okta MFA to view your device''s escrowed recovery key, or submit a P2 ticket quoting the Recovery Key ID (first 8 characters).',
    ARRAY['ERR_BITLOCKER_77'], 82),
  ('IT-POL-007', 1, 'Linux LUKS & macOS FileVault',
    'Ubuntu laptops must enable full-disk LUKS encryption at provisioning; recovery keys are stored in IT MDM vault only. macOS FileVault keys escrow automatically to Jamf Pro within 24 hours of enrollment.',
    ARRAY[]::text[], 46),

  -- IT-ADM-101: Admin Break-Glass Runbook (RESTRICTED: it_admin only!)
  ('IT-ADM-101', 0, 'Break-Glass Account Activation',
    'ADMIN ONLY: Break-glass accounts (bg-adm-01, bg-adm-02) bypass Okta SSO solely when the identity provider experiences a verified P1 global outage. Passwords are split across two physical safes (HQ Server Room B and Disaster Recovery vault) and require dual-custody sign-off from the VP of Infrastructure plus InfoSec On-Call.',
    ARRAY['ERR_BG_901'], 70),
  ('IT-ADM-101', 1, 'Post-Incident Break-Glass Audit',
    'ADMIN ONLY: Within 4 hours of closing any P1 outage where a break-glass account was used, IAM Security must (1) rotate the break-glass credential, (2) export CloudTrail/AD event logs to the immutable audit bucket, and (3) attach the SIEM session transcript to the postmortem ticket.',
    ARRAY[]::text[], 58),

  -- IT-ADM-102: Admin Cloud IAM Rotation (RESTRICTED: it_admin only!)
  ('IT-ADM-102', 0, 'ERR_IAM_610 — Production Key Leak Protocol',
    'ADMIN ONLY: ERR_IAM_610 alerts when secret-scanning detects an active AWS/GCP/Supabase service_role key in a public or internal repo. Immediately execute revoke_key.py --env prod --dry-run=false, invalidate dependent JWT signing secrets, verify zero unauthorized egress in VPC flow logs over the past 24 hours, and page Incident Commander.',
    ARRAY['ERR_IAM_610'], 72),
  ('IT-ADM-102', 1, 'Scheduled 90-Day Service Account Rotation',
    'ADMIN ONLY: Static API keys for legacy CI runners rotate quarterly using dual-active overlap (issue key B, deploy secret update, verify 0 hits on key A for 48 hours, revoke key A). Supabase service_role keys never leave backend Vault secret stores.',
    ARRAY[]::text[], 55),

  -- IT-ADM-103: Admin Postgres DR (RESTRICTED: it_admin only!)
  ('IT-ADM-103', 0, 'RPO / RTO Targets & Failover',
    'ADMIN ONLY: Primary production PostgreSQL targets RPO <= 5 minutes (continuous WAL archiving to multi-region object storage) and RTO <= 30 minutes. Failover is executed via runbook script dr-promote-replica.sh only after confirming primary health-check failure across 3 consecutive monitoring probes.',
    ARRAY['ERR_PG_503'], 60),
  ('IT-ADM-103', 1, 'Quarterly Restore Drills',
    'ADMIN ONLY: SRE executes an isolated PITR (Point-in-Time Recovery) restore drill on the first Tuesday of each quarter into staging-dr-sandbox, verifies pgvector index integrity, records total elapsed time, and posts checksum verification to #sre-audits.',
    ARRAY[]::text[], 51)
) AS v(doc_code, chunk_index, section, content, error_codes, token_count)
JOIN documents d ON d.domain_id = 'enterprise_it' AND d.doc_code = v.doc_code
ON CONFLICT (document_id, chunk_index) DO NOTHING;

-- 6. Mock IT Tickets (10 tickets across priorities, statuses, and error codes)
INSERT INTO tickets (ticket_number, domain_id, requester_name, requester_email, category, priority, status, error_code, summary, description, assigned_to, sla_due_at) VALUES
  ('INC-1041', 'enterprise_it', 'Nadia Rahman',   'nadia@northstar.internal',   'network',  'P3', 'in_progress', 'ERR_VPN_403',      'WireGuard rejects login after macOS update',        'CrowdStrike shows green, still getting ERR_VPN_403 on EU-West gateway.', 'Network Ops',       NOW() + INTERVAL '14 hours'),
  ('INC-1042', 'enterprise_it', 'Tariq Hossain',  'tariq@northstar.internal',   'identity', 'P2', 'open',        'ERR_MFA_881',      'Okta Verify locked out after phone replacement',    'Upgraded phone yesterday; old device wiped. Fully blocked from SSO.',   'Identity Team',     NOW() + INTERVAL '5 hours'),
  ('INC-1043', 'enterprise_it', 'Rafi Karim',     'rafi@northstar.internal',    'hardware', 'P2', 'waiting_user','ERR_BITLOCKER_77', 'BitLocker recovery screen after BIOS update',       'ThinkPad X1 prompting 48-digit key; Key ID starts with 9A4F2C10.',      'Endpoint Eng',      NOW() + INTERVAL '6 hours'),
  ('INC-1044', 'enterprise_it', 'Sara Ahmed',     'sara@northstar.internal',    'software', 'P3', 'resolved',    NULL,               'Request Figma Professional license',                'Manager approved via Slack; needed for Q1 design sprint.',              'IT Governance',     NOW() - INTERVAL '4 hours'),
  ('INC-1045', 'enterprise_it', 'Daniel Cho',     'daniel@northstar.internal',  'network',  'P3', 'open',        'ERR_DNS_204',      'Internal staging DNS times out on hotel Wi-Fi',     'VPN connects but *.northstar.internal fails to resolve.',               'Network Ops',       NOW() + INTERVAL '20 hours'),
  ('INC-1046', 'enterprise_it', 'Amina Siddiqui', 'amina@northstar.internal',   'security', 'P1', 'in_progress', 'ERR_IAM_610',      'Possible leaked staging key in private fork',       'Secret scanner flagged commit hash a891e2f; rotating immediately.',     'Platform Security', NOW() + INTERVAL '2 hours'),
  ('INC-1047', 'enterprise_it', 'Kevin Patel',    'kevin@northstar.internal',   'hardware', 'P4', 'open',        NULL,               'USB-C dock intermittently disconnects monitor',     'Second screen flickers twice per hour on dual-4K dock.',                'IT Service Desk',   NOW() + INTERVAL '60 hours'),
  ('INC-1048', 'enterprise_it', 'Lina Morales',   'lina@northstar.internal',    'identity', 'P3', 'resolved',    'ERR_SSO_112',      'SAML login failed after dual-boot Linux test',      'Fixed by syncing system clock via NTP (was off by 6 minutes).',         'IT Service Desk',   NOW() - INTERVAL '12 hours'),
  ('INC-1049', 'enterprise_it', 'Omar Farooq',    'omar@northstar.internal',    'hardware', 'P2', 'in_progress', NULL,               'Loaner laptop needed — laptop stolen in transit',   'Police report filed; SOC remotely locked asset NS-MBP-2291.',           'Endpoint Eng',      NOW() + INTERVAL '3 hours'),
  ('INC-1050', 'enterprise_it', 'Hannah Kim',     'hannah@northstar.internal',  'network',  'P2', 'open',        'ERR_CERT_519',     'Certificate expired after 50-day parental leave',   'ns-cert-renew failed; needs fresh MDM enrollment token.',               'Network Ops',       NOW() + INTERVAL '7 hours')
ON CONFLICT (ticket_number) DO NOTHING;

-- 7. Semantic Cache Seeds (embeddings populated later by Python ingest script)
INSERT INTO semantic_cache (domain_id, access_level, question, answer, citations) VALUES
  ('enterprise_it', 'public',
    'How long does it take IT to respond to a P2 ticket?',
    'A P2 (High Impact) ticket has a 1-hour first-response SLA and an 8-hour resolution target, handled by Tier-2 Systems Team.',
    '[{"doc_code":"sla_policies","section":"P2"}]'::jsonb),
  ('enterprise_it', 'public',
    'Can I replace my 3-year-old work laptop?',
    'Yes—standard laptops qualify for refresh every 36 months (or earlier if battery health drops below 75%). Engineering can choose MacBook Pro 14/16 (32GB+ RAM) or ThinkPad X1/P-series with Ubuntu 24.04 LTS.',
    '[{"doc_code":"IT-POL-004","section":"Laptop Refresh Eligibility"}]'::jsonb),
  ('enterprise_it', 'public',
    'What happens if I fail a phishing test email?',
    'You receive a short refresher training module—there is no disciplinary action on a first occurrence.',
    '[{"doc_code":"IT-POL-006","section":"Recognizing & Reporting Phishing"}]'::jsonb)
ON CONFLICT DO NOTHING;