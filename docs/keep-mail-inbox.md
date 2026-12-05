# Admin email inbox

This feature mirrors new incoming mail for support@mykeepcard.com. It does not replace the existing mailbox, website support-ticket flow, or transactional outbox. It does not replay historical messages.

## Enable receiving safely
1. The existing Resend Inbox is support@mykeepcard.com; the root MX already routes to Resend Forge. Keep its present delivery intact; no DNS or forwarding changes are needed.
2. In Resend, create an **inbox.email.received** webhook to https://lwkzhpwugtosbidxvdcr.supabase.co/functions/v1/keep-inbox. Do not subscribe to both inbound event types to avoid redundant calls. Store its signing secret in KEEP_INBOUND_WEBHOOK_SECRET in Supabase Edge Function Secrets. Use a separate Resend API credential authorized for Inbox reads and thread replies in KEEP_INBOUND_RESEND_API_KEY. Do not repurpose the sending-only key or commit either secret. Set KEEP_INBOUND_RECIPIENT to support@mykeepcard.com.
3. The webhook verifies the Inbox ID against the exact address and reads the native thread email. Admin replies use Resend's thread reply endpoint and appear in the original Inbox conversation; ambiguous multiple Reply-To addresses require manual handling in the original mailbox. No automatic reply is sent.
4. With permission, test external delivery with a harmless message and quote attachment. Confirm both Resend and Admin delivery, correct sender/reply target, unread badge and attachment availability. Test a manual reply to a controlled address only, and confirm receipt. Check that another authenticated customer cannot access inbox rows or attachments.
5. If routing fails, pause the webhook while troubleshooting. Do not change existing MX records. The original mailbox remains the source of truth.

## Security and limitations
- Webhook checks the signed raw payload and timestamp, then retrieves authoritative content from Resend. Only the configured native inbox or envelope recipient is accepted; provider ID deduplicates retried events.
- RLS limits reading and status changes to the existing confirmed admin allowlist. No other authenticated user can read, create, or edit mail content. Reply requests use an authenticated admin check plus unique request IDs; uncertain send results require manual reconciliation.
- Received email is rendered as plain text (HTML approximation if no text part); there is no remote content loading. Attachments up to 20 MB each are copied to private storage from Resend's documented CDN and served only through short-lived administrator-authorized download links. Larger or unsuccessfully copied attachments (including any that the native Inbox API does not make downloadable through the receiving attachment endpoint) remain marked as original-mailbox-only, so they aren't silently lost. Attachments are not malware-scanned.
- Read/archive/category changes apply only in Admin, not to the existing mailbox; old messages and replies sent outside Admin aren't imported. No automated external notification, no auto-replies. Unread badge refreshes while dashboard is visible.
- Reply status "sent" means accepted by the provider, not guaranteed delivered; "unknown"/"sending" must be checked in the sending provider before sending again. Native replies remain threaded in Resend.
- Storing email messages involves private business and customer data; limit Admin access and use the existing mailbox's retention controls. A separate retention policy for the mirrored data can be established as part of operational rollout.
