const { initializeApp } = require("firebase-admin/app");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { setGlobalOptions } = require("firebase-functions/v2");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");

initializeApp();
setGlobalOptions({ region: "asia-south1" });

const db = getFirestore();
const categories = [
  "road_transport", "drinking_water", "drainage_sanitation",
  "electricity_lighting", "schemes_pensions", "ration_shop",
  "school_education", "health_medical", "agriculture_farmers",
  "public_safety", "other"
];
const verifiedStatuses = new Set([
  "verified", "forwarded_to_department", "action_in_progress", "resolved"
]);

function emptyStats() {
  return {
    total: 0,
    verified: 0,
    resolved: 0,
    pending: 0,
    byCategory: Object.fromEntries(categories.map(category => [category, 0]))
  };
}

function applyComplaint(stats, complaint, amount) {
  if (!complaint || !categories.includes(complaint.category)) return;
  stats.total = Math.max(0, stats.total + amount);
  stats.byCategory[complaint.category] = Math.max(0, (stats.byCategory[complaint.category] || 0) + amount);
  if (complaint.status !== "resolved" && complaint.status !== "rejected") {
    stats.pending = Math.max(0, stats.pending + amount);
  }
  if (verifiedStatuses.has(complaint.status)) {
    stats.verified = Math.max(0, stats.verified + amount);
  }
  if (complaint.status === "resolved") {
    stats.resolved = Math.max(0, stats.resolved + amount);
  }
}

exports.updatePublicComplaintStats = onDocumentWritten("complaints/{complaintId}", async event => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after.exists ? event.data.after.data() : null;
  const eventRef = db.doc(`processedComplaintEvents/${event.id}`);
  const statsRef = db.doc("publicComplaintStats/overview");

  await db.runTransaction(async transaction => {
    const [processed, statsSnapshot] = await transaction.getAll(eventRef, statsRef);
    if (processed.exists) return;

    const stats = { ...emptyStats(), ...(statsSnapshot.exists ? statsSnapshot.data() : {}) };
    stats.byCategory = { ...emptyStats().byCategory, ...(stats.byCategory || {}) };
    applyComplaint(stats, before, -1);
    applyComplaint(stats, after, 1);
    stats.updatedAt = FieldValue.serverTimestamp();

    transaction.set(statsRef, stats);
    transaction.create(eventRef, { processedAt: FieldValue.serverTimestamp() });
  });
});
