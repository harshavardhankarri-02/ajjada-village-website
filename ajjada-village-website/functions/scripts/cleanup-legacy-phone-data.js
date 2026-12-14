const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? "" : process.argv[index + 1] || "";
}

function usage() {
  console.error("Usage: node scripts/cleanup-legacy-phone-data.js --project PROJECT_ID --bucket STORAGE_BUCKET [--apply]");
  process.exitCode = 1;
}

function privateStoragePrefix(path) {
  if (typeof path !== "string") return "";
  const parts = path.split("/");
  if (parts[0] === "complaint-evidence" && parts.length >= 4) {
    return `${parts.slice(0, 3).join("/")}/`;
  }
  if (parts[0] === "complaint-private-updates" && parts.length >= 4) {
    return `${parts.slice(0, 3).join("/")}/`;
  }
  return "";
}

async function main() {
  const projectId = optionValue("--project");
  const bucketName = optionValue("--bucket");
  const apply = process.argv.includes("--apply");
  if (!projectId || !bucketName) {
    usage();
    return;
  }

  const app = initializeApp({ projectId, storageBucket: bucketName });
  const db = getFirestore(app);
  const bucket = getStorage(app).bucket(bucketName);
  const [complaints, requests] = await Promise.all([
    db.collection("complaints").get(),
    db.collection("communityRequests").get()
  ]);
  const legacyComplaints = complaints.docs.filter(snapshot => {
    const data = snapshot.data();
    return !data.ownerEmail || Object.prototype.hasOwnProperty.call(data, "mobileNumber");
  });
  const legacyRequests = requests.docs.filter(snapshot => {
    const data = snapshot.data();
    return !data.ownerEmail || Object.prototype.hasOwnProperty.call(data, "mobileNumber");
  });
  const privatePrefixes = new Set();
  let updateCount = 0;

  for (const complaint of legacyComplaints) {
    const data = complaint.data();
    const evidencePrefix = privateStoragePrefix(data.evidencePath);
    if (evidencePrefix) privatePrefixes.add(evidencePrefix);

    const updates = await complaint.ref.collection("updates").get();
    updateCount += updates.size;
    for (const update of updates.docs) {
      const photoPrefix = privateStoragePrefix(update.data().photoPath);
      if (photoPrefix) privatePrefixes.add(photoPrefix);
    }
  }

  const privateObjects = new Map();
  for (const prefix of privatePrefixes) {
    const [files] = await bucket.getFiles({ prefix });
    for (const file of files) privateObjects.set(file.name, file);
  }

  console.log(`Project: ${projectId}`);
  console.log(`Legacy private complaints to delete: ${legacyComplaints.length}`);
  console.log(`Nested complaint updates to delete: ${updateCount}`);
  console.log(`Legacy private help requests to delete: ${legacyRequests.length}`);
  console.log(`Private evidence objects to delete: ${privateObjects.size}`);
  console.log("Public progress updates, their public media, and public complaint statistics will be preserved.");

  if (!apply) {
    console.log("Dry run only. Re-run with --apply to permanently delete these records and private files.");
    return;
  }

  for (const file of privateObjects.values()) {
    await file.delete({ ignoreNotFound: true });
  }
  for (const complaint of legacyComplaints) {
    await db.recursiveDelete(complaint.ref);
  }
  for (const request of legacyRequests) {
    await db.recursiveDelete(request.ref);
  }
  console.log("Legacy private complaint/help records and their private evidence were deleted.");
}

main().catch(error => {
  console.error("Legacy data cleanup failed:", error);
  process.exitCode = 1;
});
