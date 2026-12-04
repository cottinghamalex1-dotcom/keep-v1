# Recipient viewing and physical card access

Every finished Keep retains its existing permanent NFC credential. The admin
fulfillment workspace programs that credential onto the card; it is not a
customer-facing sharing URL.

- **Physical card:** `/recipient?keep=<card credential>` is exchanged on the
  server for a unique, signed `/recipient?view=<grant>` URL. A no-store,
  no-referrer redirect removes the card credential from the normal recipient
  address bar and navigation history. Existing cards need no reprogramming.
- **Remote sharing:** a signed-in Keep owner deliberately chooses **10-min
  link**. The publication service checks ownership before minting a new grant.
  Its fixed 600-second lifetime starts at creation, not after the first click.
- **Recipients:** the public resolver validates signature and deadline on every
  request, only reads a ready published Keep, and signs private media for no
  longer than the remaining window (with a safety margin). Refresh, back/focus,
  media recovery and switching experience modes cannot extend the deadline.
  The browser removes the experience when time runs out.
- **Creator previews:** use `/recipient?owner=<Keep ID>`, independently
  authenticated; no card credential in these links and no first-open event.
- **Collaboration:** reusable contribution invitations still show progress, but
  do not provide permanent playback access. The **Share with contributors**
  flow creates a contributor-scoped expiring link and retains their private
  four-mode experience, physical card preview and details. Contributor views
  do not trigger the recipient first-open or thank-you flows.
- **Operations:** `keep-publish` signs and validates grants with the optional
  server-only `KEEP_VIEWING_SIGNING_SECRET`, or the existing service role
  secret if absent. No schema changes or new client secrets are required.
  Rotation invalidates currently issued grants (not the permanent card).
  The older card-service and quality-preview endpoints defer to the same gate.

## Important limits
Ordinary static NFC tags store a URL; a browser cannot prove a physical tap
rather than a paste of the original card credential. Previously copied raw
card URLs are therefore still reusable. Do not send or distribute these URLs.
Revoking them would require rotating the corresponding credentials and
reprogramming those physical cards. Cryptographically authenticated dynamic
NFC tags would be required to prove a new physical tap. Screen recording,
downloads already made, cached media, and previously issued longer-lived signed
storage URLs cannot be retroactively erased by this feature.
