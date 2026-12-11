# Cognify Social Experience and Modular Profiles

Start from Unified Foundation commit `7e17708a7928b9bc94defc88aa9b78a11b90c06e`. The social branch is `integration/social-consolidation`. Open `/?view=profiles` or navigate using **Profiles**, choose a starter, and select **Customize this starter**. On a phone, tap **Browse profiles** to reveal the starters and profile discovery.

## Editing and sharing

- Edit the display name, description, avatar and banner under **Profile**. **Appearance** has palettes, an image backdrop, type styles, columns or a single column, and spacing.
- Under **Widgets**, use the type picker to add an item. Use **Move earlier**, **Move later**, **Duplicate**, and **Remove** to organize the profile. Each widget has editable content, width, optional background, border and visibility.
- Use **Apply and save on this device** to keep changes in the current browser for the signed-in account or guest session. **Undo last edit** retains a bounded history during the current session. **Visitor preview** uses the public visibility projection while editing locally.
- Sign in to a staging account to test **Sharing → Publish**. That uploads a copy to the preview deployment. The owner endpoint can restore or delete that copy. Shared links use `?profile=<account-id>`. Feed authors and published Commons entries link to the same public profile view. Public reads omit private widgets. A private profile remains unavailable to others. Changing local visibility does not update an already published copy. Choose **Unpublish** to withdraw it.
- Guestbook opens the existing Commons guestbook. Commons navigation uses the existing visitor route. Spark opens on the owner’s home Commons. Activity uses the existing feed. Featured creations can link out. The Workshop starter links to the editable Garden collection.

Starters use a single profile data model. The Curiosity Engine uses a space photograph, amber accents and an opt-in listening station. The Aquarium uses underwater photography and an aquatic palette. The Creator’s Workshop uses warm colors, the Garden collection and a progress log. Minimalist keeps the layout light and compact. Example photos are served locally under `public/profile-art/`. Sources are listed below.

## Representation and data boundaries

`public/src/profiles/model.mjs` defines the versioned profile projection. Each widget has a stable ID, kind, content, ordered placement, width, surface, border and visibility. The social renderer chooses a presentation based on kind. Reusing the same IDs, content and permissions in a future Commons presentation would allow, for example, a `guestbook` card and an interactive book to delegate to the same Cognify guestbook. The current Commons controls remain in the legacy system. There is no arbitrary script or HTML field. YouTube and Spotify URLs are transformed to approved embed origins and only load after a click.

The hosted handler uses Netlify Identity for owner-only reads, writes and deletion. Client-supplied IDs never authorize writes. Public response shaping removes private widgets. Netlify Blobs storage is **deploy-scoped** to avoid mixing staging profile data into the existing production data. Local drafts survive refresh. Hosted copies are tied to the specific deploy and may need republishing after redeployment. Profile picture and background editing uses HTTPS image URLs. Remote images and opt-in media can contact their own hosts.

Poll choices are kept in the individual visitor’s browser. Shared voting and results, a friendship graph, photo uploads, and graphical widget equivalents have no implementation in this pass. The editor uses accessible buttons and half/full widths with ordered reflow. It has no pixel-precise positioning. Native asset publishing is outside this release.

## Verification and recovery

- `node --test tests/*.test.mjs`
- `COGNIFY_PROFILES=1 node tests/phase8-browser.mjs public`
- `PHASE8_MODE=enabled node tests/phase8-browser.mjs public`
- `COGNIFY_UNIFIED=1 node tests/phase8-browser.mjs public`

The profile browser harness captures screenshots through Chromium in a fresh local profile and verifies a phone-sized viewport with touch emulation. Tests exercise the real profile access logic with a two-account fixture and in-memory store. Hosted Netlify authentication and storage require verification using authorized staging accounts. On physical phones, test browsing and opening the editor with a tap. Use Unified Foundation `7e17708` as the recovery checkpoint. The production deployment and independent research environments remain separate.

## Image sources

Preview thumbnails are from Unsplash under the [Unsplash License](https://unsplash.com/license).

- Orbit photograph. https://images.unsplash.com/photo-1446776811953-b23d57bd21aa
- Underwater photograph. https://images.unsplash.com/photo-1546026423-cc4642628d2b
- Workshop photograph. https://images.unsplash.com/photo-1503387762-592deb58ef4e
