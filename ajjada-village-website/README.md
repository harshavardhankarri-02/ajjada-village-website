# AJJADA VILLAGE community website

A bilingual Telugu + English community portal for Ajjada Village, Parvathipuram Manyam district, Andhra Pradesh.

## Included
- Responsive homepage with village news, upcoming events, development, education/jobs and gallery sections
- Telugu/English language toggle
- Public Telugu/English local-leader directory with admin-managed profiles, optional photos and permission-based public contact details
- Public text + optional photo/video submission; every submission stays pending until admin review
- Admin login and dashboard to preview, approve/publish or reject submissions
- Approved photos/videos move into the public festival gallery
- Admins can publish news, events, development, education/jobs, history and announcements directly, with an optional photo/video that is also added to the public gallery
- Education and job alerts, scholarships and opportunities can be submitted or published by admins
- Google sign-in restricted to verified Gmail accounts for private complaints and tracking
- Complaint categories, evidence uploads, admin review/status workflow, rejection reasons and progress history
- Public complaint totals, category counts and admin-approved privacy-safe progress notes
- Private villager-help, urgent infrastructure, development suggestion, volunteer and community assistance requests
- Role-protected complaint and help-request management with category/status/date filters
- Emergency warning and official India emergency number 112
- Firestore and Cloud Storage security rules

## 1. Create a Firebase project
1. Open https://console.firebase.google.com/ and create a project named `Ajjada Village`.
2. Add a Web App in Project Overview > Add app > Web.
3. Copy the Firebase web app configuration into `firebase-config.js`, replacing each `PASTE_...` placeholder.
4. Do not put service-account private keys in this website.

## 2. Enable Firebase services
1. Authentication > Get started > enable **Email/Password** for the administrator dashboard and **Google** for residents.
2. Authentication > Settings > Authorized domains: add the website's production domain and any local development domain.
3. Firestore Database > Create database (production mode).
4. Firestore > Rules: publish the included `firestore.rules`; deploy the composite indexes from `firestore.indexes.json`.
5. Build > Storage > Get started. Create the default bucket.
6. Storage > Rules: publish the included `storage.rules`.
7. (Recommended) Configure Firebase App Check for the web app with reCAPTCHA v3 and replace `appCheckSiteKey` in `firebase-config.js` with the site key.

**Billing note:** Cloud Functions deployment and new default Cloud Storage buckets require the Blaze (pay-as-you-go) plan. Function invocations, storage and bandwidth can incur charges. Check Firebase pricing and set budget alerts before launch. See https://firebase.google.com/docs/storage/web/start

## 3. Create your administrator account and role
1. Firebase Console > Authentication > Users > Add user.
2. Create your admin email and a strong password. Keep them private.
3. Copy that user's UID.
4. Firestore > Data: create collection `admins`.
5. Create a document with the document ID exactly equal to the admin UID.
6. Add field `enabled` with type Boolean and value `true`.
7. Add field `role` with type String and value `admin`.

Only an authenticated account with `enabled: true` and `role: "admin"` can view private records, review complaints, contact complainants or publish updates. Never grant this role to public users. If the dashboard says the account is not an administrator, use the displayed UID as the `admins` document ID, add these fields, then sign out and back in. The website intentionally cannot grant admin roles to itself.

### Manage the local leader directory
1. Sign in through **Admin** with an enabled administrator account.
2. In **Local leader directory**, enter the leader’s name and role in English; Telugu names, role, and introduction are optional.
3. Add a profile photo if the leader has agreed to its public use. Images must be JPG, PNG, WEBP or GIF and no larger than 10 MB.
4. Enter a contact detail only if the leader has explicitly agreed to share it. Leave **Show these contact details publicly** unchecked to keep it out of the public profile.
5. Save as **Hidden (draft)** to keep the profile private, or select **Published** after reviewing it. Existing profiles can be edited, published, or hidden without deleting their history.

