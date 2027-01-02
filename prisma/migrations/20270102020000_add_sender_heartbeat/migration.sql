-- CreateTable
CREATE TABLE "SenderHeartbeat" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SenderHeartbeat_pkey" PRIMARY KEY ("id")
);
