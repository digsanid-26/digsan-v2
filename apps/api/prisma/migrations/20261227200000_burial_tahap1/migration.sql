CREATE TYPE "BurialPlaceKind" AS ENUM ('PUBLIC_CEMETERY', 'FAMILY_GRAVE', 'WAQF_CEMETERY', 'HEROES_CEMETERY', 'COLUMBARIUM', 'SCATTERED', 'OTHER');
CREATE TYPE "BurialPhotoKind" AS ENUM ('GRAVE', 'HEADSTONE', 'SURROUNDING');
CREATE TABLE "burials" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "place_kind" "BurialPlaceKind" NOT NULL DEFAULT 'PUBLIC_CEMETERY',
    "cemetery_name" TEXT,
    "address" TEXT,
    "region" TEXT,
    "block" TEXT,
    "plot_row" TEXT,
    "plot_number" TEXT,
    "directions" TEXT,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "accuracy_m" INTEGER,
    "location_visibility" "PersonPrivacy" NOT NULL DEFAULT 'PUBLIC',
    "burial_date" TIMESTAMP(3),
    "burial_date_precision" "DatePrecision" NOT NULL DEFAULT 'UNKNOWN',
    "show_hijri" BOOLEAN NOT NULL DEFAULT false,
    "epitaph" TEXT,
    "prayer_preset" TEXT,
    "show_nasab" BOOLEAN NOT NULL DEFAULT true,
    "allow_indexing" BOOLEAN NOT NULL DEFAULT false,
    "public_code" TEXT,
    "qr_installed_at" TIMESTAMP(3),
    "created_by_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "burials_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "burial_photos" (
    "id" TEXT NOT NULL,
    "burial_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "kind" "BurialPhotoKind" NOT NULL DEFAULT 'GRAVE',
    "caption" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "uploaded_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "burial_photos_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "burial_code_aliases" (
    "code" TEXT NOT NULL,
    "burial_id" TEXT NOT NULL,
    "retired_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "burial_code_aliases_pkey" PRIMARY KEY ("code")
);
CREATE TABLE "burial_proposals" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "proposer_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "note" TEXT,
    "status" "ProposalStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "burial_proposals_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "burial_revisions" (
    "id" TEXT NOT NULL,
    "burial_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "burial_revisions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "burials_person_id_key" ON "burials"("person_id");
CREATE UNIQUE INDEX "burials_public_code_key" ON "burials"("public_code");
CREATE INDEX "burial_photos_burial_id_sort_order_idx" ON "burial_photos"("burial_id", "sort_order");
CREATE INDEX "burial_proposals_person_id_status_idx" ON "burial_proposals"("person_id", "status");
CREATE INDEX "burial_proposals_proposer_id_status_idx" ON "burial_proposals"("proposer_id", "status");
CREATE INDEX "burial_revisions_burial_id_created_at_idx" ON "burial_revisions"("burial_id", "created_at");
ALTER TABLE "burials" ADD CONSTRAINT "burials_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "burial_photos" ADD CONSTRAINT "burial_photos_burial_id_fkey" FOREIGN KEY ("burial_id") REFERENCES "burials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