Only the existing administrator role can manage these records; there is no separate leader sign-in. Public visitors can read published profile fields only. Draft profiles and their photos remain restricted to admins.

## 4. Run locally
The Firebase modules need a web server; do not open `index.html` directly as a file.

### VS Code
1. Open this folder in VS Code.
2. Install the Live Server extension.
3. Right-click `index.html` > Open with Live Server.

### Python
Run this from the project folder:
```bash
python -m http.server 8000
```
Open http://localhost:8000

For a localhost-only UI demo without Google sign-in, open `http://localhost:8000/?demo=1` (or `http://127.0.0.1:8000/?demo=1`). This is only a public-form preview; it does not grant admin access. Demo sign-in is skipped, complaint IDs work only until the page reloads, file uploads are disabled, and complaint/help submissions are never written to Firebase or sent to administrators. Use sample data only. This mode is disabled on every non-localhost domain.

## 5. Publish online with Firebase Hosting
1. Install Node.js 22 or newer: https://nodejs.org/
2. Install Firebase CLI:
```bash
npm install -g firebase-tools
```
3. Sign in:
```bash
firebase login
```
4. Select the Firebase project:
```bash
firebase use --add
```
5. Install the Cloud Function dependencies:
```bash
cd functions
npm install
cd ..
```

To activate the leader directory on the existing project without deploying Hosting or Cloud Functions, deploy only its required rules:
```bash
firebase deploy --only firestore:rules,storage --project ajjada-village
```

6. Deploy the site, security rules, indexes, Storage rules and the complaint-statistics Cloud Function:
```bash
firebase deploy --only firestore:rules,firestore:indexes,storage,functions,hosting
```
Firebase CLI prints your hosted URL. `firebase.json` already configures Hosting and the included security rules.
If the project previously deployed `sendWhatsAppCode` or `verifyWhatsAppCode`, remove those obsolete functions and their `TWILIO_*` / `OTP_RATE_LIMIT_SECRET` values from Firebase Secret Manager after deployment.

## 6. How photo/video moderation works
- A resident submits text and optionally one photo/video.
- Images accepted: JPG, PNG, WEBP, GIF up to 10 MB.
- Videos accepted: MP4, WEBM, MOV/QuickTime up to 50 MB.
- The file is uploaded to the private `pending-media` area and is not publicly readable.
- Admin signs in, previews the file, and approves or rejects it.
- On approval, the site copies the file to the public `gallery` area and creates a gallery entry.
- On rejection, the pending file is deleted.
- The public Festival Photos & Videos section displays only approved media.

## 7. Complaint and community-help system

### Privacy and verification
- Residents sign in with Firebase Google Authentication. Complaint/help access requires a Google provider, a verified `@gmail.com` email claim and ownership matching the record's private `ownerEmail`.
- The reporter may choose anonymous reporting; their name is then omitted, but their verified Gmail remains private to admins for follow-up.
- Complaint IDs use the form `AJJ-` plus the generated complaint document ID. Save the ID and sign in using the same Gmail account to track it.
- Complaints and community-help requests are private by default. Names, email addresses, exact locations, evidence and rejection reasons are never included in the public dashboard.
- Complaint evidence is admin-only. Public progress notes and resolution photos appear only when an admin explicitly selects public sharing. Inspect photos for faces, personal details and location metadata before publishing.
- “Forwarded to concerned department” is an admin-recorded status only. The site does not submit complaints to government departments or claim an official filing.
- Verified Gmail submissions share a one-per-minute rate limit across complaints and help requests.

