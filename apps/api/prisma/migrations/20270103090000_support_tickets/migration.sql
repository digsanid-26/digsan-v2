-- TJ-12 eskalasi tiket: pertanyaan publik yang ingin ditangani manusia.
-- Kontak hanya tersimpan dengan persetujuan (consent_at/consent_text bukti).
CREATE TABLE "support_tickets" (
    "id" TEXT NOT NULL,
    "qa_log_id" TEXT,
    "question" TEXT NOT NULL,
    "contact" TEXT,
    "consent_at" TIMESTAMP(3),
    "consent_text" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "admin_note" TEXT,
    "resolved_at" TIMESTAMP(3),
    "resolved_by" TEXT,
    "ip_hash" TEXT,
    "notify_state" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "support_tickets_status_created_at_idx" ON "support_tickets"("status", "created_at");
CREATE INDEX "support_tickets_ip_hash_created_at_idx" ON "support_tickets"("ip_hash", "created_at");

ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_qa_log_id_fkey" FOREIGN KEY ("qa_log_id") REFERENCES "ai_qa_logs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
