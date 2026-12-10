# Cognify Unified Foundation

The Unified Foundation is an opt-in extension to Cognify's existing Commons. Open `/?unified=1&garden=1` on a Netlify Deploy Preview, or serve `public/` at localhost and use the same path. Add `&quality=economy` for lower rendering resolution and simplified patterns.

Garden Commons includes an editable cottage, slatted chair, desk, garden tree, planter, sculpture and marker lamp. **Custom Craft → Create object** opens the native construction editor. Select a garden object to open its existing blueprint. The native workspace supports painting, placing, moving, rotating, duplicating, undoing and recovering prior revisions.

Native drafts save per account in the current browser. Legacy publishing continues to publish legacy objects. The native workspace uses a 4,096-leaf limit per asset and a 24,000-leaf scene budget. The Garden sample uses 7,946 leaves. There is no separate hosted native store.

The candidate is prepared from research checkpoint `c6f573e` on top of GitHub main `720cd7c`. Production code lives in `public/` and `netlify/functions/`. The Garden assets, compiler, editor worker and renderer are included. HTTPS or localhost is needed for browser cryptography. Three.js is loaded from the existing version-pinned jsDelivr script. Legacy online actions require the configured Netlify site, Identity and Blobs. Optional legacy Spark integrations still use the user's chosen provider.

Run the checks with Node 24 and Chromium:

```sh
node --test tests/*.test.mjs
PHASE8_MODE=enabled node tests/phase8-browser.mjs public
COGNIFY_UNIFIED=1 node tests/phase8-browser.mjs public
COGNIFY_GARDEN=1 node tests/phase8-browser.mjs public
```

The browser harness accepts a local Three.js 0.147.0 file through `COGNIFY_THREE`, or downloads it from the pinned CDN. Its users and publishing data are synthetic and live only in the test process.

To test a Netlify Deploy Preview, open the default app and sign in only with a disposable account on independently configured preview Identity and storage. Open the Garden URL, create and save a block, refresh, and check a fresh browser profile starts with the original Garden. The normal route remains the legacy app. Use the existing main deployment for recovery while this draft is under review.