### Firestore data structure
- `complaints/{autoId}`: private reporter name/anonymous flag, verified `ownerEmail`, category, title, description, landmark, private evidence path, status, reporting/creation/update timestamps and (when rejected) a private rejection reason.
- `complaints/{autoId}/updates/{autoId}`: private status/progress history; readable by the admin and the complainant authenticated with the matching Gmail account.
- `communityRequests/{autoId}`: private help, urgent infrastructure, suggestion, volunteer and assistance requests; visible only to the matching verified Gmail and admins.
- `userSubmissionLimits/{uid}`: server-timestamp cooldown used by Firestore rules to limit a verified account to one complaint/help submission per minute.
- `publicComplaintStats/overview`: aggregate totals and category counts, maintained by the Cloud Function; public read-only.
- `publicComplaintUpdates/{autoId}`: admin-approved progress note containing only category, status, note, optional public photo path and timestamp. It intentionally has no reporter identity, mobile, complaint ID or exact location.
- `processedComplaintEvents/{eventId}`: private Cloud Function idempotency markers; do not edit manually.
- `leaders/{leaderId}`: admin-managed profile with English/Telugu names, roles and introductions, optional consented public contact, photo path, status (`draft` or `published`) and timestamps. Contact details are stored as an empty string unless the admin explicitly enables public display.
- `admins/{uid}`: administrator access record with `enabled: true` and `role: "admin"`.

Leader profile images are stored at `leader-photos/{leaderId}/{fileName}`. Storage rules allow public reads only when the matching Firestore profile is published and points to that exact image; only admins can upload or delete these files.

### Complaint statuses
`submitted` → `under_review` → `verified` → `forwarded_to_department` → `action_in_progress` → `resolved`. Admins may instead set `rejected` and must record a reason visible only to that complainant.

The help/suggestions form offers separate actions for villager help, urgent (non-emergency) infrastructure issues, development suggestions, volunteering, blood donation and community assistance. Those requests are private and are never listed publicly.

## 8. One-time cleanup of legacy phone-based records

The migration intentionally deletes old private complaints/help requests that contain `mobileNumber` or have no `ownerEmail`, including their nested complaint history and private evidence. It preserves current Gmail-owned records, public progress updates and photos, and the public aggregate statistics document. Back up the Firebase project before applying this irreversible cleanup.

1. Install the Google Cloud CLI and sign in for Application Default Credentials:
   ```bash
   gcloud auth application-default login
   ```
2. Ensure that account has Firestore read/write access and Storage Object Admin access for this project.
3. From the `functions` folder, run a dry run with the exact Firebase project ID and Storage bucket name:
   ```bash
   node scripts/cleanup-legacy-phone-data.js --project PROJECT_ID --bucket BUCKET_NAME
   ```
4. Review the counts. To permanently apply the cleanup, run the same command with `--apply`:
   ```bash
   node scripts/cleanup-legacy-phone-data.js --project PROJECT_ID --bucket BUCKET_NAME --apply
   ```

The script does not delete Firebase Authentication accounts, to avoid accidentally removing an administrator or a linked identity. Review and remove any obsolete phone-only accounts separately in Firebase Console > Authentication > Users if required. Public stats may be adjusted by the deployed complaint-statistics trigger as legacy records are deleted.

## 9. Emergency information

The website is not an emergency-response service and is not monitored for emergencies. For an immediate emergency in India, call **112** or visit the [official Emergency Response Support System](https://112.gov.in/).

## Important launch checklist
- Firebase Storage currently requires the Blaze billing plan for new buckets; check pricing and budget before enabling media uploads.
- Cloud Functions deployment requires the Blaze plan. Cloud Functions and Cloud Storage can incur charges. Set budgets/alerts and review current Firebase pricing before launch.
- Enable Google as a Firebase Authentication provider, configure authorized domains, and test with a verified Gmail account before sharing widely.
- Configure Firebase App Check for the web app before public launch.
- The current form accepts one file per submission. Avoid very long videos; compress videos before upload.
- Ask permission before publishing identifiable people, children, private ceremonies, phone numbers or personal details. Never place private contact details or home addresses in a public progress note.
- Publish only verified information. Do not post unverified allegations or private disputes.
- If Firestore displays an index-creation link, open it and create the suggested composite index.
- The district is set to Parvathipuram Manyam; the mandal was not provided and is not guessed.
