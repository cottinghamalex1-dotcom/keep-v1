# Recipient vault release gates

Scope: Keep launch-testing sandbox only; no production changes or real recipient data.

## Reproduced (clock-accelerated route integration, 12-minute synthetic manifest)

The card-origin v3 and vault-open v1 grants both expire at 600 seconds. The recipient route unmounts the film at expiration. At 09:55 it is mounted; at 10:05 it is not; the 12-minute ending is unreachable. Storage's signature window is at most 597 seconds at issuance. The ordinary guest v1 control correctly expires at 10:00. See `src/test/keep-vault-long-film-regression.test.tsx`. These are synthetic route tests with a mocked media player, not physical NFC or real-duration playback results. This behavior predates the vault for card viewing.

Do not publish vault until both private paths can complete long playback while guest sharing still expires at ten minutes. Do not simply extend all bearer grants or remove the expiry timer: that would compromise the guest-link privacy guarantee. Investigate a separate private, browser-bound card viewing session (no permanent credential in the address bar, proof required for private media resolution/refresh), plus account-authorized vault playback. Keep grant signing, share TTL, authorization, publication revocation, and invited-recipient controls separate. Verify a copied URL cannot gain private playback/claim rights. Preserve creator preview, thank-you, recipient edit-protection, telemetry and all alternate modes. Test withholding/expiry/revocation of a private session and any media renewal; do not restart narration or captions from zero during an uninterrupted watch.

## First account recovery

Actual signup confirmation email is still untested. Original save intent is deliberately tab-local, and the browser proof is short-lived. Opening mail in a different browser/tab or after expiry must not silently save a gift or require a second registration. Confirm sandbox-specific redirect allowlist and verify actual account confirmation on phone. Sign in as the verified account; retap card on that browser and explicitly save. Preserve safe failure for wrong account, expired proof, normal shares, and copied card-origin viewing URLs. Suggested UI copy: “After confirming your email, return here to sign in. If this Keep is no longer ready to save, tap your card again. You won’t need to create another account.”

## Acceptance before live

- 12-minute fictional Family film, two synthetic voices, actual supported captions and mixed photo/video media; short control.
- Physical card-origin flow and signed-in vault reopen; observe 09:55, 10:05 and actual ending, including audio, captions, and completion actions. Real iPhone/Android and physical card tests are separate from accelerated route regression.
- Guest link expires at 10:00 even when film is longer; cannot reopen or save. Existing saved item remains; fresh authenticated open succeeds.
- Account verification in another browser/tab, and after the original claim expires: recipient signs in, retaps, gets same gift, explicitly saves; no duplicate registration.
- No exposure of permanent NFC token via network links or share UI, and no new data, charge, provider or production deployment.

## Candidate implementation (Dec. 27 sandbox only)

A separate read-only sandbox edge endpoint signs a browser-bound card playback cookie, with duration-derived bounded lifetime (at least 20 minutes, up to 4h15m for the existing two-hour manifest limit). Public v1/v2/v3 grants still expire at 600 seconds. A card link copied without the cookie falls back only to the ordinary short grant; it has no Save action. A private card session can request a fresh short action grant and proof cookie on an explicit save/protection flow, but does not disclose its longer private proof. The private vault opens via account-authorized Keep ID lookup, with a verified account and membership check; no transferable long link. Switching/signing out of the account clears playback on focus/storage event. Existing signed storage URLs remain bounded to the private window; approval for production should include review of the wider (still temporary) underlying media URL lifetime and revocation requirements. Existing guest sharing and base edge remain untouched.

New account recovery instructions explicitly say confirm email, sign in, then retap if the save window was lost; the account form initially offers sign-in rather than demanding another registration. Actual confirmation-email redirect remains a device/email-provider test; do not claim it passed from synthetic accounts.

Unit tests and API testing do not establish actual physical NFC, Safari autoplay, or real-duration uninterrupted recipient playback. Test those prior to live.
