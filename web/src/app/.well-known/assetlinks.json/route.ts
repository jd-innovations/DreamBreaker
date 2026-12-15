// Android App Links verification — the Android twin of the
// apple-app-site-association route beside this one. Android fetches
// https://pickleballapp.app/.well-known/assetlinks.json when the app is
// installed and, if the package + signing certificate match, opens claimed
// links (intentFilters in apps/mobile/app.config.js) straight in the app
// instead of showing a chooser.
//
// One fingerprint per signing key that can produce an installed copy:
//   - EAS upload keystore ("Build Credentials lHqlaL6g14", created 2026-12-14):
//     signs the preview/internal APKs installed directly from EAS.
//   - TODO: Google Play App Signing key. Play re-signs every store install with
//     Google's own key, so once the first build is uploaded, copy its SHA-256
//     from Play Console → Test and release → App integrity and add it here.
//     Without it, store installs fall back to the chooser.
//
// These are certificate fingerprints, not secrets.

const PACKAGE_NAME = 'app.pickleballapp';

const SHA256_CERT_FINGERPRINTS = [
  // EAS upload keystore
  '4A:40:CE:D7:BB:3D:F7:FE:EB:48:3D:23:AF:FD:06:C3:B7:58:7D:87:9D:A6:A3:B0:81:33:7B:17:98:AB:B1:7D',
];

export const dynamic = 'force-static';

export function GET() {
  return Response.json(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: PACKAGE_NAME,
          sha256_cert_fingerprints: SHA256_CERT_FINGERPRINTS,
        },
      },
    ],
    {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}
