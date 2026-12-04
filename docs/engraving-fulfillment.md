# Keep engraving fulfillment (xTool M2 10W)

Admin → Orders → **Test your engraver** → **Prepare Basic test SVG** → **Download Basic test SVG** works without a paid customer order. The test exports the production Basic design and its file name starts with `keep-TEST-ONLY-basic-v4`. It never approves or marks an order.

Admin → Keeps → find a published Keep → **Download engraving SVG** → review the saved card and **Download Signature test SVG** (or Basic test SVG). This authenticated read-only practice workflow uses the same SVG renderer as production and the saved card's preview variant (including legacy personalized Keeps); the filename is marked TEST-ONLY with the Keep and revision. It does not create a paid order or touch fulfillment. Drafts are not exportable.

For production: find the verified paid order, select **View engraving artwork**, inspect the preview and quantities, and download the corresponding Basic or Signature SVG. The dashboard reads the current _published_ Keep linked to the paid purchase, never the draft or manually entered legacy engraving note. The download rechecks the admin session, purchase status, fulfillment entitlements, and published revision. If anything changes, reload and review before downloading. The revision in the filename helps match the physical job. Existing artwork approval and fulfillment checkboxes remain separate; the download never starts a laser.

## Export characteristics

- Nominal ID-1 card canvas: 85.60 × 53.98 mm. Confirm the actual production card dimensions.
- Black filled vectors only: no black-card rectangle, texture, cut outline, external images, live fonts, or embedded messages. Keep's existing wordmark and 400-weight Playfair Display lettering are outlined. Basic files include the top-centered brand, centered “Some things are worth keeping.” tagline, and bottom-centered permanent tap mark; no personalized text; Signature honors saved ordered footer fields and optional opening line. No closing line is engraved.
- Basic v4 is measured against the approved December 4 product reference: wordmark width 17% (14.55 mm) centered at 16.5% of card height; outlined tagline width 56.3% (48.19 mm) centered at 49.6%; tap mark canvas width 4.8% (visible circle about 4.0 mm) centered at 84.1%. Preserve the official glyph proportions; the reference is a slightly perspective-distorted product image, not a physical dimensioned drawing.
- The admin preview uses exactly the exported paths in ivory against a black preview background. Basic app card previews use the same normalized layout.
- For long dense text, review the small-letter warning. Unsupported glyphs are rejected instead of replaced or silently dropped.
- Each style has its own file and verified quantity. The admin preview displays the physical artwork bounds and offset from the card's upper-left corner because some engraving software imports object bounds rather than the SVG canvas. Do **not** resize the cropped artwork to the full card size.
- This v1 export generates the latest published artwork on demand; it does not persist an immutable approved artwork snapshot in the database. Review any republished design and keep the downloaded revision with your fulfillment job. Do not silently re-engrave a changed design.

## Thursday commissioning checklist

1. Verify supplier confirms laser-safe coating, exact card size and NFC chip/antenna keep-out area. Do not engrave on an electronics keep-out region. If unknown, practice on a supplier-approved non-NFC blank first.
2. Follow the M2 installation and safety guide (enclosure, ventilation, stable workspace; keep children away).
3. Download the test file on a computer, open it in xTool Studio, check vector dimensions and artwork offset, position a blank using the camera or stable jig. Set all artwork to **fill engrave**, never cut/score. Confirm the selected 10W diode and approved material settings. Frame before starting; remain present.
4. Compare the actual etched logo, small text, optional italic dedication and tap mark to the preview. Check contrast and finish, verify NFC before and after engraving, and validate the card tap with iPhone and Android. Repeat on production-equivalent cards.
5. Test Basic fixed tagline, Signature opening on/off, long names/fields, accents and matching additional cards. Confirm no private film or shipping data is engraved.
6. Keep the 3W infrared module deferred until actual diode tests demonstrate a need.
