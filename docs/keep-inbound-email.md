# Incoming Keep support email

The existing signed Resend native Inbox webhook routes incoming support@mykeepcard.com email both to Admin → Inbox (full email and attachments) and Admin → Support (conversation copy).

- Endpoint: https://lwkzhpwugtosbidxvdcr.supabase.co/functions/v1/keep-inbox
- Event: inbox.email.received (the handler also accepts email.received).
- Reuses KEEP_INBOUND_WEBHOOK_SECRET, KEEP_INBOUND_RESEND_API_KEY, KEEP_INBOUND_RECIPIENT, KEEP_SUPPORT_EMAIL and the existing notification configuration. No second webhook or new credential is required. Keep secrets server-only.
- The earlier standalone keep-email-inbound deployment is not configured or used.

The authenticated endpoint verifies the native mailbox identity before retrieving the message. It stores inert text and attachment metadata and calls a service-only idempotent database RPC. Existing cases are matched by exact contact email plus unique Support reference, or an already linked native provider thread. Direct messages without a unique match create private staff-only email inquiries. The native Inbox API may not provide sender authentication; such messages appear in Admin with an unverified-sender label and are not returned to customer-facing thread reads. Guest browser histories stop at email handoff, preventing someone who supplied another person's address from reading later replies. Staff continue to reply via the branded support outbox to the established contact address. Support copies include attachment names; the full message and available attachments are accessible from Admin → Inbox.

Incoming messages do not trigger automatic email acknowledgments or alerts back to the same mailbox. Provider retries are deduplicated by provider ID or RFC message ID. Internal support and notification messages, and mailer-daemon and postmaster senders, are not imported into Support. No historical bulk import.

Activation test: a real acknowledgement was sent to the project owner and a Gmail reply was imported into the same ticket with exactly one inbound record and Support message. Database rollback tests covered reference matching, retries, native threading, direct inquiries, mismatched senders, and guest/owner message visibility. The native Inbox's existing ingestion and reply paths are preserved.
