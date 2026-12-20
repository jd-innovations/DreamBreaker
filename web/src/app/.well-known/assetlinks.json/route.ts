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
//   - Google Play signing keys. Play re-signs every store install with
//     Google's own key; Play Console → Deep links lists the fingerprints it
//     expects here. Without them, store installs fall back to the browser.
//
// These are certificate fingerprints, not secrets.

const PACKAGE_NAME = 'app.pickleballapp';

const SHA256_CERT_FINGERPRINTS = [
  // EAS upload keystore
  '4A:40:CE:D7:BB:3D:F7:FE:EB:48:3D:23:AF:FD:06:C3:B7:58:7D:87:9D:A6:A3:B0:81:33:7B:17:98:AB:B1:7D',
  // Google Play signing (copied 2026-12-20 from Play Console → Deep links → pickleballapp.app,
  // the JSON Google expects; covers Play App Signing and Play's other signing keys)
  'AD:8C:69:77:1F:22:E5:39:75:92:12:AD:FB:F6:F1:7E:34:E2:7C:EA:B8:8A:0F:49:C5:17:5C:5B:EE:1A:B7:B5',
  '06:9E:34:62:56:EE:49:AD:66:8C:82:93:B7:B5:56:B8:7A:61:B5:08:2F:95:05:BD:6F:85:B2:02:D0:2A:35:0F',
  '80:78:D7:48:21:0F:50:FA:5A:99:FD:DF:73:EA:FA:02:D8:ED:BA:74:4F:93:6D:64:FD:BA:AF:8B:19:21:44:BA',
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
